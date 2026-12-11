import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import {
  MEDIUM_COLUMNS, WIDE_COLUMNS, apiSlot, balanceLines, bandMode, deepseekShown, helperConfigured, helperError, money, parseCodex,
  parseDeepseek, parseGlm, planRows, widthLine,
} from './quota'
import { amount, balanceLine } from '../lib/deepseek.mjs'
import { findReply, takeFrames } from '../lib/frames.mjs'
import { CHINA_HOST, GLOBAL_HOST, chelperConfig, glmHost, glmRows } from '../lib/glm.mjs'
import { expandVars, parseRegValue } from '../lib/regenv.mjs'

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

// What the two key-based helpers print (made up here, no real key or account): the week row comes
// first on purpose, and DeepSeek holds both currencies.
const NO_KEY = '{"configured":false}\n'
const GLM_LINE = JSON.stringify({ configured: true, rows: [
  { span: 'week', used: 0.4, resetAt: '2026-12-15T12:13:00.000Z' },
  { span: 'session', used: 0.12, resetAt: '2026-12-10T14:30:00.000Z' },
] }) + '\n'
const DEEPSEEK_LINE = JSON.stringify({ configured: true, available: true, balances: [
  { currency: 'USD', total: 4.2 },
  { currency: 'CNY', total: 30 },
] }) + '\n'
const REJECTED = (error: string) => ({ exitCode: 2, stdout: JSON.stringify({ configured: true, error }) + '\n' })

type Helper = string | { exitCode: number; stdout: string }
type Extra = { codex?: () => string; glm?: () => Helper; deepseek?: () => Helper; usage?: () => unknown; opened?: unknown[]; runs?: string[][] }
type AgyOut = { exitCode: number; stdout: string }

const ran = (out: Helper) => ({
  exitCode: typeof out === 'string' ? 0 : out.exitCode,
  stdout: typeof out === 'string' ? out : out.stdout,
  stderr: '',
  isStdoutTruncated: false,
  isStderrTruncated: false,
})

// `agy` answers every program but `node`; a function is told which one was asked for.
// Each helper script answers for itself, GLM and DeepSeek with "no key" unless a test hands them one.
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
      const script = String(argv[1])
      if (/glm-usage\.mjs$/.test(script)) return { value: ran(extra.glm?.() ?? NO_KEY) }
      if (/deepseek-usage\.mjs$/.test(script)) return { value: ran(extra.deepseek?.() ?? NO_KEY) }
      return { value: ran(extra.codex ? extra.codex() : CODEX_LINE) }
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

// What the engine hands the mod's row of the band above the prompt; `bodyColumns` is the room it has, in cells,
// and left out when the engine has not measured it.
const band = (surface: 'desktop' | 'terminal', hasSurvey = false, bodyColumns?: number) =>
  ({ plugin: 'quota-watch', component: 'AbovePrompt', props: { hasSurvey, ...(bodyColumns === undefined ? {} : { bodyColumns }) }, surface }) as never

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
    // The strip spans the band's width: the plan pools at its start, a spacer after them; and it wraps rather than clip.
    const outer = (await ui.findAll({ type: 'Box' }))[0]
    expect([outer?.props.justifyContent, outer?.props.width, outer?.props.flexWrap]).toEqual(['space-between', '100%', 'wrap'])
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
      expect(String(svgs.find(x => x.props.alt === 'GPT hafta %22')?.props.source)).toMatch(/fill="#10a37f"/)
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

test('no machine-specific paths: agy by name, the helpers from the plugin folder', async ($, on) => {
  const runs: string[][] = []
  mock.env(on, {})
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { runs })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'kota', args: '' } as never)
  const agy = runs.filter(a => a[0] !== 'node')
  const helpers = runs.filter(a => a[0] === 'node')
  expect(agy.length).toBeGreaterThan(0)
  expect(helpers.length).toBeGreaterThan(0)
  // No LOCALAPPDATA (macOS, Linux): the name alone, left to the PATH.
  for (const a of agy) expect(a).toEqual(['agy', 'usage', '--json'])
  // `node` and one absolute path to a helper this plugin ships, whoever the user is and wherever it is installed;
  // nothing else on the command line, so a key (which the helpers find in their own environment) never rides on one.
  for (const a of helpers) {
    expect(a).toHaveLength(2)
    expect(String(a[1])).toMatch(/^(?:[A-Za-z]:[\\/]|\/).*[\\/]bin[\\/](?:codex|glm|deepseek)-usage\.mjs$/)
  }
  expect(new Set(helpers.map(a => String(a[1]).replace(/^.*[\\/]/, '')))).toEqual(new Set(['codex-usage.mjs', 'glm-usage.mjs', 'deepseek-usage.mjs']))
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

// The words on a drawn band in reading order, hairlines left out.
const words = async (ui: { findAll: (q: { type: string }) => Promise<{ text: string }[]> }) =>
  (await ui.findAll({ type: 'Text' })).map(x => x.text).filter(t => t !== '|')
const PLAN_WORDS = ['AGY', 'oturum %11', 'hafta %59', 'Claude', 'oturum %24', 'hafta %90', 'GPT', 'oturum %3', 'hafta %22']
const GLM_WORDS = ['GLM', 'oturum %12', 'hafta %40']
const SPACER = '<spacer>'
// A drawn tree flattened to its words and the spacer between the band's two groups, in reading order.
function reading(node: unknown): string[] {
  if (typeof node === 'string') return [node]
  if (!node || typeof node !== 'object') return []
  const el = node as { props?: Record<string, unknown>; children?: unknown[] }
  return [...(el.props?.key === 'band-spacer' ? [SPACER] : []), ...(el.children ?? []).flatMap(reading)]
}
const keysOf = (el?: { children?: unknown[] }) => (el?.children ?? []).map(c => (c as { props?: { key?: string } }).props?.key)
const kotaOf = ($: { command: { run: (e: never) => Promise<unknown> } }) => async () =>
  ((await $.command.run({ command: 'kota', args: '' } as never)) as { text?: string }).text ?? ''

test('GLM and DeepSeek find no key: their helpers run, yet neither pool shows on the band or in /kota', async ($, on) => {
  const runs: string[][] = []
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { runs })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const text = await kotaOf($)()
  const scripts = new Set(runs.filter(a => a[0] === 'node').map(a => String(a[1]).replace(/^.*[\\/]/, '')))
  expect([scripts.has('glm-usage.mjs'), scripts.has('deepseek-usage.mjs')]).toEqual([true, true])
  expect(text).not.toMatch(/GLM|DeepSeek|okunamadı/)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect(await words(ui)).toEqual(PLAN_WORDS)
    expect(await ui.find({ key: 'band-api' })).toBeFalsy()
    await ui.unmount()
  }
})

test('DeepSeek: the USD balance on the band, every currency in /kota; a low or unusable balance warns', async ($, on) => {
  let line: Helper = DEEPSEEK_LINE
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { deepseek: () => line })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const kota = kotaOf($)
  expect(await kota()).toMatch(/DeepSeek \(API bakiyesi\)\n  Bakiye \(USD\): \$4\.20\n  Bakiye \(CNY\): ¥30\.00\n/)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect((await words(ui)).slice(-2)).toEqual(['DeepSeek', '$4.20'])
    const figure = await ui.find({ type: 'Text', text: /^\$4\.20$/ })
    // Where colour is drawn the amount takes DeepSeek's blue, else it is dim like the other figures.
    expect([figure?.props.color, figure?.props.dimColor]).toEqual(surface === 'desktop' ? ['#4d6bfe', undefined] : [undefined, true])
    // A balance has no bar: on desktop only the plan pools' six bars and their two hairlines.
    expect((await ui.findAll({ type: 'Svg' })).length).toBe(surface === 'desktop' ? 8 : 0)
    await ui.unmount()
  }

  // Yuan alone is shown in yuan.
  line = JSON.stringify({ configured: true, available: true, balances: [{ currency: 'CNY', total: 30 }] }) + '\n'
  await kota()
  let ui = await $.ui.mount(band('terminal'))
  expect((await words(ui)).slice(-2)).toEqual(['DeepSeek', '¥30.00'])
  await ui.unmount()

  // Under 1 in the currency shown, or an account that cannot pay for calls: the amount warns.
  line = JSON.stringify({ configured: true, available: true, balances: [{ currency: 'USD', total: 0.5 }] }) + '\n'
  expect(await kota()).toMatch(/Bakiye \(USD\): \$0\.50 !/)
  ui = await $.ui.mount(band('terminal'))
  let figure = await ui.find({ type: 'Text', text: /^\$0\.50$/ })
  expect([figure?.props.color, figure?.props.bold]).toEqual(['warning', true])
  await ui.unmount()
  line = JSON.stringify({ configured: true, available: false, balances: [{ currency: 'USD', total: 12 }] }) + '\n'
  expect(await kota()).toMatch(/Bakiye \(USD\): \$12\.00\n  API çağrıları için bakiye yetersiz !/)
  ui = await $.ui.mount(band('desktop'))
  figure = await ui.find({ type: 'Text', text: /^\$12\.00$/ })
  expect([figure?.props.color, figure?.props.bold]).toEqual(['warning', true])
  await ui.unmount()
})

test('DeepSeek at zero: the pool stays on the band as $0.00 in warning colour, and /kota lists it', async ($, on) => {
  // The amount 0 must survive every step from the API reply to the screen: no falsy check may drop the
  // balance, the figure or the pool. The helper's line is built as the helper builds it, from a made-up reply.
  const reply = (balance_infos: object[], is_available?: boolean) =>
    JSON.stringify(balanceLine({ ...(is_available === undefined ? {} : { is_available }), balance_infos })) + '\n'
  const nothing = { currency: 'USD', total_balance: '0.00', granted_balance: '0.00', topped_up_balance: '0.00' }
  expect(JSON.parse(reply([nothing], false))).toEqual({ configured: true, available: false, balances: [{ currency: 'USD', total: 0 }] })
  expect(parseDeepseek(reply([nothing], false))).toEqual({ available: false, balances: [{ currency: 'USD', total: 0 }] })
  expect(deepseekShown({ available: false, balances: [{ currency: 'USD', total: 0 }] })).toEqual({ text: '$0.00', warn: true })

  let line: Helper = reply([nothing], false)
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { deepseek: () => line })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const kota = kotaOf($)
  expect(await kota()).toMatch(/DeepSeek \(API bakiyesi\)\n  Bakiye \(USD\): \$0\.00 !\n  API çağrıları için bakiye yetersiz !\n/)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    // Named like any pool (not "DeepSeek okunamadı"), the amount beside it, in warning colour and bold.
    expect((await words(ui)).slice(-2)).toEqual(['DeepSeek', '$0.00'])
    const figure = await ui.find({ type: 'Text', text: /^\$0\.00$/ })
    expect([figure?.props.color, figure?.props.bold]).toEqual(['warning', true])
    expect(await ui.find({ type: 'Text', text: /okunamadı/ })).toBeFalsy()
    await ui.unmount()
  }

  // An account DeepSeek still calls available, holding 0: the amount warns because it is under 1; no "cannot pay" notice.
  line = reply([nothing], true)
  const text = await kota()
  expect(text).toMatch(/Bakiye \(USD\): \$0\.00 !\n/)
  expect(text).not.toMatch(/yetersiz/)
  let ui = await $.ui.mount(band('terminal'))
  expect((await words(ui)).slice(-2)).toEqual(['DeepSeek', '$0.00'])
  expect((await ui.find({ type: 'Text', text: /^\$0\.00$/ }))?.props.color).toBe('warning')
  await ui.unmount()

  // A reply with no balance entry at all (a new account): the pool stays, says so, and warns.
  line = reply([], false)
  expect(await kota()).toMatch(/DeepSeek \(API bakiyesi\)\n  Bakiye yok !\n  API çağrıları için bakiye yetersiz !\n/)
  ui = await $.ui.mount(band('terminal'))
  expect((await words(ui)).slice(-2)).toEqual(['DeepSeek', 'bakiye yok'])
  expect((await ui.find({ type: 'Text', text: /^bakiye yok$/ }))?.props.color).toBe('warning')
  await ui.unmount()
})

test('GLM: session then week on the band, in /kota with their reset times', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { glm: () => GLM_LINE })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const text = await kotaOf($)()
  expect(text).toMatch(/GLM \(Z\.ai\)\n  GLM · oturum: kullanılan %12 · Sıfırlanma: \d\d:\d\d\n  GLM · hafta: kullanılan %40 · Sıfırlanma: \S+ \d\d:\d\d\n/)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect(await words(ui)).toEqual([...PLAN_WORDS, ...GLM_WORDS])
    if (surface === 'desktop') {
      // Eight bars (four plan pools) and three hairlines between them; 40% of 72px is 29px, in GLM's white.
      const svgs = await ui.findAll({ type: 'Svg' })
      expect(svgs.length).toBe(11)
      expect(String(svgs.find(x => x.props.alt === 'GLM hafta %40')?.props.source)).toMatch(/<rect width="29" height="3" rx="1.5" fill="#ffffff"\/>/)
    }
    await ui.unmount()
  }
})

test('a key-based pool that fails after a good read keeps its figures, shown stale; /kota says why', async ($, on) => {
  let ok = true
  engine(on, { exitCode: 0, stdout: AGY_JSON }, {
    glm: () => (ok ? GLM_LINE : REJECTED('http 401')),
    deepseek: () => (ok ? DEEPSEEK_LINE : REJECTED('timeout')),
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const kota = kotaOf($)
  await kota()
  ok = false
  const text = await kota()
  expect(text).toMatch(/GLM kotası okunamadı \(http 401; son başarılı okuma \d\d:\d\d\)/)
  expect(text).toMatch(/GLM · hafta: kullanılan %40/)
  expect(text).toMatch(/DeepSeek bakiyesi okunamadı \(timeout; son başarılı okuma \d\d:\d\d\)/)
  expect(text).toMatch(/Bakiye \(USD\): \$4\.20/)

  const ui = await $.ui.mount(band('desktop'))
  // The last good figures stay, in italics; no warning replaces them.
  expect((await ui.find({ type: 'Text', text: /^hafta %40$/ }))?.props.italic).toBe(true)
  const figure = await ui.find({ type: 'Text', text: /^\$4\.20$/ })
  expect([figure?.props.italic, figure?.props.color]).toEqual([true, '#8b93a1'])
  expect(await ui.find({ type: 'Text', text: /okunamadı/ })).toBeFalsy()
  const svgs = await ui.findAll({ type: 'Svg' })
  expect(String(svgs.find(x => x.props.alt === 'GLM hafta %40')?.props.source)).toMatch(/<rect width="\d+" height="3" rx="1.5" fill="#8b93a1"\/>/)
  // Pools that read fine are not stale.
  expect((await ui.find({ type: 'Text', text: /^hafta %59$/ }))?.props.italic).toBe(undefined)
  await ui.unmount()
})

test('a pool with a key that never read says okunamadı; a helper that cannot even start leaves its pool off', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON }, {
    glm: () => REJECTED('http 401'),
    deepseek: () => { throw new Error('ENOENT') },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const text = await kotaOf($)()
  // GLM said a key is set: listed as unreadable, with no earlier reading to name. DeepSeek said nothing: not listed.
  expect(text).toMatch(/GLM kotası okunamadı \(http 401\)\n/)
  expect(text).not.toMatch(/GLM \(Z\.ai\)|DeepSeek/)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect(await words(ui)).toEqual([...PLAN_WORDS, 'GLM okunamadı'])
    const warn = await ui.find({ type: 'Text', text: /^GLM okunamadı$/ })
    expect([warn?.props.bold, warn?.props.color]).toEqual([true, 'warning'])
    // Desktop: the warning has no bar; the plan pools keep six, and three hairlines run between the four of them.
    if (surface === 'desktop') expect((await ui.findAll({ type: 'Svg' })).length).toBe(9)
    await ui.unmount()
  }
})

test('a pool whose key goes away drops out of the band and /kota, stale figures and all', async ($, on) => {
  let glm: Helper = GLM_LINE
  let deepseek: Helper = DEEPSEEK_LINE
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { glm: () => glm, deepseek: () => deepseek })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const kota = kotaOf($)
  expect(await kota()).toMatch(/GLM \(Z\.ai\)[\s\S]*DeepSeek \(API bakiyesi\)/)

  glm = NO_KEY
  deepseek = NO_KEY
  const text = await kota()
  expect(text).not.toMatch(/GLM|DeepSeek|okunamadı/)
  const ui = await $.ui.mount(band('terminal'))
  expect(await words(ui)).toEqual(PLAN_WORDS)
  await ui.unmount()

  // A later read that says nothing of its key (no exit 0, no line) does not bring the pool back.
  deepseek = { exitCode: 1, stdout: '' }
  expect(await kota()).not.toMatch(/DeepSeek/)
})

test('the band groups pools by billing: plans at the start, the API balance at the end, a spacer between', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { glm: () => GLM_LINE, deepseek: () => DEEPSEEK_LINE })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    // One row across the band's width: the plan group, a spacer that takes the room, the API group.
    const outer = (await ui.findAll({ type: 'Box' }))[0]
    expect([outer?.props.justifyContent, outer?.props.width]).toEqual(['space-between', '100%'])
    expect(keysOf(outer)).toEqual(['band-plan', 'band-spacer', 'band-api'])
    expect((await ui.find({ key: 'band-spacer' }))?.props.flexGrow).toBe(1)
    // Every subscription pool reads before the spacer, DeepSeek after it.
    expect((reading(await ui.drawn())).filter(t => t !== '|')).toEqual([...PLAN_WORDS, ...GLM_WORDS, SPACER, 'DeepSeek', '$4.20'])
    // Hairlines only inside a group: three between the four plan pools, none for the lone API pool.
    const rules = surface === 'desktop'
      ? (await ui.findAll({ type: 'Svg' })).filter(x => x.props.alt === '|').length
      : (await ui.findAll({ type: 'Text' })).filter(x => x.text === '|').length
    expect(rules).toBe(3)
    await ui.unmount()
  }
})

test('a group with nothing beside it keeps its own side: the plans stay at the start', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect(keysOf((await ui.findAll({ type: 'Box' }))[0])).toEqual(['band-plan', 'band-spacer'])
    await ui.unmount()
  }
})

// What the engine hands back for the snapshot when an earlier run (or an earlier version) stored one: a shaped value.
const stored = (snapshot: object) => ({ value: { value: { shape: 'snapshot-1', value: snapshot }, version: 1 } })

test('an API balance with no plan pool beside it stays at the end: the spacer comes first', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON })
  on('state.get', () => stored({
    agy: [], agyError: '', plan: [], updatedAt: 1,
    deepseek: { available: true, balances: [{ currency: 'USD', total: 4.2 }] }, configured: { deepseek: true },
  }) as never)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect(keysOf((await ui.findAll({ type: 'Box' }))[0])).toEqual(['band-spacer', 'band-api'])
    expect(await words(ui)).toEqual(['DeepSeek', '$4.20'])
    // No hairline: a lone pool has nothing to be told from.
    expect((await ui.findAll({ type: 'Svg' })).length).toBe(0)
    await ui.unmount()
  }
})

test('a snapshot stored before the GLM and DeepSeek pools existed still draws, with those two off', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON })
  // Exactly the fields version 0.1.2 wrote: no glm, deepseek, configured, or their errors and okAt entries.
  on('state.get', () => stored({
    agy: [], agyError: '', plan: planRows(PLAN_LIMITS), gpt: parseCodex(CODEX_LINE), gptError: '',
    okAt: { plan: 1, gpt: 1 }, updatedAt: 1,
  }) as never)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect(await words(ui)).toEqual(['Claude', 'oturum %24', 'hafta %90', 'GPT', 'oturum %3', 'hafta %22'])
    await ui.unmount()
  }
})

// The band at three widths, in cells (the terminal's columns; on the desktop about 8px each): what `bodyColumns` reports.
const WIDE = 160
const MEDIUM = 120
const NARROW = 80
const NAMES = ['AGY', 'Claude', 'GPT', 'GLM', 'DeepSeek']
const POOL_KEYS = ['agy', 'plan', 'gpt', 'glm', 'deepseek'].map(id => `band-pool-${id}`)
// Inside each pool box, the box of its name and figures.
const PARTS_KEYS = ['agy', 'plan', 'gpt', 'glm', 'deepseek'].map(id => `band-parts-${id}`)
// All five pools: the plans, GLM and DeepSeek with a key each.
const FULL_SET = { glm: () => GLM_LINE, deepseek: () => DEEPSEEK_LINE }
// Every width tells the same words: both windows of every plan pool under their whole words, then the DeepSeek balance.
// What a narrower band changes is how they are drawn (text size, bars, gaps, lines), never what they say.
const FULL_WORDS = [...PLAN_WORDS, ...GLM_WORDS, 'DeepSeek', '$4.20']
type Found = { findAll: (q: { type: string }) => Promise<{ text: string; props: Record<string, unknown> }[]> }
// The drawn bars (desktop), and how many hairlines run between the pools: Svgs there, "|" Texts on the terminal.
const barsOf = async (ui: Found) => (await ui.findAll({ type: 'Svg' })).filter(x => x.props.alt !== '|')
const rulesOf = async (ui: Found, surface: 'desktop' | 'terminal') =>
  (await ui.findAll({ type: surface === 'desktop' ? 'Svg' : 'Text' })).filter(x => (surface === 'desktop' ? x.props.alt : x.text) === '|').length
// The hairline Svgs of the desktop band, for their height.
const ruleSvgsOf = async (ui: Found) => (await ui.findAll({ type: 'Svg' })).filter(x => x.props.alt === '|')
type Probe = Found & { find: (q: { key: string }) => Promise<{ props: Record<string, unknown> } | undefined> }
// The rooms the band keeps, read off its tree: `band` between the plan group and the API group (the row's own gap), `group` between the
// pools of a group (so before a hairline), `pool` between a pool's hairline and its parts (so after it), `name` between a pool's name and
// its figures, `window` between its two windows. Each is a `Box` spacing: cells, or a step name of the spacing scale.
const gapsOf = async (ui: Probe) => {
  const gap = async (key: string) => (await ui.find({ key }))?.props.columnGap
  return {
    band: (await ui.findAll({ type: 'Box' }))[0]?.props.columnGap,
    group: await gap('band-plan'),
    pool: await gap('band-pool-plan'),
    name: await gap('band-parts-agy'),
    window: await gap('band-windows-agy'),
  }
}
// The text size steps the band's words are set in, each named once: `[undefined]` is the app's own size (no step named).
const sizesOf = async (ui: Found) => [...new Set((await ui.findAll({ type: 'Text' })).map(x => x.props.size))]
type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
// The elements of one type anywhere under a drawn node.
const under = (node: unknown, type: string): Drawn[] => {
  const el = node as Drawn | undefined
  return !el || typeof el !== 'object' ? [] : [...(el.type === type ? [el] : []), ...(el.children ?? []).flatMap(c => under(c, type))]
}
// The children of a drawn element as descriptions, and their tags in order.
const kids = (el?: { children?: unknown[] }) => (el?.children ?? []) as Drawn[]
const tagsOf = (el?: { children?: unknown[] }) => kids(el).map(c => c.type)
// The compact layout (narrow; medium is the one row of wide, in smaller text) at the width that picks it: the `Text` size step, the width in px
// of a window's bar on the desktop (about as wide as the figure's text over it; wide's is 72), and the height of a hairline there (a hair
// short of two windows, each a line of that text over its 3px bar: 36 px of them, so that it can never set the row's height and put the
// blocks off the lent block's rows).
const COMPACT = [
  { columns: NARROW, size: 'caption', bar: 56, ruleH: 32 },
] as const
// What the compact layout keeps from the band's two edges (the row's `paddingX`) and, as the one fixed room between any two neighbours, the
// row's `columnGap`: steps of the spacing scale on the desktop, cells on the terminal; the narrow terminal band spends every cell on the pools
// (a full set of five takes some 80 columns, two apart, with no hairline), so keeps nothing from the edges.
const COMPACT_ROOM = {
  desktop: { narrow: { edge: 'md', group: 'md' } },
  terminal: { narrow: { edge: undefined, group: 2 } },
} as const
// What each plan pool of FULL_SET reads, top to bottom: its key, its name, and its windows stacked, session over week.
const STACKS = [
  ['agy', 'AGY', ['oturum %11', 'hafta %59']],
  ['plan', 'Claude', ['oturum %24', 'hafta %90']],
  ['gpt', 'GPT', ['oturum %3', 'hafta %22']],
  ['glm', 'GLM', ['oturum %12', 'hafta %40']],
] as const

test('bandMode: wide from 144 cells, medium from 108, narrow below; a width never measured reads as wide', () => {
  expect([WIDE_COLUMNS, MEDIUM_COLUMNS]).toEqual([144, 108])
  const read = [undefined, null, 0, -5, Number.NaN, Number.POSITIVE_INFINITY, '90', 107, 107.9, 108, 110, 143, 143.9, 144, 145, 300] as unknown[]
  expect(read.map(bandMode)).toEqual([
    'wide', 'wide', 'wide', 'wide', 'wide', 'wide', 'wide', 'narrow', 'narrow', 'medium', 'medium', 'medium', 'medium', 'wide', 'wide', 'wide',
  ])
})

test('at about 8px a cell, a desktop window of 880px is medium; the medium floor is near 860px, the wide one near 1150px', () => {
  const cells = (px: number) => Math.round(px / 8)
  expect([880, 860, 850, 1150, 1130].map(px => [px, bandMode(cells(px))])).toEqual([
    [880, 'medium'], [860, 'medium'], [850, 'narrow'], [1150, 'wide'], [1130, 'medium'],
  ])
})

test('the band follows bodyColumns at its thresholds, on both surfaces: the same words at every width, a bar under each on the desktop, the text size and bar width of the desktop', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    // Three plan pools here, so six windows, each over a bar on the desktop at every width. Narrower gets a smaller step of
    // text (wide none: the app's own size) and a thinner bar (72px, then 56 in medium and in narrow), never fewer words or bars; the terminal has one size and no bars.
    for (const [columns, bar, size] of [
      [undefined, 72, undefined], [WIDE_COLUMNS, 72, undefined], [WIDE_COLUMNS - 1, 56, 'footnote'], [MEDIUM_COLUMNS, 56, 'footnote'], [MEDIUM_COLUMNS - 1, 56, 'caption'],
    ] as const) {
      const ui = await $.ui.mount(band(surface, false, columns))
      expect([columns, await words(ui)]).toEqual([columns, PLAN_WORDS])
      expect([columns, (await barsOf(ui)).map(x => x.props.width)]).toEqual([columns, surface === 'desktop' ? Array(6).fill(bar) : []])
      expect([columns, await sizesOf(ui)]).toEqual([columns, [surface === 'desktop' ? size : undefined]])
      await ui.unmount()
    }
  }
})

// What the row of the compact band (narrow) holds, in order: the block of each plan pool and, between two of them, the hairline (the narrow
// terminal band has none: its pools stand further apart instead), then the block of the accounts that found no free line to take.
const rowKeys = (surface: 'desktop' | 'terminal', ids: readonly string[], api: boolean) => [
  ...ids.flatMap((id, i) => [...(i > 0 && surface === 'desktop' ? [`band-rule-${id}`] : []), `band-pool-${id}`]),
  ...(api ? ['band-api'] : []),
]

test('nothing is clipped at any width: the one row wraps, no pool shrinks, the API group stays at the end of the row', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON }, FULL_SET)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const columns of [undefined, WIDE, MEDIUM, NARROW, 30]) {
      const ui = await $.ui.mount(band(surface, false, columns))
      const mode = bandMode(columns)
      const compact = mode === 'narrow'
      // The one row at every width, the narrowest too: no lines set by hand. Wide and medium have the plan group, the spacer and the API group;
      // the compact layout (narrow) the blocks themselves and the hairlines between them, the balance last in a block of its own (GLM has
      // both its windows here, so the balance has no free line to take).
      const outer = (await ui.findAll({ type: 'Box' }))[0]
      expect([columns, outer?.props.flexDirection]).toEqual([columns, 'row'])
      expect([columns, keysOf(outer)]).toEqual([columns, compact ? rowKeys(surface, ['agy', 'plan', 'gpt', 'glm'], true) : ['band-plan', 'band-spacer', 'band-api']])
      // It spans the band's width, wraps rather than clip (the safety net), and spaces the lines it wraps into. Wide and medium set their two
      // groups at the band's two ends and keep nothing from its edges; the compact layout starts from the middle and works outward (`center`),
      // held in from both edges (`paddingX`), so no block is ever stretched to them.
      expect([columns, outer?.props.flexWrap, outer?.props.width, outer?.props.justifyContent])
        .toEqual([columns, 'wrap', '100%', compact ? 'center' : 'space-between'])
      expect([columns, outer?.props.paddingX]).toEqual([columns, compact ? COMPACT_ROOM[surface].narrow.edge : undefined])
      expect(outer?.props.rowGap).toBeDefined()
      // No pool shrinks, nor the parts inside a pool. (The compact balance has no parts: it is one line of its block, which never shrinks either.)
      const keep = compact ? [...POOL_KEYS, ...PARTS_KEYS.slice(0, 4), 'band-api'] : [...POOL_KEYS, ...PARTS_KEYS]
      for (const key of keep) expect([columns, key, (await ui.find({ key }))?.props.flexShrink]).toEqual([columns, key, 0])
      const api = await ui.find({ key: 'band-api' })
      if (compact) {
        // The row sets its blocks from the middle of the band, so none of them takes the room of its line, and there is no group around
        // the plans and no spacer between: the balance's block comes last in the row, its accounts stacked and right-aligned.
        expect([columns, api?.props.flexGrow]).toEqual([columns, undefined])
        expect([columns, api?.props.flexDirection, api?.props.alignItems]).toEqual([columns, 'column', 'flex-end'])
        for (const key of ['band-plan', 'band-spacer']) expect([columns, key, await ui.find({ key })]).toEqual([columns, key, undefined])
      } else {
        // Wide and medium: the plans wrap inside their own group, which may shrink to its line. The API group takes the room of its line and sets
        // its pools at the right end of it, so wrapped onto a line of its own it is still on the right; the spacer keeps the plans at
        // the start while all is on one line.
        const plan = await ui.find({ key: 'band-plan' })
        expect([plan?.props.flexWrap, plan?.props.flexShrink]).toEqual(['wrap', 1])
        expect(plan?.props.rowGap).toBeDefined()
        expect([columns, api?.props.flexGrow]).toEqual([columns, 1])
        expect([api?.props.flexWrap, api?.props.justifyContent]).toEqual(['wrap', 'flex-end'])
        expect((await ui.find({ key: 'band-spacer' }))?.props.flexGrow).toBe(1)
      }
      // And no pool and no window is ever left out to make room.
      expect(await words(ui)).toEqual(FULL_WORDS)
      await ui.unmount()
    }
  }
})

test('wide band: the band as it has always been, 72px bars, whole words at the app\'s own text size, hairlines, roomy gaps', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON }, FULL_SET)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface, false, WIDE))
    expect(await words(ui)).toEqual(FULL_WORDS)
    expect(await rulesOf(ui, surface)).toBe(3)
    // No step of the text size is named anywhere: the words keep the app's own size.
    expect(await sizesOf(ui)).toEqual([undefined])
    // One row: the plan group, the spacer, the API group, the groups at the band's two ends and edge to edge, as it has always been.
    const outer = (await ui.findAll({ type: 'Box' }))[0]
    expect(keysOf(outer)).toEqual(['band-plan', 'band-spacer', 'band-api'])
    expect([outer?.props.justifyContent, outer?.props.paddingX]).toEqual(['space-between', undefined])
    if (surface === 'desktop') {
      const bars = await barsOf(ui)
      expect(bars.map(x => x.props.width)).toEqual(Array(8).fill(72))
      expect(String(bars.find(x => x.props.alt === 'AGY hafta %59')?.props.source)).toMatch(/<rect width="42" height="3" rx="1.5" fill="#4285f4"\/>/)
      expect((await ruleSvgsOf(ui)).map(x => x.props.height)).toEqual([26, 26, 26])
    }
    // 3 cells between the pools and the groups on the desktop, 1 on the terminal, and as much after a hairline as before it; a
    // pool's own parts, its name and figures and its two windows, 2 and 1.
    expect(await gapsOf(ui)).toEqual(surface === 'desktop'
      ? { band: 3, group: 3, pool: 3, name: 2, window: 2 }
      : { band: 1, group: 1, pool: 1, name: 1, window: 1 })
    await ui.unmount()
  }
})

const BAR_ALTS = [
  'AGY oturum %11', 'AGY hafta %59', 'Claude oturum %24', 'Claude hafta %90', 'GPT oturum %3', 'GPT hafta %22', 'GLM oturum %12', 'GLM hafta %40',
]

test('medium band: all of wide\'s words in smaller text, 56px bars on the desktop, the smallest gaps, one row, the hairlines kept', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON }, FULL_SET)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface, false, MEDIUM))
    // Nothing is left out for the room: both windows of every plan pool under their whole words, as wide.
    expect(await words(ui)).toEqual(FULL_WORDS)
    expect(await rulesOf(ui, surface)).toBe(3)
    // One row, as wide: the plan group, the spacer, the API group, the groups at the band's two ends and edge to edge.
    const outer = (await ui.findAll({ type: 'Box' }))[0]
    expect(keysOf(outer)).toEqual(['band-plan', 'band-spacer', 'band-api'])
    expect([outer?.props.justifyContent, outer?.props.paddingX]).toEqual(['space-between', undefined])
    // Each pool is its name and then its two windows side by side, not a stack, and the balance keeps its own group.
    expect((await ui.find({ key: 'band-pool-agy' }))?.props.flexDirection).toBe('row')
    expect((await ui.find({ key: 'band-windows-agy' }))?.props.flexDirection).toBe('row')
    expect(await ui.find({ key: 'band-slot-deepseek' })).toBeFalsy()
    const bars = await barsOf(ui)
    if (surface === 'desktop') {
      // Every word of the band, a pool's name and the balance too, is in the `footnote` step of the text size.
      expect(await sizesOf(ui)).toEqual(['footnote'])
      // A bar for each of the eight windows, 56px; the alt names the pool and the whole word.
      expect(bars.map(x => x.props.width)).toEqual(Array(8).fill(56))
      expect(bars.map(x => x.props.alt)).toEqual(BAR_ALTS)
      // 59% of 56px is 33px; the markup is drawn at the same width, in Antigravity blue.
      const neon = bars.find(x => x.props.alt === 'AGY hafta %59')
      expect(String(neon?.props.source)).toMatch(/^<svg [^>]*width="56"[^>]*>.*<rect width="33" height="3" rx="1.5" fill="#4285f4"\/>/)
      // ChatGPT's bar is its green and GLM's white (22% and 40% of 56px: 12px and 22px).
      expect(String(bars.find(x => x.props.alt === 'GPT hafta %22')?.props.source)).toMatch(/<rect width="12" height="3" rx="1.5" fill="#10a37f"\/>/)
      expect(String(bars.find(x => x.props.alt === 'GLM hafta %40')?.props.source)).toMatch(/<rect width="22" height="3" rx="1.5" fill="#ffffff"\/>/)
      // The figure sits over its bar, in one column; the API balance has none.
      const column = await ui.find({ key: 'band-AGY hafta' })
      expect(column?.props.flexDirection).toBe('column')
      expect(reading(column)).toEqual(['hafta %59'])
      // Tighter than the wide layout, to the smallest step of the spacing scale: `xs` between pools and groups, either side of a
      // hairline and after a pool's name, `sm` between its two windows; the hairlines follow the smaller text.
      expect(await gapsOf(ui)).toEqual({ band: 'xs', group: 'xs', pool: 'xs', name: 'xs', window: 'sm' })
      expect((await ruleSvgsOf(ui)).map(x => x.props.height)).toEqual([22, 22, 22])
    } else {
      // The terminal has one text size and draws no bar at any width: the same words, as text, no step named, its one cell
      // between the parts.
      expect(bars).toEqual([])
      expect(await sizesOf(ui)).toEqual([undefined])
      expect(await gapsOf(ui)).toEqual({ band: 1, group: 1, pool: 1, name: 1, window: 1 })
    }
    // The warning shows on the figure, in the pool's own bar on the desktop.
    const hot = await ui.find({ type: 'Text', text: /^hafta %90$/ })
    expect([hot?.props.color, hot?.props.bold]).toEqual(['warning', true])
    if (surface === 'desktop') expect(String(bars.find(x => x.props.alt === 'Claude hafta %90')?.props.source)).toMatch(/fill="#e5484d"/)
    await ui.unmount()
  }
})

test('narrow band: a pool is a block, its name at the left and its two windows stacked to the right, session over week, each over its thin bar on the desktop, text alone on the terminal', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON }, FULL_SET)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const { columns, size, bar, ruleH } of COMPACT) {
      const at = `${surface} ${columns}`
      const ui = await $.ui.mount(band(surface, false, columns))
      // Nothing of wide's words is left out, in the same order, and every word is set in the layout's text size (the terminal has one).
      expect([at, await words(ui)]).toEqual([at, FULL_WORDS])
      expect([at, await sizesOf(ui)]).toEqual([at, [surface === 'desktop' ? size : undefined]])
      // The row holds the four blocks and, between each two of them, a hairline of its own: not a part of either block.
      expect([at, keysOf((await ui.findAll({ type: 'Box' }))[0])]).toEqual([at, rowKeys(surface, STACKS.map(([id]) => id), true)])
      for (const [id, name, lines] of STACKS) {
        // A block is a column of rows that start at its left edge, and never shrinks: here the one row, the name with its stack.
        const block = await ui.find({ key: `band-pool-${id}` })
        expect([at, id, block?.props.flexDirection, block?.props.alignItems, block?.props.flexShrink, keysOf(block)])
          .toEqual([at, id, 'column', 'flex-start', 0, [`band-parts-${id}`]])
        // The block's parts are the name and then the stack. The name is level with the middle of the stack on the desktop, with its
        // first line on the terminal, which cannot set one line between two rows.
        const parts = await ui.find({ key: `band-parts-${id}` })
        expect([at, id, parts?.props.flexDirection, parts?.props.alignItems, tagsOf(parts), reading(kids(parts)[0])])
          .toEqual([at, id, 'row', surface === 'desktop' ? 'center' : 'flex-start', ['Text', 'Box'], [name]])
        // The stack is a column of one entry per window, session over week. On the desktop an entry is the figure with its bar
        // directly under it, in a box of their own (as wide draws a window); on the terminal it is the figure alone, and nothing
        // else stands beside a window.
        const stack = await ui.find({ key: `band-windows-${id}` })
        expect([at, id, stack?.props.flexDirection, tagsOf(stack), reading(stack)])
          .toEqual([at, id, 'column', surface === 'desktop' ? ['Box', 'Box'] : ['Text', 'Text'], lines])
        // The figures are left-aligned: the stack holds them to its left edge and, on the desktop, so does each figure's own box, so a bar
        // starts where its figure does whatever the room a longer neighbour leaves.
        expect([at, id, stack?.props.alignItems, kids(stack).map(win => win.props?.alignItems)])
          .toEqual([at, id, 'flex-start', surface === 'desktop' ? ['flex-start', 'flex-start'] : [undefined, undefined]])
        expect([at, id, under(stack, 'Svg').map(x => [x.props?.alt, x.props?.width, x.props?.height])])
          .toEqual([at, id, surface === 'desktop' ? lines.map(line => [`${name} ${line}`, bar, 3]) : []])
      }
      // On the desktop one bar per window of the four pools (eight), each `bar` wide, and the hairlines between the pools (three), as tall
      // as two windows; on the terminal no drawing at all.
      expect([at, (await barsOf(ui)).length]).toEqual([at, surface === 'desktop' ? 8 : 0])
      if (surface === 'desktop') {
        expect([at, (await ruleSvgsOf(ui)).map(x => x.props.height)]).toEqual([at, [ruleH, ruleH, ruleH]])
        expect([at, (await ui.findAll({ type: 'Svg' })).length]).toEqual([at, 11])
      } else {
        // The narrow terminal band has no hairlines: its pools are told apart by the wider room between them.
        expect([at, await rulesOf(ui, 'terminal')]).toEqual([at, 0])
        expect([at, await ui.findAll({ type: 'Svg' })]).toEqual([at, []])
      }
      // The warning and the calm keep their looks.
      const hot = await ui.find({ type: 'Text', text: /^hafta %90$/ })
      expect([at, hot?.props.color, hot?.props.bold]).toEqual([at, 'warning', true])
      const calm = await ui.find({ type: 'Text', text: /^hafta %22$/ })
      expect([at, calm?.props.dimColor, calm?.props.color, calm?.props.bold]).toEqual([at, true, undefined, undefined])
      await ui.unmount()
    }
  }
})

// Every window of FULL_SET in reading order, with the colour its bar fills in (the pool's own, red from 85%) and how wide that fill is at the
// compact bar width: its percent of the width, a dot (the bar's own height, 3px) at the least.
const WINDOW_BARS = [
  { alt: 'AGY oturum %11', color: '#4285f4', fill: { 56: 6 } },
  { alt: 'AGY hafta %59', color: '#4285f4', fill: { 56: 33 } },
  { alt: 'Claude oturum %24', color: '#d97757', fill: { 56: 13 } },
  { alt: 'Claude hafta %90', color: '#e5484d', fill: { 56: 50 } },
  { alt: 'GPT oturum %3', color: '#10a37f', fill: { 56: 3 } },
  { alt: 'GPT hafta %22', color: '#10a37f', fill: { 56: 12 } },
  { alt: 'GLM oturum %12', color: '#ffffff', fill: { 56: 7 } },
  { alt: 'GLM hafta %40', color: '#ffffff', fill: { 56: 22 } },
] as const

test('narrow band: on the desktop every figure has its thin bar directly under it, 56px wide, in the pool\'s colour; the terminal draws none and a balance has none', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON }, FULL_SET)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const { columns, bar, ruleH } of COMPACT) {
    const at = `desktop ${columns}`
    const ui = await $.ui.mount(band('desktop', false, columns))
    const bars = await barsOf(ui)
    // One bar per window of the four plan pools, in reading order: named as its figure is, `bar` wide and 3px thin, as wide draws them.
    expect([at, bars.map(x => x.props.alt)]).toEqual([at, WINDOW_BARS.map(w => w.alt)])
    expect([at, bars.map(x => [x.props.width, x.props.height])]).toEqual([at, WINDOW_BARS.map(() => [bar, 3])])
    for (const { alt, color, fill } of WINDOW_BARS) {
      // Its markup is the bar's own size: the pale track whole and, over it, the fill in the pool's colour (red from 85%), a dot at least.
      const expected = `<svg xmlns="http://www.w3.org/2000/svg" width="${bar}" height="3" viewBox="0 0 ${bar} 3">`
        + `<rect width="${bar}" height="3" rx="1.5" fill="#8b93a1" fill-opacity="0.22"/>`
        + `<rect width="${fill[bar]}" height="3" rx="1.5" fill="${color}"/></svg>`
      expect([at, alt, String(bars.find(x => x.props.alt === alt)?.props.source)]).toEqual([at, alt, expected])
    }
    // The bar stands in the same box as its figure, directly under it: the figure first, the bar after it, no room between, and the
    // box never shrinks, as wide draws a window.
    for (const [id, , lines] of STACKS) {
      const stack = await ui.find({ key: `band-windows-${id}` })
      expect([at, id, kids(stack).map(win => [win.props?.flexDirection, win.props?.flexShrink, win.props?.rowGap, tagsOf(win), reading(win)])])
        .toEqual([at, id, lines.map(line => ['column', 0, undefined, ['Text', 'Svg'], [line]])])
    }
    // The balance is no window and has no bar: its block holds its name and amount and nothing drawn. Besides the eight bars the
    // only drawings are the hairlines, three between the four pools, each tall enough for the two windows of a block.
    const api = await ui.find({ key: 'band-api' })
    expect([at, reading(api), under(api, 'Svg')]).toEqual([at, ['DeepSeek', '$4.20'], []])
    expect([at, (await ruleSvgsOf(ui)).map(x => x.props.height), (await ui.findAll({ type: 'Svg' })).length]).toEqual([at, [ruleH, ruleH, ruleH], 11])
    await ui.unmount()
  }
  // The terminal draws no Svg at all: the same stacks, each window its figure alone.
  for (const { columns } of COMPACT) {
    const at = `terminal ${columns}`
    const ui = await $.ui.mount(band('terminal', false, columns))
    expect([at, await ui.findAll({ type: 'Svg' })]).toEqual([at, []])
    for (const [id, , lines] of STACKS) {
      expect([at, id, tagsOf(await ui.find({ key: `band-windows-${id}` }))]).toEqual([at, id, lines.map(() => 'Text')])
    }
    await ui.unmount()
  }
})

test('narrow band: DeepSeek fills the free second line of a last pool that has one window, starting under that pool\'s name', async ($, on) => {
  let line: Helper = DEEPSEEK_LINE
  // GLM Lite reports a session alone: its block has a second line to spare.
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { glm: () => SESSION_ONLY, deepseek: () => line })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const kota = kotaOf($)
  await kota()
  const SLOT_WORDS = [...PLAN_WORDS, 'GLM', 'oturum %0', 'DeepSeek', '$4.20']
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const { columns } of COMPACT) {
      const at = `${surface} ${columns}`
      const ui = await $.ui.mount(band(surface, false, columns))
      expect([at, await words(ui)]).toEqual([at, SLOT_WORDS])
      // The balance has no block of its own: the row holds the four pools' blocks and their hairlines, nothing after them.
      expect([at, keysOf((await ui.findAll({ type: 'Box' }))[0])]).toEqual([at, rowKeys(surface, ['agy', 'plan', 'gpt', 'glm'], false)])
      expect([at, await ui.find({ key: 'band-api' })]).toEqual([at, undefined])
      // The last pool is a column of two rows: its name and its one window, then the balance, which so starts at the left edge of
      // the name, under it, not under the `oturum` figure: the stack of windows holds that one window alone.
      const column = await ui.find({ key: 'band-pool-glm' })
      expect([at, column?.props.flexDirection, column?.props.alignItems, column?.props.flexShrink, keysOf(column)])
        .toEqual([at, 'column', 'flex-start', 0, ['band-parts-glm', 'band-slot-deepseek']])
      // The two rows stand directly one under the other, as the windows of a stack do: no room between them, so the balance is level with
      // the other blocks' second window (`hafta`) and the pool's own window with their first (`oturum`).
      expect([at, column?.props.rowGap, column?.props.gap, column?.props.paddingTop]).toEqual([at, undefined, undefined, undefined])
      expect([at, reading(kids(column)[0]), reading(kids(column)[1])]).toEqual([at, ['GLM', 'oturum %0'], ['DeepSeek', '$4.20']])
      expect([at, tagsOf(await ui.find({ key: 'band-parts-glm' })), reading(await ui.find({ key: 'band-windows-glm' }))]).toEqual([at, ['Text', 'Box'], ['oturum %0']])
      // The pool's one window keeps its bar on the desktop (the pool's block holds that one drawing); the balance under it has none.
      expect([at, under(column, 'Svg').map(x => x.props?.alt)]).toEqual([at, surface === 'desktop' ? ['GLM oturum %0'] : []])
      // The balance reads as it does anywhere: its name bold in white, its amount in DeepSeek's blue where colour is drawn, else dim.
      const slot = await ui.find({ key: 'band-slot-deepseek' })
      expect([at, slot?.props.flexDirection, tagsOf(slot), under(slot, 'Svg')]).toEqual([at, 'row', ['Text', 'Text'], []])
      const name = await ui.find({ type: 'Text', text: /^DeepSeek$/ })
      expect([at, name?.props.bold, name?.props.color, name?.props.dimColor]).toEqual([at, true, '#ffffff', undefined])
      const amount = await ui.find({ type: 'Text', text: /^\$4\.20$/ })
      expect([at, amount?.props.color, amount?.props.dimColor]).toEqual([at, ...(surface === 'desktop' ? ['#4d6bfe', undefined] : [undefined, true])])
      // The other three pools are plain blocks: their parts and nothing under them.
      for (const id of ['agy', 'plan', 'gpt']) expect([at, id, keysOf(await ui.find({ key: `band-pool-${id}` }))]).toEqual([at, id, [`band-parts-${id}`]])
      // On the desktop the pool that lends its line is a bar shorter than its neighbours (the balance has no bar) and is held to the top of the
      // row, so that the balance is level with their second window and not half a bar lower; the others keep the row's centring. On the
      // terminal no block is shorter than another.
      expect([at, column?.props.alignSelf]).toEqual([at, surface === 'desktop' ? 'flex-start' : undefined])
      for (const id of ['agy', 'plan', 'gpt']) expect([at, id, (await ui.find({ key: `band-pool-${id}` }))?.props.alignSelf]).toEqual([at, id, undefined])
      await ui.unmount()
    }
  }

  // An empty balance warns in its place all the same: $0.00 in the warning colour, bold.
  line = JSON.stringify({ configured: true, available: true, balances: [{ currency: 'USD', total: 0 }] }) + '\n'
  await kota()
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount(band(surface, false, NARROW))
    expect(reading(await ui.find({ key: 'band-slot-deepseek' }))).toEqual(['DeepSeek', '$0.00'])
    const zero = await ui.find({ type: 'Text', text: /^\$0\.00$/ })
    expect([surface, zero?.props.color, zero?.props.bold]).toEqual([surface, 'warning', true])
    await ui.unmount()
  }

  // The wide and the medium band do not do this: the balance keeps its own group, at the end of the row, as it always had.
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const columns of [WIDE, MEDIUM]) {
      const ui = await $.ui.mount(band(surface, false, columns))
      expect(keysOf((await ui.findAll({ type: 'Box' }))[0])).toEqual(['band-plan', 'band-spacer', 'band-api'])
      expect(await ui.find({ key: 'band-slot-deepseek' })).toBeFalsy()
      expect(reading(await ui.find({ key: 'band-api' }))).toEqual(['DeepSeek', '$0.00'])
      await ui.unmount()
    }
  }
})

test('narrow band: a last pool of another name does as well; with one window it is the one that lends its second line', async ($, on) => {
  // GLM has no key, so GPT is the last plan pool, and the Codex reply holds its session alone.
  const sessionOnly = JSON.stringify({ id: 2, result: { rateLimits: { primary: { usedPercent: 3, windowDurationMins: 300, resetsAt: 1796921875 } } } }) + '\n'
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { codex: () => sessionOnly, deepseek: () => DEEPSEEK_LINE })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const { columns } of COMPACT) {
      const at = `${surface} ${columns}`
      const ui = await $.ui.mount(band(surface, false, columns))
      expect([at, keysOf((await ui.findAll({ type: 'Box' }))[0])]).toEqual([at, rowKeys(surface, ['agy', 'plan', 'gpt'], false)])
      const column = await ui.find({ key: 'band-pool-gpt' })
      expect([at, keysOf(column), reading(column)]).toEqual([at, ['band-parts-gpt', 'band-slot-deepseek'], ['GPT', 'oturum %3', 'DeepSeek', '$4.20']])
      expect([at, await ui.find({ key: 'band-pool-glm' })]).toEqual([at, undefined])
      await ui.unmount()
    }
  }
})

test('narrow band: a last pool with both its windows leaves the balance a block of its own at the end of the row, its accounts stacked and right-aligned', async ($, on) => {
  let glm: Helper = GLM_LINE
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { glm: () => glm, deepseek: () => DEEPSEEK_LINE })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const kota = kotaOf($)
  await kota()
  // First GLM, with both its windows, is the last plan pool; then GLM has no key and GPT, with both of its, is.
  for (const [last, ids, plans] of [
    ['glm', ['agy', 'plan', 'gpt', 'glm'], FULL_WORDS.slice(0, -2)],
    ['gpt', ['agy', 'plan', 'gpt'], PLAN_WORDS],
  ] as const) {
    for (const surface of ['desktop', 'terminal'] as const) {
      for (const { columns } of COMPACT) {
        const at = `${last} ${surface} ${columns}`
        const ui = await $.ui.mount(band(surface, false, columns))
        expect([at, await words(ui)]).toEqual([at, [...plans, 'DeepSeek', '$4.20']])
        // The row is the plans' blocks and hairlines and then the balance's block: the last of the row, so at its right end, where it
        // sets its accounts one over another, right-aligned. Being one line, that account sits level with the middle of the row on the
        // desktop and with its first line on the terminal.
        const outer = (await ui.findAll({ type: 'Box' }))[0]
        expect([at, keysOf(outer), outer?.props.alignItems]).toEqual([at, rowKeys(surface, ids, true), surface === 'desktop' ? 'center' : 'flex-start'])
        const api = await ui.find({ key: 'band-api' })
        expect([at, api?.props.flexDirection, api?.props.alignItems, api?.props.flexGrow, api?.props.flexShrink]).toEqual([at, 'column', 'flex-end', undefined, 0])
        expect([at, keysOf(api), reading(api)]).toEqual([at, ['band-pool-deepseek'], ['DeepSeek', '$4.20']])
        expect([at, (await ui.find({ key: 'band-pool-deepseek' }))?.props.flexDirection]).toEqual([at, 'row'])
        // Nothing is lent: no slot, and the last plan pool is a plain block with both its windows (each over its bar on the desktop).
        // The balance's block holds no bar: a balance is no window.
        expect([at, await ui.find({ key: 'band-slot-deepseek' })]).toEqual([at, undefined])
        expect([at, keysOf(await ui.find({ key: `band-pool-${last}` })), tagsOf(await ui.find({ key: `band-windows-${last}` }))])
          .toEqual([at, [`band-parts-${last}`], surface === 'desktop' ? ['Box', 'Box'] : ['Text', 'Text']])
        expect([at, under(api, 'Svg')]).toEqual([at, []])
        // No block lends its line here, so none is held to the top: they are all as tall as each other.
        expect([at, (await ui.find({ key: `band-pool-${last}` }))?.props.alignSelf]).toEqual([at, undefined])
        await ui.unmount()
      }
    }
    glm = NO_KEY
    await kota()
  }
})

test('narrow band: a last pool that could not be read has no window to spare, so the balance has its block, the pool its name alone', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { codex: () => { throw new Error('ENOENT') }, deepseek: () => DEEPSEEK_LINE })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const { columns } of COMPACT) {
      const at = `${surface} ${columns}`
      const ui = await $.ui.mount(band(surface, false, columns))
      expect([at, await words(ui)]).toEqual([at, ['AGY', 'oturum %11', 'hafta %59', 'Claude', 'oturum %24', 'hafta %90', 'GPT okunamadı', 'DeepSeek', '$4.20']])
      // The unreadable pool is its name in warning colour and nothing else: no stack, and no slot for the balance.
      const parts = await ui.find({ key: 'band-parts-gpt' })
      expect([at, tagsOf(parts), parts?.props.alignItems]).toEqual([at, ['Text'], surface === 'desktop' ? 'center' : 'flex-start'])
      expect([at, await ui.find({ key: 'band-windows-gpt' }), await ui.find({ key: 'band-slot-deepseek' })]).toEqual([at, undefined, undefined])
      expect([at, keysOf(await ui.find({ key: 'band-pool-gpt' }))]).toEqual([at, ['band-parts-gpt']])
      const warn = await ui.find({ type: 'Text', text: /^GPT okunamadı$/ })
      expect([at, warn?.props.bold, warn?.props.color]).toEqual([at, true, 'warning'])
      expect([at, keysOf((await ui.findAll({ type: 'Box' }))[0])]).toEqual([at, rowKeys(surface, ['agy', 'plan', 'gpt'], true)])
      await ui.unmount()
    }
  }
})

test('narrow band: a balance with no plan pool beside it stays alone at the right end of the row, its block after the spacer that takes the room', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON })
  on('state.get', () => stored({
    agy: [], agyError: '', plan: [], updatedAt: 1,
    deepseek: { available: true, balances: [{ currency: 'USD', total: 4.2 }] }, configured: { deepseek: true },
  }) as never)
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const { columns, size } of COMPACT) {
      const at = `${surface} ${columns}`
      const ui = await $.ui.mount(band(surface, false, columns))
      expect([at, keysOf((await ui.findAll({ type: 'Box' }))[0])]).toEqual([at, ['band-spacer', 'band-api']])
      expect([at, await words(ui)]).toEqual([at, ['DeepSeek', '$4.20']])
      expect([at, await sizesOf(ui)]).toEqual([at, [surface === 'desktop' ? size : undefined]])
      // No hairline: a lone pool has nothing to be told from.
      expect([at, await ui.findAll({ type: 'Svg' })]).toEqual([at, []])
      await ui.unmount()
    }
  }
})

test('narrow band: with no balance there is no slot and no block for one; the plans keep the row, a lone window leaves its second line empty', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON }, { glm: () => SESSION_ONLY })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const { columns } of COMPACT) {
      const at = `${surface} ${columns}`
      const ui = await $.ui.mount(band(surface, false, columns))
      expect([at, await words(ui)]).toEqual([at, [...PLAN_WORDS, 'GLM', 'oturum %0']])
      expect([at, keysOf((await ui.findAll({ type: 'Box' }))[0])]).toEqual([at, rowKeys(surface, ['agy', 'plan', 'gpt', 'glm'], false)])
      for (const key of ['band-api', 'band-slot-deepseek', 'band-spacer']) expect([at, key, await ui.find({ key })]).toEqual([at, key, undefined])
      // GLM is a block like the rest, its stack one window tall (that one window with its bar on the desktop).
      expect([at, keysOf(await ui.find({ key: 'band-pool-glm' })), tagsOf(await ui.find({ key: 'band-windows-glm' }))])
        .toEqual([at, ['band-parts-glm'], [surface === 'desktop' ? 'Box' : 'Text']])
      await ui.unmount()
    }
  }
})

test('apiSlot: the first API account takes the last plan pool\'s free line only when that pool has exactly one window; the rest stay for the block at the right', () => {
  expect([apiSlot(1, ['a', 'b']), apiSlot(1, ['a'])]).toEqual([{ slot: 'a', rest: ['b'] }, { slot: 'a', rest: [] }])
  // Both windows, none (an unreadable pool), or no plan pool at all: no free line, so every account goes to the block.
  expect([apiSlot(2, ['a', 'b']), apiSlot(0, ['a']), apiSlot(undefined, ['a'])]).toEqual([
    { slot: undefined, rest: ['a', 'b'] }, { slot: undefined, rest: ['a'] }, { slot: undefined, rest: ['a'] },
  ])
  // No account: nothing to place.
  expect([apiSlot(1, []), apiSlot(2, [])]).toEqual([{ slot: undefined, rest: [] }, { slot: undefined, rest: [] }])
})

test('the room between the parts, per layout: wide keeps its cells and medium goes to the smallest steps on the desktop; the compact layout starts from the middle with one fixed, comfortable room between neighbours (a hairline has the same room either side) and keeps clear of the edges', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON }, FULL_SET)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  // Wide is untouched: 3 cells around a hairline on the desktop, 1 on the terminal, 2 and 1 inside a pool, and as many between its
  // two windows. Medium, on the desktop, goes to the smallest steps of the spacing scale: `xs` is the smallest, `sm` one up, between a
  // pool's two windows so that its session and its week stay apart; on the terminal it keeps its cells.
  const roomy = { band: 3, group: 3, pool: 3, name: 2, window: 2 }
  const tight = { band: 'xs', group: 'xs', pool: 'xs', name: 'xs', window: 'sm' }
  const cell = { band: 1, group: 1, pool: 1, name: 1, window: 1 }
  // The second plan pool's box, where a hairline stands first, then the parts of the pool: on the desktop the hairline is a keyed
  // box holding its Svg, on the terminal a "|" of text.
  const svgRule = ['band-rule-plan', 'band-parts-plan']
  const textRule = ['|', 'band-parts-plan']
  const shapeOf = (el?: { children?: unknown[] }) =>
    (el?.children ?? []).map(c => (reading(c).join('') === '|' ? '|' : (c as { props?: { key?: string } }).props?.key))
  for (const [surface, columns, gaps, pool] of [
    ['desktop', WIDE, roomy, svgRule],
    ['desktop', MEDIUM, tight, svgRule],
    ['terminal', WIDE, cell, textRule],
    ['terminal', MEDIUM, cell, textRule],
  ] as const) {
    const ui = await $.ui.mount(band(surface, false, columns))
    const got = await gapsOf(ui)
    expect([surface, columns, got]).toEqual([surface, columns, gaps])
    // The hairline is the first part of the pool that follows it, with no margin of its own: before it lies the group's gap, after
    // it the pool's, and the two are one and the same (a step name or a number of cells, never the NaN of a difference of the two).
    expect([surface, columns, shapeOf(await ui.find({ key: 'band-pool-plan' }))]).toEqual([surface, columns, pool])
    expect([surface, columns, got.pool]).toEqual([surface, columns, got.group])
    for (const box of await ui.findAll({ type: 'Box' })) expect(box.props.marginRight).toBeUndefined()
    await ui.unmount()
  }

  // The compact row (narrow) sets its blocks from the middle of the band outward (`center`) with one fixed room between two neighbours (its
  // own gap), a hairline one of them like a block, and keeps a padding from each edge: the desktop `md` around a hairline and from the
  // edges, and `sm` between a pool's name and its figures; the terminal two cells between the pools (the narrow band has no hairlines
  // and keeps nothing from the edges) and a cell between a name and its figures. The windows are stacked, so have no room between them.
  for (const [surface, columns, mode, name, ids] of [
    ['desktop', NARROW, 'narrow', 'sm', ['band-pool-agy', 'band-rule-plan', 'band-pool-plan']],
    ['terminal', NARROW, 'narrow', 1, ['band-pool-agy', 'band-pool-plan', 'band-pool-gpt']],
  ] as const) {
    const ui = await $.ui.mount(band(surface, false, columns))
    const at = `${surface} ${columns}`
    const { edge, group } = COMPACT_ROOM[surface][mode]
    const outer = (await ui.findAll({ type: 'Box' }))[0]
    expect([at, outer?.props.columnGap, outer?.props.justifyContent, outer?.props.paddingX]).toEqual([at, group, 'center', edge])
    // Nothing in the row grows to take the room that is left: it stays at the sides, the blocks together in the middle.
    expect([at, kids(outer).map(c => c.props?.flexGrow)]).toEqual([at, kids(outer).map(() => undefined)])
    // The hairline is a child of the row between two blocks, none of its own room: the one gap before it and after it, and so the
    // same room either side, midway between the two.
    expect([at, keysOf(outer).slice(0, 3)]).toEqual([at, ids])
    // The row has no group inside it for a gap of its own, and nothing sets a margin.
    expect([at, await ui.find({ key: 'band-plan' })]).toEqual([at, undefined])
    const gap = async (key: string) => (await ui.find({ key }))?.props.columnGap
    expect([at, await gap('band-parts-agy'), await gap('band-pool-deepseek'), await gap('band-windows-agy')]).toEqual([at, name, name, undefined])
    for (const box of await ui.findAll({ type: 'Box' })) expect([at, box.props.marginRight]).toEqual([at, undefined])
    await ui.unmount()
  }
})

// What each of the two windows of a pool reads, so that the one that is higher is told apart from the other.
// Antigravity's session is the higher, the Claude plan's week is, ChatGPT's two are equal, GLM reports a session alone.
const agyOf = (session: number, week: number) => JSON.stringify({ command: { data: { groups: [
  { name: 'Gemini Models', buckets: [
    { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 1 - week, reset_time: '' },
    { id: 'gemini-5h', window: '5h', remaining_fraction: 1 - session, reset_time: '' },
  ] },
] } } })
const codexOf = (session: number, week: number) => JSON.stringify({ id: 2, result: { rateLimits: {
  primary: { usedPercent: session, windowDurationMins: 300, resetsAt: 1796921875 },
  secondary: { usedPercent: week, windowDurationMins: 10080, resetsAt: 1796919521 },
} } }) + '\n'
const SESSION_ONLY = JSON.stringify({ configured: true, rows: [{ span: 'session', used: 0, resetAt: '2026-12-10T14:30:00.000Z' }] }) + '\n'

test('every width tells both windows of every pool, whichever is higher; a pool that reports one window tells that one', async ($, on) => {
  engine(on, { exitCode: 0, stdout: agyOf(0.8, 0.3) }, {
    usage: () => ({ startedAt: 0, context: {}, rateLimits: [{ kind: 'five_hour', percentUsed: 10 }, { kind: 'seven_day', percentUsed: 55 }] }),
    codex: () => codexOf(30, 30),
    glm: () => SESSION_ONLY,
    deepseek: () => DEEPSEEK_LINE,
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const columns of [WIDE, MEDIUM, NARROW]) {
      const ui = await $.ui.mount(band(surface, false, columns))
      // AGY 80% session over a 30% week, Claude 10% over 55%, GPT 30% both ways, GLM only a session at 0%: every one is
      // there under its whole word, the higher or not; the DeepSeek balance is no window and reads as it does at any width.
      expect(await words(ui)).toEqual([
        'AGY', 'oturum %80', 'hafta %30', 'Claude', 'oturum %10', 'hafta %55', 'GPT', 'oturum %30', 'hafta %30', 'GLM', 'oturum %0', 'DeepSeek', '$4.20',
      ])
      // No figure is cut down to a percent and a letter.
      expect(await ui.find({ type: 'Text', text: /%[a-z]$/ })).toBeFalsy()
      // Each window has its own bar on the desktop at every width, medium's and narrow's as well as wide's, the lone GLM session too;
      // the terminal draws none.
      expect([columns, (await barsOf(ui)).map(x => x.props.alt)]).toEqual([columns, surface === 'desktop' ? [
        'AGY oturum %80', 'AGY hafta %30', 'Claude oturum %10', 'Claude hafta %55', 'GPT oturum %30', 'GPT hafta %30', 'GLM oturum %0',
      ] : []])
      await ui.unmount()
    }
  }
})

// The width of a window's bar in px on the desktop at each of the three band widths: wide's own, then medium's and narrow's, both thinner (56).
const barAt = (columns: number) => (columns === WIDE ? 72 : 56)

test('a window warns from 85%, in its text at every width and in its bar wherever bars are drawn (the desktop, at every width); just under it does not', async ($, on) => {
  engine(on, { exitCode: 0, stdout: agyOf(0.4, 0.2) }, {
    // Claude's session is at exactly 85%; ChatGPT's at 84%.
    usage: () => ({ startedAt: 0, context: {}, rateLimits: [{ kind: 'five_hour', percentUsed: 85 }, { kind: 'seven_day', percentUsed: 40 }] }),
    codex: () => codexOf(84, 20),
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const columns of [WIDE, MEDIUM, NARROW]) {
      const ui = await $.ui.mount(band(surface, false, columns))
      expect(await words(ui)).toEqual(['AGY', 'oturum %40', 'hafta %20', 'Claude', 'oturum %85', 'hafta %40', 'GPT', 'oturum %84', 'hafta %20'])
      const hot = await ui.find({ type: 'Text', text: /^oturum %85$/ })
      expect([hot?.props.color, hot?.props.bold, hot?.props.dimColor]).toEqual(['warning', true, undefined])
      for (const calm of ['oturum %40', 'oturum %84', 'hafta %40']) {
        const t = await ui.find({ type: 'Text', text: new RegExp(`^${calm}$`) })
        expect([calm, t?.props.color, t?.props.bold, t?.props.dimColor]).toEqual([calm, undefined, undefined, true])
      }
      const bars = await barsOf(ui)
      if (surface === 'desktop') {
        // At every width: Claude's 85% bar is red (the fill 85% of the bar's width), ChatGPT's 84% one in ChatGPT's own green, Antigravity's in its blue.
        const bar = barAt(columns)
        const red = `<rect width="${Math.round(bar * 0.85)}" height="3" rx="1.5" fill="#e5484d"/>`
        expect([columns, bars.map(x => x.props.width)]).toEqual([columns, Array(6).fill(bar)])
        expect([columns, String(bars.find(x => x.props.alt === 'Claude oturum %85')?.props.source).includes(red)]).toEqual([columns, true])
        expect(String(bars.find(x => x.props.alt === 'GPT oturum %84')?.props.source)).toMatch(/fill="#10a37f"/)
        expect(String(bars.find(x => x.props.alt === 'GPT oturum %84')?.props.source)).not.toMatch(/fill="#e5484d"/)
        expect(String(bars.find(x => x.props.alt === 'AGY oturum %40')?.props.source)).toMatch(/fill="#4285f4"/)
      } else {
        expect(bars).toEqual([])
      }
      await ui.unmount()
    }
  }
})

test('at every width: a lone window keeps its own word; stale figures stay italic, their bars grey; an unread pool still says so', async ($, on) => {
  let agy: 'ok' | 'bad' = 'ok'
  engine(on, () => ({ exitCode: 0, stdout: agy === 'ok' ? AGY_JSON : 'not json' }), {
    // The plan reports only its week; Codex cannot start.
    usage: () => ({ startedAt: 0, context: {}, rateLimits: [PLAN_LIMITS[1]] }),
    codex: () => { throw new Error('ENOENT') },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await kotaOf($)()
  agy = 'bad'
  await kotaOf($)()
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const columns of [WIDE, MEDIUM, NARROW]) {
      const ui = await $.ui.mount(band(surface, false, columns))
      expect(await words(ui)).toEqual(['AGY', 'oturum %11', 'hafta %59', 'Claude', 'hafta %90', 'GPT okunamadı'])
      for (const stale of [/^oturum %11$/, /^hafta %59$/]) expect((await ui.find({ type: 'Text', text: stale }))?.props.italic).toBe(true)
      expect((await ui.find({ type: 'Text', text: /^hafta %90$/ }))?.props.italic).toBe(undefined)
      const warn = await ui.find({ type: 'Text', text: /^GPT okunamadı$/ })
      expect([warn?.props.bold, warn?.props.color]).toEqual([true, 'warning'])
      if (surface === 'desktop') {
        // On every layout, narrow's compact one included, the unread pool's name is set in the same text size as the rest.
        expect(await sizesOf(ui)).toEqual([columns === WIDE ? undefined : columns === MEDIUM ? 'footnote' : 'caption'])
        // At every width, medium's and narrow's included, the stale figures' bars are grey and the warning one's red, each as wide as
        // its layout's bar; the pool with nothing to show has no bar.
        const bars = await barsOf(ui)
        expect([columns, bars.map(x => x.props.alt)]).toEqual([columns, ['AGY oturum %11', 'AGY hafta %59', 'Claude hafta %90']])
        expect([columns, bars.map(x => x.props.width)]).toEqual([columns, Array(3).fill(barAt(columns))])
        expect(String(bars[0]?.props.source)).toMatch(/<rect width="\d+" height="3" rx="1.5" fill="#8b93a1"\/>/)
        expect(String(bars[1]?.props.source)).toMatch(/<rect width="\d+" height="3" rx="1.5" fill="#8b93a1"\/>/)
        expect(String(bars[2]?.props.source)).toMatch(/fill="#e5484d"/)
      } else {
        expect(await barsOf(ui)).toEqual([])
      }
      await ui.unmount()
    }
  }
})

test('/kota ends with the width the band was last given and the layout it picks', async ($, on) => {
  engine(on, { exitCode: 0, stdout: AGY_JSON })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const lastLine = async () => {
    const lines = (await kotaOf($)()).split('\n')
    return lines[lines.length - 1]
  }
  // No band has been drawn yet: nothing is known of its width, and the line says so.
  expect(await lastLine()).toBe('Şerit genişliği: ölçülmedi')
  // After "Son güncelleme": the last line of the answer, whichever surface drew the band.
  expect((await kotaOf($)()).split('\n').slice(-2, -1)[0]).toMatch(/^Son güncelleme \d\d:\d\d$/)
  for (const surface of ['desktop', 'terminal'] as const) {
    for (const [columns, line] of [
      [WIDE_COLUMNS, 'Şerit genişliği: 144 sütun (wide)'],
      [110, 'Şerit genişliği: 110 sütun (medium)'],
      [MEDIUM_COLUMNS, 'Şerit genişliği: 108 sütun (medium)'],
      [MEDIUM_COLUMNS - 1, 'Şerit genişliği: 107 sütun (narrow)'],
    ] as const) {
      const ui = await $.ui.mount(band(surface, false, columns))
      await ui.unmount()
      expect(await lastLine()).toBe(line)
    }
  }
  // A band that draws nothing (a survey holds it) was still given its width.
  const survey = await $.ui.mount(band('terminal', true, 100))
  await survey.unmount()
  expect(await lastLine()).toBe('Şerit genişliği: 100 sütun (narrow)')
  // The engine has measured none: the line says that, not a width of its own.
  const unmeasured = await $.ui.mount(band('terminal'))
  await unmeasured.unmount()
  expect(await lastLine()).toBe('Şerit genişliği: ölçülmedi')
})

test('widthLine: the cells and the layout they pick; a width that was never measured is told so', () => {
  expect([widthLine(144), widthLine(143), widthLine(108), widthLine(107), widthLine(0), widthLine(undefined), widthLine(Number.NaN), widthLine('99')]).toEqual([
    'Şerit genişliği: 144 sütun (wide)',
    'Şerit genişliği: 143 sütun (medium)',
    'Şerit genişliği: 108 sütun (medium)',
    'Şerit genişliği: 107 sütun (narrow)',
    'Şerit genişliği: 0 sütun (wide)',
    'Şerit genişliği: ölçülmedi',
    'Şerit genişliği: ölçülmedi',
    'Şerit genişliği: ölçülmedi',
  ])
})

test('helper lines: no key, a key that failed, and figures are told apart; odd failure text never reaches the screen', () => {
  expect([helperConfigured(NO_KEY), helperConfigured(GLM_LINE), helperConfigured('{"configured":true,"error":"http 401"}')]).toEqual([false, true, true])
  expect([helperConfigured(''), helperConfigured('node: not found'), helperConfigured('{"rows":[]}'), helperConfigured('[1]')]).toEqual([undefined, undefined, undefined, undefined])
  expect(helperError('{"configured":true,"error":"http 401"}')).toBe('http 401')
  expect(helperError('{"configured":true,"error":"api 1001"}')).toBe('api 1001')
  expect(helperError('{"configured":true,"error":"line one\\nline two"}')).toBe(undefined)
  expect(helperError(`{"configured":true,"error":"${'x'.repeat(41)}"}`)).toBe(undefined)
  expect(helperError(GLM_LINE)).toBe(undefined)
})

test('parseGlm: session first then week, labels in Turkish; anything it cannot read throws', () => {
  const rows = parseGlm(GLM_LINE)
  expect(rows.map(r => [r.label, r.short, Math.round(r.used * 100), r.span, r.resetAt])).toEqual([
    ['GLM · oturum', 'GLM oturum', 12, 'session', '2026-12-10T14:30:00.000Z'],
    ['GLM · hafta', 'GLM hafta', 40, 'week', '2026-12-15T12:13:00.000Z'],
  ])
  // A pool with no key, one whose call failed, no windows, and noise are no reading.
  for (const bad of [NO_KEY, '{"configured":true,"error":"http 401"}', '{"configured":true,"rows":[]}', '{"configured":true,"rows":[{"span":"month","used":0.5}]}', 'not json', '']) {
    expect(() => parseGlm(bad)).toThrow()
  }
  // Bad fields: no %NaN, usage kept within 0..1, an unreal reset time unknown, a row with no usage left out.
  const odd = parseGlm(JSON.stringify({ configured: true, rows: [
    { span: 'session', used: 7, resetAt: 'tomorrow-ish' },
    { span: 'week', used: 'a lot', resetAt: '2026-12-15T12:13:00.000Z' },
    { span: 'session', used: Number.NaN },
  ] }))
  expect(odd.map(r => [r.short, r.used, r.resetAt])).toEqual([['GLM oturum', 1, '']])
})

test('parseDeepseek and the band text: USD preferred, symbols, the low-balance line', () => {
  const both = parseDeepseek(DEEPSEEK_LINE)
  expect(both).toEqual({ available: true, balances: [{ currency: 'USD', total: 4.2 }, { currency: 'CNY', total: 30 }] })
  expect(deepseekShown(both)).toEqual({ text: '$4.20', warn: false })
  expect(deepseekShown({ available: true, balances: [{ currency: 'CNY', total: 30 }, { currency: 'USD', total: 1 }] })).toEqual({ text: '$1.00', warn: false })
  expect(deepseekShown({ available: true, balances: [{ currency: 'CNY', total: 0.99 }] })).toEqual({ text: '¥0.99', warn: true })
  expect(deepseekShown({ available: false, balances: [{ currency: 'USD', total: 9 }] })).toEqual({ text: '$9.00', warn: true })
  expect(deepseekShown({ available: false, balances: [] })).toEqual({ text: 'bakiye yok', warn: true })
  expect([money('USD', 4.2), money('CNY', 1234.5), money('EUR', 2)]).toEqual(['$4.20', '¥1234.50', 'EUR 2.00'])
  expect(balanceLines({ available: true, balances: [{ currency: 'USD', total: 4.2 }] })).toEqual(['Bakiye (USD): $4.20'])
  expect(balanceLines({ available: false, balances: [] })).toEqual(['Bakiye yok !', 'API çağrıları için bakiye yetersiz !'])
  // Lower-case currencies are read as upper, a total that is not a number is left out, a missing flag reads as available.
  expect(parseDeepseek('{"configured":true,"balances":[{"currency":"usd","total":2},{"currency":"CNY","total":"3"},{"total":5}]}'))
    .toEqual({ available: true, balances: [{ currency: 'USD', total: 2 }] })
  for (const bad of [NO_KEY, '{"configured":true,"error":"timeout"}', '{"configured":true}', 'not json']) expect(() => parseDeepseek(bad)).toThrow()
})

test('lib/deepseek: the balance reply, its amounts strings or numbers', () => {
  expect([amount('4.20'), amount(' 7 '), amount(3), amount(''), amount('abc'), amount(Number.NaN), amount(null)]).toEqual([4.2, 7, 3, undefined, undefined, undefined, undefined])
  expect(balanceLine({
    is_available: true,
    balance_infos: [
      { currency: 'CNY', total_balance: '110.00', granted_balance: '10.00', topped_up_balance: '100.00' },
      { currency: 'usd', total_balance: 4.2 },
      { currency: 'USD', total_balance: 'n/a' },
    ],
  })).toEqual({ configured: true, available: true, balances: [{ currency: 'CNY', total: 110 }, { currency: 'USD', total: 4.2 }] })
  // No flag: the account counts as available while any balance is above zero.
  expect(balanceLine({ balance_infos: [{ currency: 'USD', total_balance: '0.00' }] }).available).toBe(false)
  expect(balanceLine({ balance_infos: [{ currency: 'USD', total_balance: '0.01' }] }).available).toBe(true)
  for (const bad of [null, 'x', {}, { balance_infos: 'x' }]) expect(() => balanceLine(bad)).toThrow()
})

test('lib/glm: windows told apart by their size, not by the limit type; resets in ms or s; a reset past its window is unknown', () => {
  const now = Date.UTC(2026, 11, 11, 9, 0)
  const hour = 3600e3
  const reply = (limits: unknown[]) => ({ code: 200, success: true, data: { level: 'pro', limits } })
  const rows = glmRows(reply([
    { type: 'TIME_LIMIT', unit: 5, number: 1, usage: 1000, currentValue: 90, percentage: 9, nextResetTime: now + 20 * 24 * hour },
    { type: 'TOKENS_LIMIT', unit: 6, number: 1, percentage: 40, nextResetTime: now + 3 * 24 * hour },
    { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 12, nextResetTime: now + 2 * hour },
  ]), now)
  expect(rows).toEqual([
    { span: 'session', used: 0.12, resetAt: new Date(now + 2 * hour).toISOString() },
    { span: 'week', used: 0.4, resetAt: new Date(now + 3 * 24 * hour).toISOString() },
  ])
  // The newer CREDIT_LIMIT name, the same 5 hours as 300 minutes, reset in epoch seconds, used from the counts, and over 100% held at 1.
  const credit = glmRows(reply([
    { type: 'CREDIT_LIMIT', unit: 5, number: 300, usage: 200, currentValue: 50, remaining: 150, nextResetTime: Math.floor((now + hour) / 1000) },
    { type: 'CREDIT_LIMIT', unit: 1, number: 7, percentage: 130, nextResetTime: now + 24 * hour },
  ]), now)
  expect(credit).toEqual([
    { span: 'session', used: 0.25, resetAt: new Date(now + hour).toISOString() },
    { span: 'week', used: 1, resetAt: new Date(now + 24 * hour).toISOString() },
  ])
  // A 5-hour reset ten hours away is not believable: usage kept, time unknown. Other windows and rows without usage are left out.
  const odd = glmRows({ limits: [
    { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 3, nextResetTime: now + 10 * hour },
    { type: 'TOKENS_LIMIT', unit: 6, number: 1, nextResetTime: now + hour },
    { type: 'TOKENS_LIMIT', unit: 1, number: 1, percentage: 50 },
    { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 99 },
    null,
  ] }, now)
  expect(odd).toEqual([{ span: 'session', used: 0.03, resetAt: '' }])
  expect(glmRows(reply([{ type: 'TIME_LIMIT', unit: 5, number: 1, percentage: 9 }]), now)).toEqual([])
  for (const bad of [null, 'x', {}, { data: {} }, { data: { limits: 'x' } }]) expect(() => glmRows(bad, now)).toThrow()
})

test('lib/glm: chelper config lines and which of the two hosts gets the key', () => {
  expect(chelperConfig('lang: zh_CN\nplan: glm_coding_plan_china\napi_key: fake-key-for-tests\n')).toEqual({ plan: 'glm_coding_plan_china', apiKey: 'fake-key-for-tests' })
  // CRLF, quotes, a trailing comment, extra spaces; an empty or null key is none; nested or indented lines are not read.
  expect(chelperConfig("plan: 'glm_coding_plan_global'\r\napi_key:   \"fake-quoted-key\"   # saved by chelper\r\n")).toEqual({ plan: 'glm_coding_plan_global', apiKey: 'fake-quoted-key' })
  expect(chelperConfig('api_key:\nplan: null\n')).toEqual({})
  expect(chelperConfig('api_key: ~\n')).toEqual({})
  expect(chelperConfig('other:\n  api_key: fake-nested-key\n')).toEqual({})
  // The base URL of Claude Code wins when it names one of the two hosts, then the plan, then the global host.
  expect(glmHost('https://open.bigmodel.cn/api/anthropic', undefined)).toBe(CHINA_HOST)
  expect(glmHost('https://api.z.ai/api/anthropic', 'glm_coding_plan_china')).toBe(GLOBAL_HOST)
  expect(glmHost(undefined, 'glm_coding_plan_china')).toBe(CHINA_HOST)
  expect(glmHost('https://api.anthropic.com', 'glm_coding_plan_global')).toBe(GLOBAL_HOST)
  expect(glmHost(undefined, undefined)).toBe(GLOBAL_HOST)
  // Never any other host, whatever the base URL says.
  expect(glmHost('https://api.z.ai.evil.example/api', undefined)).toBe(GLOBAL_HOST)
  expect(glmHost('https://evil.example/open.bigmodel.cn', 'glm_coding_plan_china')).toBe(CHINA_HOST)
})

// What `reg query HKCU\Environment /v NAME` prints for one value: a blank line, the key, the indented
// value line, a blank line. Made up here, with no real variable, no real key and no reg call.
const regOut = (name: string, type: string, value: string) => `\r\nHKEY_CURRENT_USER\\Environment\r\n    ${name}    ${type}    ${value}\r\n\r\n`

test('lib/regenv: a user variable read from the text `reg query` prints; REG_EXPAND_SZ expanded, anything else no value', () => {
  const env = { USERPROFILE: 'D:\\Users\\fake', Temp: 'D:\\Fake\\Temp', NOT_TEXT: undefined }
  // REG_SZ: everything after the type token, trimmed, otherwise as it is (inner blanks kept, no %VAR% filled in).
  expect(parseRegValue(regOut('DEEPSEEK_API_KEY', 'REG_SZ', 'fake-key-for-tests'), 'DEEPSEEK_API_KEY')).toBe('fake-key-for-tests')
  expect(parseRegValue(regOut('DEEPSEEK_API_KEY', 'REG_SZ', '   fake key  with blanks   '), 'DEEPSEEK_API_KEY')).toBe('fake key  with blanks')
  expect(parseRegValue(regOut('X', 'REG_SZ', '%USERPROFILE%\\fake'), 'X', env)).toBe('%USERPROFILE%\\fake')
  // LF line ends, tabs between the fields, no indent, and a name stored in other letters are all read.
  expect(parseRegValue('HKEY_CURRENT_USER\\Environment\n    ZAI_API_KEY    REG_SZ    fake-lf\n', 'ZAI_API_KEY')).toBe('fake-lf')
  expect(parseRegValue('\tZAI_API_KEY\tREG_SZ\tfake-tab', 'ZAI_API_KEY')).toBe('fake-tab')
  expect(parseRegValue(regOut('Zai_Api_Key', 'REG_SZ', 'fake-case'), 'ZAI_API_KEY')).toBe('fake-case')
  // REG_EXPAND_SZ: each %VAR% is filled in from env (names compared without case); a name env lacks, or holds no text for, stays as written.
  expect(parseRegValue(regOut('X', 'REG_EXPAND_SZ', '%UserProfile%\\keys\\%TEMP%\\%NOPE%\\%NOT_TEXT%'), 'X', env))
    .toBe('D:\\Users\\fake\\keys\\D:\\Fake\\Temp\\%NOPE%\\%NOT_TEXT%')
  expect(parseRegValue(regOut('X', 'REG_EXPAND_SZ', 'fake-plain'), 'X')).toBe('fake-plain')
  expect(expandVars('%A% and %b%b, %c%', { a: '1', B: '2' })).toBe('1 and 2b, %c%')
  expect(expandVars('no variables, 5% off')).toBe('no variables, 5% off')
  // No value: no text, the error `reg` prints for a missing value, another name (also one that merely ends in the
  // wanted name), another type (a number, a list, bytes), and an empty or blank value.
  expect(parseRegValue('', 'X')).toBe(undefined)
  expect(parseRegValue('ERROR: The system was unable to find the specified registry key or value.\r\n', 'X')).toBe(undefined)
  expect(parseRegValue(regOut('OTHER', 'REG_SZ', 'fake'), 'X')).toBe(undefined)
  expect(parseRegValue(regOut('MY_X', 'REG_SZ', 'fake'), 'X')).toBe(undefined)
  for (const type of ['REG_DWORD', 'REG_MULTI_SZ', 'REG_BINARY', 'REG_NONE']) expect(parseRegValue(regOut('X', type, '0x1'), 'X')).toBe(undefined)
  expect(parseRegValue(regOut('X', 'REG_SZ', ''), 'X')).toBe(undefined)
  expect(parseRegValue('    X    REG_SZ\r\n', 'X')).toBe(undefined)
  expect(parseRegValue(regOut('X', 'REG_EXPAND_SZ', '   '), 'X')).toBe(undefined)
  // The name is matched as plain text, never as a pattern.
  expect(parseRegValue(regOut('A.B', 'REG_SZ', 'fake'), 'A.B')).toBe('fake')
  expect(parseRegValue(regOut('AxB', 'REG_SZ', 'fake'), 'A.B')).toBe(undefined)
})
