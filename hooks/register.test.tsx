import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { parseCodex, planRows } from './quota'
import { findReply, takeFrames } from '../lib/frames.mjs'

const AGY_JSON = JSON.stringify({
  command: {
    data: {
      groups: [
        { name: 'Gemini Models', buckets: [
          { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 0.41, reset_time: '2026-12-15T12:13:00Z' },
          { id: 'gemini-5h', window: '5h', remaining_fraction: 0.894, reset_time: '' },
        ] },
        { name: 'Claude and GPT models', buckets: [
          { id: '3p-weekly', window: 'weekly', remaining_fraction: 0.49, reset_time: '2026-12-16T08:00:00Z' },
          { id: '3p-5h', window: '5h', remaining_fraction: 0.12, reset_time: '2026-12-10T15:30:00Z' },
        ] },
      ],
    },
  },
})

const CODEX_LINE = JSON.stringify({ id: 2, result: { rateLimits: {
  primary: { usedPercent: 3, windowDurationMins: 300, resetsAt: 1796921875 },
  secondary: { usedPercent: 22, windowDurationMins: 10080, resetsAt: 1796919521 },
} } }) + '\n'

const PLAN_LIMITS = [
  { kind: 'five_hour', percentUsed: 23.5, resetsAt: '2026-12-10T14:00:00Z' },
  { kind: 'seven_day', percentUsed: 90, resetsAt: '2026-12-14T00:00:00Z' },
]

type Extra = { codex?: () => string; usage?: () => unknown; opened?: unknown[]; runs?: string[][] }
type AgyOut = { exitCode: number; stdout: string }

// `agy` answers every program but `node`; a function is told which one was asked for.
function engine(on: On, agy: AgyOut | 'throw' | ((exe: string) => AgyOut), extra: Extra = {}) {
  const clock = mock.clock(on, { now: Date.UTC(2026, 11, 10, 9, 5) })
  on('command.register', () => ({ value: { command: 'kota' } }))
  // The mod opens no pane; a test that hands in `opened` sees it stay empty.
  on('ui.open', (_, e) => {
    extra.opened?.push(e)
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('process.run', (_, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    extra.runs?.push([...argv])
    if (String(argv[0]) === 'node') {
      return { value: { exitCode: 0, stdout: extra.codex ? extra.codex() : CODEX_LINE, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (agy === 'throw') throw new Error('ENOENT')
    const out = typeof agy === 'function' ? agy(String(argv[0])) : agy
    return { value: { ...out, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('session.usage', async () => ({
    value: (extra.usage ? await extra.usage() : { startedAt: 0, context: {}, rateLimits: PLAN_LIMITS }) as never,
  }))
  return clock
}

// What the engine hands the mod's row of the band above the prompt.
const band = (surface: 'desktop' | 'terminal', hasSurvey = false) =>
  ({ plugin: 'quota-watch', component: 'AbovePrompt', props: { hasSurvey }, surface }) as never

test('/kota shows percent used and the reset time for every provider', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const r = (await $.command.run({ command: 'kota', args: '' } as never)) as { text?: string }
  expect(r.text).toMatch(/Neon · hafta: kullanılan %59 · Sıfırlanma: (Salı|Pazartesi|Çarşamba) \d\d:13/)
  expect(r.text).toMatch(/Neon · oturum: kullanılan %11$/m)
  expect(r.text).toMatch(/AG Claude · oturum: kullanılan %88 · Sıfırlanma: \d\d:30 !/)
  expect(r.text).toMatch(/Mevcut oturum: kullanılan %24/)
  expect(r.text).toMatch(/Bu hafta: kullanılan %90/)
  expect(r.text).not.toMatch(/kalan/)
  expect(r.text).toMatch(/ChatGPT \(Codex\)\n  ChatGPT · oturum: kullanılan %3 · Sıfırlanma: \d\d:\d\d\n  ChatGPT · hafta: kullanılan %22 · Sıfırlanma: \S+ \d\d:\d\d/)
})

test('no pane: session start and /kota raise no ui.open, and no Pane is drawn', async ($, on) => {
  const opened: unknown[] = []
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { opened })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'kota', args: '' } as never)
  expect(opened).toEqual([])
  const pane = await $.ui.mount({
    plugin: 'quota-watch',
    component: 'Pane',
    requestId: 'quota-watch',
    props: { title: 'Kota', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
    surface: 'desktop',
  } as never)
  expect(await pane.find({ type: 'Text', text: /Neon|Claude|GPT|oturum|hafta|Son güncelleme/ })).toBeFalsy()
  await pane.unmount()
})

test('the band above the prompt: AGY, Claude and GPT in one row, session then week each', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'kota', args: '' } as never)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    const texts = (await ui.findAll({ type: 'Text' })).map(x => x.text)
    // Each pool names itself once, then its rows, all on one line.
    expect(texts.filter(t => t !== '|')).toEqual(['AGY', 'oturum %11', 'hafta %59', 'Claude', 'oturum %24', 'hafta %90', 'GPT', 'oturum %3', 'hafta %22'])
    expect(texts.filter(t => t === '|').length).toBe(surface === 'terminal' ? 2 : 0)
    // The whole strip sits centred across the band's width.
    const outer = (await ui.findAll({ type: 'Box' }))[0]
    expect([outer?.props.justifyContent, outer?.props.width, outer?.props.flexWrap]).toEqual(['center', '100%', 'nowrap'])
    const svgs = await ui.findAll({ type: 'Svg' })
    // Six bars and a hairline between each pool and the next: third and sixth.
    expect(svgs.length).toBe(surface === 'desktop' ? 8 : 0)
    if (surface === 'desktop') {
      expect(svgs.map(x => x.props.alt === '|')).toEqual([false, false, true, false, false, true, false, false])
      // 59% of the 72px band bar is 42px, 3px thin, in Antigravity blue.
      const neon = svgs.find(x => x.props.alt === 'AGY hafta %59')
      expect(neon?.props.width).toBe(72)
      expect(String(neon?.props.source)).toMatch(/<rect width="42" height="3" rx="1.5" fill="#4285f4"\/>/)
      expect(String(svgs.find(x => x.props.alt === 'Claude oturum %24')?.props.source)).toMatch(/fill="#d97757"/)
      expect(String(svgs.find(x => x.props.alt === 'Claude hafta %90')?.props.source)).toMatch(/fill="#e5484d"/)
      expect(String(svgs.find(x => x.props.alt === 'GPT hafta %22')?.props.source)).toMatch(/fill="#ffffff"/)
      expect((await ui.find({ type: 'Text', text: /^hafta %59$/ }))?.props.wrap).toBe('truncate')
    }
    expect((await ui.find({ type: 'Text', text: /^hafta %90$/ }))?.props.color).toBe('warning')
    expect((await ui.find({ type: 'Text', text: /^hafta %59$/ }))?.props.dimColor).toBe(true)
    for (const label of ['AGY', 'Claude', 'GPT']) {
      const t = await ui.find({ type: 'Text', text: new RegExp(`^${label}$`) })
      expect([t?.props.bold, t?.props.color, t?.props.dimColor]).toEqual([true, '#ffffff', undefined])
    }
    await ui.unmount()
  }
})

test('the band yields to a survey, and has no row until a provider answered or failed', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON })
  // Nothing was read and nothing failed yet: the mod passes, so its row is empty.
  const before = await $.ui.mount(band('terminal'))
  expect(await before.findAll({ type: 'Text' })).toEqual([])
  expect(await before.findAll({ type: 'Box' })).toEqual([])
  await before.unmount()

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'kota', args: '' } as never)
  for (const surface of ['desktop', 'terminal'] as const) {
    // A survey holds the band: the mod draws nothing over it.
    const survey = await $.ui.mount(band(surface, true))
    expect(await survey.findAll({ type: 'Text' })).toEqual([])
    expect(await survey.findAll({ type: 'Box' })).toEqual([])
    await survey.unmount()
    const ui = await $.ui.mount(band(surface, false))
    expect((await ui.findAll({ type: 'Text' })).length).toBeGreaterThan(0)
    await ui.unmount()
  }
})

test('a failing agy shows the error line and keeps the last good values', async ($, on) => {
  let mode: 'ok' | 'bad' = 'ok'
  engine(on, () => ({ exitCode: 0, stdout: mode === 'ok' ? AGY_JSON : 'not json' }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'kota', args: '' } as never)
  mode = 'bad'
  const r = (await $.command.run({ command: 'kota', args: '' } as never)) as { text?: string }
  expect(r.text).toMatch(/Antigravity kotası okunamadı \(çıktı çözümlenemedi; son başarılı okuma \d\d:\d\d\)/)
  expect(r.text).toMatch(/Neon · hafta: kullanılan %59/)

  // On the band the last good Neon figures stay, in italics; no warning replaces them.
  const ui = await $.ui.mount(band('desktop'))
  expect((await ui.find({ type: 'Text', text: /^hafta %59$/ }))?.props.italic).toBe(true)
  expect(await ui.find({ type: 'Text', text: /okunamadı/ })).toBeFalsy()
  await ui.unmount()
})

test('agy that cannot start never throws out of the hook; with no figures to keep, the band warns in its place', async ($, on) => {
  engine(on, 'throw')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const r = (await $.command.run({ command: 'kota', args: '' } as never)) as { text?: string }
  expect(r.text).toMatch(/Antigravity kotası okunamadı/)
  expect(r.text).toMatch(/Claude planı/)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect((await ui.findAll({ type: 'Text' })).map(x => x.text).filter(t => t !== '|')).toEqual(['AGY okunamadı', 'Claude', 'oturum %24', 'hafta %90', 'GPT', 'oturum %3', 'hafta %22'])
    const warn = await ui.find({ type: 'Text', text: /^AGY okunamadı$/ })
    expect([warn?.props.bold, warn?.props.color]).toEqual([true, 'warning'])
    // Desktop: the warning has no bar; the other two pools keep theirs (4) and a hairline before each (2).
    if (surface === 'desktop') expect((await ui.findAll({ type: 'Svg' })).length).toBe(6)
    await ui.unmount()
  }
})

// A stand-in for LOCALAPPDATA, no real machine's.
const LOCAL = 'D:\\AppData\\Local'
const AGY_DEFAULT = `${LOCAL}\\agy\\bin\\agy.exe`

test('no machine-specific paths: agy by name, the Codex helper from the plugin folder', async ($, on) => {
  const runs: string[][] = []
  mock.env(on, {})
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { runs })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'kota', args: '' } as never)
  const agy = runs.filter(a => a[0] !== 'node')
  const codex = runs.filter(a => a[0] === 'node')
  expect(agy.length).toBeGreaterThan(0)
  expect(codex.length).toBeGreaterThan(0)
  // No LOCALAPPDATA (macOS, Linux): the name alone, left to the PATH.
  for (const a of agy) expect(a).toEqual(['agy', 'usage', '--json'])
  // `node` and one absolute path to the helper this plugin ships, whoever the user is and wherever it is installed.
  for (const a of codex) {
    expect(a).toHaveLength(2)
    expect(String(a[1])).toMatch(/^(?:[A-Za-z]:[\\/]|\/).*[\\/]bin[\\/]codex-usage\.mjs$/)
  }
})

test('agy: the PATH first, the default Windows install folder only where the PATH cannot start it', async ($, on) => {
  const runs: string[][] = []
  let onPath = true
  mock.env(on, { LOCALAPPDATA: LOCAL })
  // The default folder's copy reports another weekly figure, so a reading from it is told apart.
  engine(on, exe => {
    if (exe !== 'agy') return { exitCode: 0, stdout: AGY_JSON.replace('0.41', '0.3') }
    if (!onPath) throw new Error('ENOENT')
    return { exitCode: 0, stdout: AGY_JSON }
  }, { runs })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'kota', args: '' } as never)
  expect(runs.filter(a => a[0] !== 'node').map(a => a[0])).not.toContain(AGY_DEFAULT)

  onPath = false
  runs.length = 0
  const r = (await $.command.run({ command: 'kota', args: '' } as never)) as { text?: string }
  expect(runs.filter(a => a[0] !== 'node').slice(0, 2)).toEqual([['agy', 'usage', '--json'], [AGY_DEFAULT, 'usage', '--json']])
  expect(r.text).toMatch(/Neon · hafta: kullanılan %70/)
  expect(r.text).not.toMatch(/Antigravity kotası okunamadı/)
})

test('neither agy nor the Codex helper can start: nothing throws, those two pools say so and Claude stays', async ($, on) => {
  mock.env(on, { LOCALAPPDATA: LOCAL })
  engine(on, 'throw', { codex: () => { throw new Error('ENOENT') } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const r = (await $.command.run({ command: 'kota', args: '' } as never)) as { text?: string }
  expect(r.text).toMatch(/Antigravity kotası okunamadı/)
  expect(r.text).toMatch(/ChatGPT kotası okunamadı/)
  expect(r.text).toMatch(/Bu hafta: kullanılan %90/)
  const ui = await $.ui.mount(band('terminal'))
  expect((await ui.findAll({ type: 'Text' })).map(x => x.text).filter(t => t !== '|')).toEqual(['AGY okunamadı', 'Claude', 'oturum %24', 'hafta %90', 'GPT okunamadı'])
  await ui.unmount()
})

test('a Claude usage call that never answers holds back neither AGY nor GPT, and /kota returns', async ($, on) => {
  const clock = engine(on, { exitCode: 0, stdout: AGY_JSON }, { usage: () => new Promise(() => undefined) })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount(band('terminal'))
  expect((await ui.findAll({ type: 'Text' })).map(x => x.text).filter(t => t !== '|')).toEqual(['AGY', 'oturum %11', 'hafta %59', 'GPT', 'oturum %3', 'hafta %22'])
  await ui.unmount()
  const run = $.command.run({ command: 'kota', args: '' } as never) as Promise<{ text?: string }>
  await clock.advance(10_000)
  const r = await run
  expect(r.text).toMatch(/Claude planı okunamadı/)
  expect(r.text).toMatch(/Neon · hafta: kullanılan %59/)
  expect(r.text).toMatch(/ChatGPT · hafta: kullanılan %22/)
  // Once it gave up, the band says so for Claude alone.
  const late = await $.ui.mount(band('terminal'))
  expect((await late.findAll({ type: 'Text' })).map(x => x.text).filter(t => t !== '|')).toEqual(['AGY', 'oturum %11', 'hafta %59', 'Claude okunamadı', 'GPT', 'oturum %3', 'hafta %22'])
  await late.unmount()
})

test('a slow refresh never puts an older Claude reading over a newer measurement', async ($, on) => {
  let release: (v: unknown) => void = () => undefined
  let calls = 0
  const clock = engine(on, { exitCode: 0, stdout: AGY_JSON }, {
    usage: () => (++calls === 1
      ? { startedAt: 0, context: {}, rateLimits: [{ kind: 'five_hour', percentUsed: 10 }] }
      : new Promise(res => { release = res })),
  })
  on('session.measure', () => ({ changed: [] }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()
  const run = $.command.run({ command: 'kota', args: '' } as never) as Promise<{ text?: string }>
  await clock.advance(1000)
  await $.session.measure({ context: {}, rateLimits: [{ kind: 'five_hour', percentUsed: 35 }] } as never)
  release({ startedAt: 0, context: {}, rateLimits: [{ kind: 'five_hour', percentUsed: 20 }] })
  const r = await run
  expect(r.text).toMatch(/Mevcut oturum: kullanılan %35/)
  expect(r.text).not.toMatch(/Claude planı okunamadı/)
})

test('a provider that fails after a good read keeps its figures, shown stale', async ($, on) => {
  let codexOk = true
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { codex: () => (codexOk ? CODEX_LINE : '{"id":2,"error":{"message":"signed out"}}\n') })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'kota', args: '' } as never)
  codexOk = false
  const r = (await $.command.run({ command: 'kota', args: '' } as never)) as { text?: string }
  expect(r.text).toMatch(/ChatGPT kotası okunamadı \(çıktı çözümlenemedi; son başarılı okuma \d\d:\d\d\)/)
  expect(r.text).toMatch(/ChatGPT · hafta: kullanılan %22/)
  const ui = await $.ui.mount(band('desktop'))
  expect((await ui.find({ type: 'Text', text: /^hafta %22$/ }))?.props.italic).toBe(true)
  expect((await ui.find({ type: 'Text', text: /^hafta %59$/ }))?.props.italic).toBe(undefined)
  const svgs = await ui.findAll({ type: 'Svg' })
  expect(String(svgs.find(x => x.props.alt === 'GPT hafta %22')?.props.source)).toMatch(/<rect width="\d+" height="3" rx="1.5" fill="#8b93a1"\/>/)
  expect(String(svgs.find(x => x.props.alt === 'AGY hafta %59')?.props.source)).toMatch(/fill="#4285f4"/)
  await ui.unmount()
})

test('the strip shows exactly session then week per pool; extra windows stay in /kota', async ($, on) => {
  const weekFirst = JSON.stringify({ id: 2, result: { rateLimits: {
    primary: { usedPercent: 22, windowDurationMins: 10080, resetsAt: 1796919521 },
    secondary: { usedPercent: 3, windowDurationMins: 300, resetsAt: 1796921875 },
  } } }) + '\n'
  engine(on, { exitCode: 0, stdout: AGY_JSON }, {
    codex: () => weekFirst,
    usage: () => ({ startedAt: 0, context: {}, rateLimits: [{ kind: 'seven_day_sonnet', percentUsed: 40 }, ...PLAN_LIMITS] }),
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const r = (await $.command.run({ command: 'kota', args: '' } as never)) as { text?: string }
  expect(r.text).toMatch(/Sonnet: kullanılan %40/)
  const ui = await $.ui.mount(band('terminal'))
  expect((await ui.findAll({ type: 'Text' })).map(x => x.text).filter(t => t !== '|')).toEqual(['AGY', 'oturum %11', 'hafta %59', 'Claude', 'oturum %24', 'hafta %90', 'GPT', 'oturum %3', 'hafta %22'])
  await ui.unmount()
})

test('bad provider fields: no %NaN, an absurd reset time is unknown and keeps the usage', () => {
  expect(planRows([{ kind: 'five_hour', percentUsed: undefined as never }, { kind: 'seven_day', percentUsed: 150 }]))
    .toEqual([{ label: 'Bu hafta', short: 'Hafta', used: 1, span: 'week', resetAt: '' }])
  const rows = parseCodex(JSON.stringify({ id: 2, result: { rateLimits: {
    primary: { usedPercent: 3, windowDurationMins: 300, resetsAt: 1e100 },
    secondary: { usedPercent: 22, windowDurationMins: 10080, resetsAt: 1796919521 },
  } } }))
  expect(rows.map(r => [r.short, Math.round(r.used * 100), r.resetAt === ''])).toEqual([['GPT oturum', 3, true], ['GPT hafta', 22, false]])
  expect(() => parseCodex('{"id":2,"result":{"rateLimits":{}')).toThrow()
})

test('codex frames: a split reply is printed only once whole, and only for id 2', () => {
  const whole = JSON.stringify({ id: 2, result: { rateLimits: {} } })
  let { frames, rest } = takeFrames('{"id":1,"result":{}}\n' + whole.slice(0, 20))
  expect(findReply(frames, 2)).toBe(undefined)
  ;({ frames, rest } = takeFrames(rest + whole.slice(20) + '\n'))
  expect(rest).toBe('')
  expect(findReply(frames, 2)).toBe(whole)
  expect(findReply(['{"id":2,"error":{}}'], 2)).toBe(undefined)
})
