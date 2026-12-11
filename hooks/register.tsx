import { atom, read, update } from 'claude-code'
import type { EngineInterface, ProcessRunResult, Register, Space, TextProps } from 'claude-code'

import type { DeepseekBalance, QuotaGroup, QuotaRow, QuotaSnapshot } from '../types'
import type { BandMode } from './quota'
import {
  apiSlot, balanceLines, bandMode, clockTime, deepseekShown, helperConfigured, helperError, isWarning, parseAgy,
  parseCodex, parseDeepseek, parseGlm, planRows, rowText, stripRows, usedPercent, widthLine,
} from './quota'

// No path of any one machine: `agy` is found by name on the PATH (agyPrograms adds
// the Windows installer's default folder), and the helpers ship inside this
// plugin, so they are run from `$.plugin.root`.
const AGY_ARGS = ['usage', '--json']
// Asks the Codex app-server for the ChatGPT plan's limits; sends no work.
const CODEX_SCRIPT = 'bin/codex-usage.mjs'
// The two key-based pools. Each helper finds its own key (an env variable, on Windows also the
// user variable saved in the registry, for GLM also chelper's config; this module never sees
// one) and prints one JSON line: {"configured":false}
// when it has none, which keeps the pool off the band and out of /kota altogether.
const GLM_SCRIPT = 'bin/glm-usage.mjs'
const DEEPSEEK_SCRIPT = 'bin/deepseek-usage.mjs'
const EVERY_MS = 5 * 60 * 1000
// Outer bounds per provider: a call that never settles is given up on, and the
// others publish without it. The process ones sit past their own timeoutMs.
const AGY_MS = 15_000
const GPT_MS = 20_000
const GLM_MS = 15_000
const DEEPSEEK_MS = 15_000
const PLAN_MS = 8_000
const GRACE_MS = 3_000

const EMPTY: QuotaSnapshot = { agy: [], agyError: '', plan: [], updatedAt: 0 }
const snapshot = atom({ plugin: 'quota-watch', key: 'snapshot' } as const, EMPTY, { shape: 'snapshot-1' })

// The thin rounded bar the desktop app's own usage screen draws: a pale track,
// a fill in the provider's brand colour (red at 85% used and up), a dot for a small value.
const FILL_AGY = '#4285f4' // Antigravity / Gemini blue
const FILL_CLAUDE = '#d97757' // Claude terracotta
const FILL_GPT = '#10a37f' // ChatGPT green
const FILL_GLM = '#ffffff' // Z.ai / GLM white
const FILL_DEEPSEEK = '#4d6bfe' // DeepSeek blue
const LABEL_WHITE = '#ffffff' // provider labels in the band above the prompt
const FILL_WARN = '#e5484d'

type Provider = 'agy' | 'plan' | 'gpt' | 'glm' | 'deepseek'
/** How a pool is paid for: a monthly plan (session and week windows, bars) or an API account (a balance). */
type Billing = 'plan' | 'api'
/**
 * The pools of the band, in drawing order. `billing` sorts them into the two groups
 * of the row: plans at its start, API accounts at its end.
 */
const POOLS: readonly { id: Provider; name: string; fill: string; billing: Billing }[] = [
  { id: 'agy', name: 'AGY', fill: FILL_AGY, billing: 'plan' },
  { id: 'plan', name: 'Claude', fill: FILL_CLAUDE, billing: 'plan' },
  { id: 'gpt', name: 'GPT', fill: FILL_GPT, billing: 'plan' },
  { id: 'glm', name: 'GLM', fill: FILL_GLM, billing: 'plan' },
  { id: 'deepseek', name: 'DeepSeek', fill: FILL_DEEPSEEK, billing: 'api' },
]
const BAND_PX = 72
// Medium's bars are thinner than wide's; narrow's, in the compact layout, are about as wide as the figure over them ("oturum %24" in the
// `caption` size). Every layout's bar is the same thin BAND_H high.
const BAND_PX_MEDIUM = 56
const BAND_PX_NARROW = 56
const BAND_H = 3
// The hairline between pools is a little taller than a pool's text over its bar, so it follows the text size: 26 in wide, 22 in medium.
// In narrow, the compact layout, it spans a pool's two windows, each a line of text over its bar, and stops a hair short of them: the two
// lines of text (30) and the two bars (2 * BAND_H) come to 36, the hairline is 32. The row is as tall as its tallest part and centres
// its blocks in it, but the block that lends its line to a balance is held to the top of it (see `block`): a hairline taller than the
// blocks, should their text be a line shorter than assumed, would set the row's height and put the others off that block's rows.
const RULE_H = 26
const RULE_H_MEDIUM = 22
const RULE_H_NARROW = 32
/** A step of the `Text` size scale: each surface maps it to its own type sizes, and the terminal, with one size, ignores it. */
type TextSize = NonNullable<TextProps['size']>
/**
 * What one layout of the band draws (`bandMode` picks one, from the room the band has). Every layout tells everything: both windows of
 * every plan pool, each under its whole word ("oturum %24", "hafta %90"), and on the desktop each over its own thin bar. Wide is one row,
 * a pool's two windows side by side; medium is that same row (the band as version 0.2.5 drew it) in smaller text, with thinner bars and the
 * smallest gaps. Narrow, the compact layout, stacks them: a pool is a block, its name at the left and its windows to the right of it,
 * session over week, and the blocks, a hairline between each two, stand in one row two windows tall, set out from the middle of the band
 * a fixed room apart (never stretched to its edges) and held in from both of them.
 */
type Layout = {
  /** Width in px of a window's bar, directly under its figure, where bars are drawn at all (the desktop); 0 draws none and leaves the figures alone (the terminal). Medium's is thinner than wide's; narrow's is about as wide as the figure's text. */
  bar: number
  /** Height in px of the hairline between pools where an Svg draws it (the desktop; the terminal's is a "|", with none). The compact layout's spans a pool's two windows, each a line of text over its bar, and stops a hair short of them. */
  ruleH: number
  /** The step of the `Text` size scale the band's words are set in, so a narrower band gets smaller words, not fewer. Absent leaves the app's own size (`body`). */
  size?: TextSize
  /**
   * The room between the parts of the band, each a `Box` spacing: cells (the same on every surface) or a step name that each surface
   * sizes its own way, `xs` the smallest. `name` is between a pool's name and its figures. `group` is on each side of the hairline
   * between two pools (between the pools themselves where there is none); the compact layout, whose blocks and hairlines stand from the
   * middle of the band outward, keeps it as the whole, fixed room between any two neighbours, so it is set comfortably wide. `window` is
   * between a pool's two windows where they stand side by side and `band` between the plan group and the API group: wide and medium only,
   * the compact layout has neither.
   */
  gap: { name: Space; window?: Space; group: Space; band?: Space }
  /** A hairline where one pool ends and the next begins. */
  rules: boolean
  /** The compact layout (narrow): a pool's windows stacked, session over week, the API balance in the bottom right (see `apiSlot`), everything set out from the middle of the band. Wide and medium set everything in one row. */
  stacked: boolean
  /** How the row sets what it holds across the band (`justifyContent`): the one row's two groups at its two ends, the spacer between them taking the room (`space-between`: wide, medium); the compact layout starts from the middle and works outward (`center`), so a wider band only leaves more room at its sides. */
  justify: 'space-between' | 'center'
  /** The room kept at each side of the band, a `Box` spacing (the row's `paddingX`): nothing touches its edges. Absent keeps none, as wide and medium, which are edge to edge. */
  padX?: Space
}
// Where an Svg draws (the desktop) medium keeps to the smallest steps of the spacing scale, so that four plan pools and a balance still fit
// one row: `xs` after a pool's name, around each hairline and between the two groups, one step up (`sm`) between a pool's two windows so
// that its session and its week stay apart. The terminal draws either step as one cell.
const TIGHT: Layout['gap'] = { name: 'xs', window: 'sm', group: 'xs', band: 'xs' }
// The wide layouts are the band as it has always been; each step down gives smaller text, never less to read. Medium is the same single row
// in the `footnote` size, as version 0.2.5 drew it: thinner bars under the figures (56px) and the smallest gaps (TIGHT). Narrow is the
// compact layout, in `caption`, the smallest, with a bar under each figure as wide has (narrower, to match the text over it). Its blocks
// start from the middle of the band and stand a fixed room apart: `sm` between a pool's name and its windows, `md` either side of a
// hairline, which the band has little room to give more of; `md` is kept from each edge of the band. The terminal keeps to cells: one
// between every part of wide and medium; two between pools in narrow, which has no hairline and spends every cell on the pools (a full
// set of five takes some 80 columns), so keeps none from the edges.
// `bars` is where an Svg draws (the desktop; its hairlines are drawings too), `text` the terminal's: one text size, no bars.
const LAYOUTS: Record<'bars' | 'text', Record<BandMode, Layout>> = {
  bars: {
    wide: { bar: BAND_PX, ruleH: RULE_H, gap: { name: 2, window: 2, group: 3, band: 3 }, rules: true, stacked: false, justify: 'space-between' },
    medium: { bar: BAND_PX_MEDIUM, ruleH: RULE_H_MEDIUM, size: 'footnote', gap: TIGHT, rules: true, stacked: false, justify: 'space-between' },
    narrow: {
      bar: BAND_PX_NARROW, ruleH: RULE_H_NARROW, size: 'caption', gap: { name: 'sm', group: 'md' }, rules: true, stacked: true,
      justify: 'center', padX: 'md',
    },
  },
  text: {
    wide: { bar: 0, ruleH: 0, gap: { name: 1, window: 1, group: 1, band: 1 }, rules: true, stacked: false, justify: 'space-between' },
    medium: { bar: 0, ruleH: 0, gap: { name: 1, window: 1, group: 1, band: 1 }, rules: true, stacked: false, justify: 'space-between' },
    narrow: { bar: 0, ruleH: 0, gap: { name: 1, group: 2 }, rules: false, stacked: true, justify: 'center' },
  },
}
// Between the lines of a band that wraps: a step name, so the terminal keeps its lines together and the desktop spaces them its own way.
const ROW_GAP = 'sm'
const ruleSvg = (h: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1" height="${h}" viewBox="0 0 1 ${h}"><rect width="1" height="${h}" fill="#8b93a1" fill-opacity="0.45"/></svg>`
const FILL_STALE = '#8b93a1' // a reading whose last refresh failed
function barSvg(r: QuotaRow, width: number, color: string, h: number): string {
  const pct = Math.min(100, Math.max(0, usedPercent(r)))
  const fill = pct > 0 ? Math.max(h, Math.round((pct / 100) * width)) : 0
  const rx = h / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}">`
    + `<rect width="${width}" height="${h}" rx="${rx}" fill="#8b93a1" fill-opacity="0.22"/>`
    + (fill > 0 ? `<rect width="${fill}" height="${h}" rx="${rx}" fill="${isWarning(r) ? FILL_WARN : color}"/>` : '')
    + '</svg>'
}

let timer: { cancel: () => void } | undefined
let inflight: Promise<QuotaSnapshot> | undefined

/** Where `agy` may be: by name on the PATH first, then (Windows) in the installer's default folder, from %LOCALAPPDATA%. */
async function agyPrograms($: EngineInterface): Promise<string[]> {
  let local: string | undefined
  try { local = await $.env.get('LOCALAPPDATA') } catch { /* no environment to read: the PATH alone */ }
  return local ? ['agy', `${local}\\agy\\bin\\agy.exe`] : ['agy']
}

/** `agy usage --json` from the first place that can start it; rejects when none can. */
async function runAgy($: EngineInterface): Promise<ProcessRunResult> {
  let failure: unknown = new Error('agy yok')
  for (const exe of await agyPrograms($)) {
    try {
      return await $.process.run([exe, ...AGY_ARGS], { timeoutMs: 15_000 })
    } catch (e) {
      failure = e
    }
  }
  throw failure
}

async function readAgy($: EngineInterface): Promise<Pick<QuotaSnapshot, 'agy' | 'agyError'> | { agyError: string }> {
  try {
    const r = await runAgy($)
    if (r.exitCode !== 0) return { agyError: `çıkış kodu ${r.exitCode}` }
    try {
      return { agy: parseAgy(r.stdout), agyError: '' }
    } catch {
      return { agyError: 'çıktı çözümlenemedi' }
    }
  } catch {
    return { agyError: 'agy çalıştırılamadı ya da zaman aşımı' }
  }
}

async function readGpt($: EngineInterface): Promise<{ gpt?: QuotaRow[]; gptError: string }> {
  try {
    const r = await $.process.run(['node', `${$.plugin.root}/${CODEX_SCRIPT}`], { timeoutMs: 20_000 })
    if (r.exitCode !== 0) return { gptError: `çıkış kodu ${r.exitCode}` }
    try {
      return { gpt: parseCodex(r.stdout), gptError: '' }
    } catch {
      return { gptError: 'çıktı çözümlenemedi' }
    }
  } catch {
    return { gptError: 'codex çalıştırılamadı ya da zaman aşımı' }
  }
}

/** What a key-based helper found: no key set, figures, or a failed read (and whether the helper said a key is set). */
type PoolRead<T> = { state: 'off' } | { state: 'ok'; data: T } | { state: 'fail'; error: string; configured: boolean }
// A helper that never answers: nothing is known of its key, so the pool stays as it was.
const GAVE_UP = { state: 'fail', error: 'zaman aşımı', configured: false } as const

/** Runs one key-based helper and says what it found; never rejects. */
async function readHelper<T>($: EngineInterface, script: string, timeoutMs: number, parse: (stdout: string) => T): Promise<PoolRead<T>> {
  let r: ProcessRunResult
  try {
    r = await $.process.run(['node', `${$.plugin.root}/${script}`], { timeoutMs })
  } catch {
    return { state: 'fail', error: 'node çalıştırılamadı ya da zaman aşımı', configured: false }
  }
  const says = helperConfigured(r.stdout)
  if (says === false && r.exitCode === 0) return { state: 'off' }
  if (r.exitCode !== 0) return { state: 'fail', error: helperError(r.stdout) ?? `çıkış kodu ${r.exitCode}`, configured: says === true }
  try {
    return { state: 'ok', data: parse(r.stdout) }
  } catch {
    return { state: 'fail', error: 'çıktı çözümlenemedi', configured: says === true }
  }
}

async function readPlan($: EngineInterface): Promise<QuotaRow[] | undefined> {
  try {
    return planRows((await $.session.usage()).rateLimits ?? [])
  } catch {
    return undefined
  }
}

async function clockNow($: EngineInterface): Promise<number> {
  try { return await $.clock.now() } catch { return Date.now() }
}

/** `p`, or `fallback` once `ms` pass first; never rejects. */
function bounded<T>($: EngineInterface, p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let stop: AbortController | undefined
  try { stop = new AbortController() } catch { stop = undefined }
  let wait: Promise<T>
  try {
    // A refused or aborted wait never settles the race: only `p` can then.
    wait = $.clock.sleep(ms, stop ? { signal: stop.signal } : undefined).then(() => fallback, () => new Promise<T>(() => undefined))
  } catch {
    wait = new Promise<T>(() => undefined)
  }
  return Promise.race([p.catch(() => fallback), wait]).finally(() => { try { stop?.abort() } catch { /* ignore */ } })
}

/** The pools that always take part, and the two that need a key (GLM, DeepSeek) and are kept off until a helper reports one. */
type Core = 'agy' | 'plan' | 'gpt'
type Keyed = 'glm' | 'deepseek'
const ERROR_KEY = { agy: 'agyError', plan: 'planError', gpt: 'gptError', glm: 'glmError', deepseek: 'deepseekError' } as const

/** Whether a pool takes part in the band and /kota at all: a key-based one only once its helper has said a key is set. */
const isOn = (s: QuotaSnapshot, id: Provider): boolean => (id === 'glm' || id === 'deepseek' ? s.configured?.[id] === true : true)

/**
 * Commits one provider's reading, begun at `t0`: a success replaces the stored
 * rows unless a reading that began later is already there; a failure only
 * records its reason (the last good rows stay, shown as stale).
 */
async function commit($: EngineInterface, p: Core, t0: number, rows: QuotaGroup[] | QuotaRow[] | undefined, error: string): Promise<void> {
  try {
    await update($, snapshot, prev => {
      const okAt = prev.okAt ?? {}
      if (t0 < (okAt[p] ?? 0)) return prev
      if (rows === undefined) return { ...prev, [ERROR_KEY[p]]: error }
      const data = p === 'agy' ? { agy: rows as QuotaGroup[] } : p === 'plan' ? { plan: rows as QuotaRow[] } : { gpt: rows as QuotaRow[] }
      return { ...prev, ...data, [ERROR_KEY[p]]: '', okAt: { ...okAt, [p]: t0 } }
    })
  } catch { /* the strip keeps what it had */ }
}

/**
 * Commits a key-based pool's reading, begun at `t0`, as `commit` does, and keeps
 * whether the pool exists at all: a helper that says no key is set takes the pool
 * out (its figures and error go); one that says a key is set, or gives figures,
 * brings it in. A failed read the helper said nothing of leaves the pool as it was.
 */
async function commitPool<T extends QuotaRow[] | DeepseekBalance>($: EngineInterface, p: Keyed, t0: number, r: PoolRead<T>): Promise<void> {
  try {
    await update($, snapshot, prev => {
      const okAt = prev.okAt ?? {}
      if (t0 < (okAt[p] ?? 0)) return prev
      const configured = (on: boolean) => ({ ...prev.configured, [p]: on })
      if (r.state === 'fail') {
        return { ...prev, ...(r.configured ? { configured: configured(true) } : {}), [ERROR_KEY[p]]: r.error }
      }
      if (r.state === 'off') {
        const next: QuotaSnapshot = { ...prev, configured: configured(false), [ERROR_KEY[p]]: '', okAt: { ...okAt, [p]: t0 } }
        delete next[p]
        return next
      }
      return { ...prev, [p]: r.data, configured: configured(true), [ERROR_KEY[p]]: '', okAt: { ...okAt, [p]: t0 } }
    })
  } catch { /* the strip keeps what it had */ }
}

async function refreshAgy($: EngineInterface): Promise<void> {
  const t0 = await clockNow($)
  const r = await bounded($, readAgy($), AGY_MS + GRACE_MS, { agyError: 'zaman aşımı' } as Awaited<ReturnType<typeof readAgy>>)
  await commit($, 'agy', t0, 'agy' in r ? r.agy : undefined, r.agyError)
}

async function refreshPlan($: EngineInterface): Promise<void> {
  const t0 = await clockNow($)
  const rows = await bounded($, readPlan($), PLAN_MS, undefined)
  await commit($, 'plan', t0, rows, 'okunamadı ya da zaman aşımı')
}

async function refreshGpt($: EngineInterface): Promise<void> {
  const t0 = await clockNow($)
  const r = await bounded($, readGpt($), GPT_MS + GRACE_MS, { gptError: 'zaman aşımı' } as Awaited<ReturnType<typeof readGpt>>)
  await commit($, 'gpt', t0, r.gpt, r.gptError)
}

async function refreshGlm($: EngineInterface): Promise<void> {
  const t0 = await clockNow($)
  const r = await bounded<PoolRead<QuotaRow[]>>($, readHelper($, GLM_SCRIPT, GLM_MS, parseGlm), GLM_MS + GRACE_MS, GAVE_UP)
  await commitPool($, 'glm', t0, r)
}

async function refreshDeepseek($: EngineInterface): Promise<void> {
  const t0 = await clockNow($)
  const r = await bounded<PoolRead<DeepseekBalance>>($, readHelper($, DEEPSEEK_SCRIPT, DEEPSEEK_MS, parseDeepseek), DEEPSEEK_MS + GRACE_MS, GAVE_UP)
  await commitPool($, 'deepseek', t0, r)
}

/** Each provider publishes as soon as it answers; none waits on another. */
async function doRefresh($: EngineInterface): Promise<QuotaSnapshot> {
  await Promise.all([refreshAgy($), refreshPlan($), refreshGpt($), refreshGlm($), refreshDeepseek($)])
  const now = await clockNow($)
  return update($, snapshot, prev => ({ ...prev, updatedAt: now }))
}

/** One refresh at a time; never rejects. */
function refresh($: EngineInterface): Promise<QuotaSnapshot | undefined> {
  inflight ??= doRefresh($).finally(() => { inflight = undefined })
  return inflight.catch(() => undefined)
}

function asText(s: QuotaSnapshot): string {
  const lines: string[] = []
  const last = (p: Provider) => (s.okAt?.[p] ? `; son başarılı okuma ${clockTime(s.okAt[p] ?? 0)}` : '')
  if (s.agyError) lines.push(`Antigravity kotası okunamadı (${s.agyError}${last('agy')})`)
  for (const g of s.agy) lines.push(g.title, ...g.rows.map(r => `  ${rowText(r)}${isWarning(r) ? ' !' : ''}`))
  if (s.planError) lines.push(`Claude planı okunamadı (${s.planError}${last('plan')})`)
  if (s.plan.length > 0) lines.push('Claude planı', ...s.plan.map(r => `  ${rowText(r)}${isWarning(r) ? ' !' : ''}`))
  if (s.gptError) lines.push(`ChatGPT kotası okunamadı (${s.gptError}${last('gpt')})`)
  if ((s.gpt ?? []).length > 0) lines.push('ChatGPT (Codex)', ...(s.gpt ?? []).map(r => `  ${rowText(r)}${isWarning(r) ? ' !' : ''}`))
  // A pool whose helper found no key is not listed at all, not even as unreadable.
  if (isOn(s, 'glm')) {
    if (s.glmError) lines.push(`GLM kotası okunamadı (${s.glmError}${last('glm')})`)
    if ((s.glm ?? []).length > 0) lines.push('GLM (Z.ai)', ...(s.glm ?? []).map(r => `  ${rowText(r)}${isWarning(r) ? ' !' : ''}`))
  }
  if (isOn(s, 'deepseek')) {
    if (s.deepseekError) lines.push(`DeepSeek bakiyesi okunamadı (${s.deepseekError}${last('deepseek')})`)
    if (s.deepseek) lines.push('DeepSeek (API bakiyesi)', ...balanceLines(s.deepseek).map(l => `  ${l}`))
  }
  lines.push(s.updatedAt ? `Son güncelleme ${clockTime(s.updatedAt)}` : 'Henüz güncellenmedi')
  return lines.join('\n')
}

/** One pool as the band draws it. */
type PoolView = {
  def: (typeof POOLS)[number]
  /** A plan pool's session then week rows, each with the name it is drawn under; none for an API pool. */
  rows: { r: QuotaRow; name: string }[]
  /** An API pool's one figure, drawn in place of rows. */
  shown?: { text: string; warn: boolean }
  /** Its last read failed: the figures it kept are drawn in italics, and where bars are drawn (the desktop) their bars grey. */
  stale: boolean
}

function poolView(def: PoolView['def'], s: QuotaSnapshot): PoolView {
  const named = (rows: readonly QuotaRow[], name: (r: QuotaRow) => string) => stripRows(rows).map(r => ({ r, name: name(r) }))
  switch (def.id) {
    case 'agy':
      return { def, rows: named(s.agy.filter(g => /Neon/.test(g.title)).flatMap(g => g.rows), r => r.short.replace(/^Neon/, 'AGY')), stale: !!s.agyError }
    case 'plan':
      return { def, rows: named(s.plan, r => `Claude ${r.short.toLowerCase()}`), stale: !!s.planError }
    case 'gpt':
      return { def, rows: named(s.gpt ?? [], r => r.short), stale: !!s.gptError }
    case 'glm':
      return { def, rows: named(s.glm ?? [], r => r.short), stale: !!s.glmError }
    case 'deepseek':
      return { def, rows: [], shown: s.deepseek ? deepseekShown(s.deepseek) : undefined, stale: !!s.deepseekError }
  }
}

export const register: Register = on => {
  // The width (`bodyColumns`) the band above the prompt was last given. A drawing may not write `$.state`, so a
  // variable of this load holds it; it is only read back by /kota, never drawn from.
  let bandColumns: unknown

  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({ name: 'kota', description: 'Tüm kotaları (AGY, Claude, GPT, GLM, DeepSeek) hemen yenile ve göster' })
    } catch { /* the row above the prompt still works without the command */ }
    timer?.cancel()
    try {
      timer = $.clock.every(EVERY_MS, () => { void refresh($) })
    } catch { timer = undefined }
    void refresh($)

    return next(e)
  })

  // The engine raises this when a plan window moves a whole point: free, no process.
  on('session.measure', async ($, e, next) => {
    try {
      const rows = planRows(e.rateLimits ?? [])
      await commit($, 'plan', await clockNow($), rows, '')
    } catch { /* observe only */ }

    return next(e)
  })

  on('command.run', { command: 'kota' }, async $ => {
    const s = (await refresh($)) ?? (await read($, snapshot).catch(() => EMPTY))

    // Last, the width the band was drawn at: what to report back when the layout it picks is not the one wanted.
    return { text: `${asText(s)}\n${widthLine(bandColumns)}` }
  })

  // One quiet band above the prompt, always in view, in two
  // groups: the monthly plans at its start (Neon, the Claude plan, ChatGPT, GLM, each its session then its week) and
  // the pay-as-you-go API accounts at its end (the DeepSeek balance). A spacer between
  // them takes the room, so a group with nothing beside it keeps its own side. GLM and
  // DeepSeek are drawn only once their helper has said a key is set. The AG Claude pool
  // and any extra windows are in /kota. A hook here answers its own plugin's row of the
  // band (the engine stacks the rows), so it draws only that row and passes with next(e)
  // when it has none.
  //
  // What is told never shrinks to fit: every layout gives both windows of every plan pool under
  // their whole words ("oturum %24", "hafta %90"). The room the engine gives the band
  // (`bodyColumns`, see bandMode) only sets how it is drawn. Wide is one row at the app's own text
  // size, each pool's two windows side by side, each over its thin bar on the desktop. Medium is
  // that same row, as version 0.2.5 drew it: in the smaller `footnote` text, with thinner bars (56px)
  // and the smallest gaps (see TIGHT), the plans at its start and the API group at its end. Narrow
  // (`caption`) is the compact layout: a pool is one block, its name
  // at the left and its windows stacked to the right of it, session over week, each of them over its
  // own thin bar on the desktop, as in wide (56px wide, about as wide as the figure's text);
  // the blocks are set out from the middle of the band, not stretched to its edges: one row two
  // windows tall, centred, the same fixed room between every two, a hairline midway that spans both
  // windows, and a side padding so that nothing touches the band's edges. The API balance takes the
  // bottom right: the free second line of the last plan pool when that one reports a single window
  // (GLM Lite has only a session), starting at the left edge of that pool's name, else a block of its
  // own at the end of the row, its accounts stacked and right-aligned; a balance is no window, so it
  // has no bar. The terminal has one text size and no bars at any width. Whatever the layout, nothing
  // is ever cut off: a row that still does not fit wraps (the safety net, never the plan) and a pool
  // moves to the next line whole; the API group of wide and medium also keeps to the right on a line of its own.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // Noted before anything can pass: a band that draws nothing was still given a width.
    bandColumns = e.props.bodyColumns
    const s = await read($, snapshot).catch(() => EMPTY)
    // A pool with no figures and no failed read has no part in the band. Each names itself
    // once; its rows then read "oturum %11", "hafta %59" at every width. A pool whose
    // last read failed keeps its figures, in italics (their bars grey, where bars are drawn); with none to keep, its name
    // stands alone as a warning.
    const pools = POOLS.filter(def => isOn(s, def.id)).map(def => poolView(def, s)).filter(v => v.rows.length > 0 || v.shown || v.stale)
    // A survey holds the band; and with no rows and no error yet there is nothing to say.
    if (e.props.hasSurvey || pools.length === 0) return next(e)
    const els = $.ui.resolve(e)
    const { Box, Text } = els
    const Svg = e.surface !== 'terminal' && 'Svg' in els ? els.Svg : undefined
    const layout = LAYOUTS[Svg ? 'bars' : 'text'][bandMode(e.props.bodyColumns)]
    // Every word of the band is set in the layout's text size; where it names none, the app's own.
    const sized = layout.size ? { size: layout.size } : {}
    const rowWord = (name: string) => name.split(' ').slice(1).join(' ').toLowerCase() || name.toLowerCase()
    // A window as the band names it, in every layout: "oturum %24" under its whole word.
    const windowText = (name: string, r: QuotaRow) => `${rowWord(name)} %${usedPercent(r)}`
    const head = (v: PoolView) => {
      const hasFigures = v.rows.length > 0 || v.shown !== undefined
      return <Text bold color={hasFigures ? LABEL_WHITE : 'warning'} {...sized} wrap="truncate">{`${v.def.name}${hasFigures ? '' : ' okunamadı'}`}</Text>
    }
    const style = (warn: boolean, v: PoolView) => ({
      ...(warn ? { color: 'warning', bold: true } : { dimColor: true }),
      ...(v.stale ? { italic: true } : {}),
    })
    const fill = (r: QuotaRow, v: PoolView) => (v.stale && !isWarning(r) ? FILL_STALE : v.def.fill)
    // An API pool's one figure: it has no window and so no bar; where colour is drawn the
    // amount takes the pool's brand colour instead (grey once stale, warning when low).
    const figure = (v: PoolView) => {
      if (!v.shown) return null
      const { text, warn } = v.shown
      const look = Svg && !warn ? { color: v.stale ? FILL_STALE : v.def.fill, ...(v.stale ? { italic: true } : {}) } : style(warn, v)
      return <Text {...look} {...sized} wrap="truncate">{text}</Text>
    }
    // A hairline where the previous pool ends. Wide and medium: it is the first part of the pool that follows, so a
    // wrap can leave it at the start of a line but never alone at the end of one, and it has no margin of
    // its own: the room before it is its group's gap and the room after it its pool's, both `group`. The compact
    // layout (narrow) sets it between two blocks, a child of the row, so that it stands midway between them; it spans their
    // two windows: an Svg of that height (`ruleH`), on the terminal two "|".
    const rule = (v: PoolView) => Svg ? (
      <Box key={`band-rule-${v.def.id}`}>
        <Svg source={ruleSvg(layout.ruleH)} alt="|" width={1} height={layout.ruleH} />
      </Box>
    ) : layout.stacked ? (
      <Box key={`band-rule-${v.def.id}`} flexDirection="column">
        <Text dimColor>|</Text>
        <Text dimColor>|</Text>
      </Box>
    ) : <Text key={`band-rule-${v.def.id}`} dimColor>|</Text>
    // One window of a plan pool, under its whole word, the same in every layout: where an Svg draws a bar, the figure over its own thin
    // bar, directly under it with no room between (the layout sets how wide); else the figure as text. Wide and medium set a pool's windows
    // side by side and the compact layout (narrow) stacks them, so what the window is does not depend on where it stands. In a stack the
    // figure and its bar are held to the left, whatever the room a neighbouring window leaves; windows side by side keep their boxes as they were.
    const windowNode = (v: PoolView, { r, name }: PoolView['rows'][number]) => (
      Svg && layout.bar > 0 ? (
        <Box key={`band-${name}`} flexDirection="column" flexShrink={0} {...(layout.stacked ? { alignItems: 'flex-start' as const } : {})}>
          <Text {...style(isWarning(r), v)} {...sized} wrap="truncate">{windowText(name, r)}</Text>
          <Svg source={barSvg(r, layout.bar, fill(r, v), BAND_H)} alt={`${name} %${usedPercent(r)}`} width={layout.bar} height={BAND_H} />
        </Box>
      ) : (
        <Text key={`band-${name}`} {...style(isWarning(r), v)} {...sized} wrap="truncate">{windowText(name, r)}</Text>
      )
    )
    // A plan pool's windows, its session then its week.
    const windows = (v: PoolView) => v.rows.map(row => windowNode(v, row))
    // Wide and medium: one pool, its name, then its windows (a plan) or its balance (an API account), on one line. The box
    // never shrinks, so a pool is neither squeezed nor split: it moves to the next line whole. It is its
    // hairline (where it has one) and its parts, `group` apart; the parts are the name and then the figures
    // `name` apart, and a plan's two windows, in a box of their own, `window` apart.
    const poolNode = (v: PoolView, i: number) => (
      <Box key={`band-pool-${v.def.id}`} flexDirection="row" alignItems="center" columnGap={layout.gap.group} flexShrink={0}>
        {layout.rules && i > 0 ? rule(v) : null}
        <Box key={`band-parts-${v.def.id}`} flexDirection="row" alignItems="center" columnGap={layout.gap.name} flexShrink={0}>
          {head(v)}
          {figure(v)}
          {v.rows.length > 0 ? (
            <Box key={`band-windows-${v.def.id}`} flexDirection="row" alignItems="center" columnGap={layout.gap.window} flexShrink={0}>
              {windows(v)}
            </Box>
          ) : null}
        </Box>
      </Box>
    )
    // One group of the row: its pools side by side, a hairline where one ends and the next begins,
    // and onto further lines when they do not fit. The API group, last in the band, also grows to
    // fill its line and sets its pools at the right end of it: beside the plans that is the spacer's
    // room, and wrapped onto a line of its own it stays right all the same.
    const group = (key: string, mine: PoolView[], api = false) => {
      if (mine.length === 0) return null
      return (
        <Box
          key={key} flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={layout.gap.group} rowGap={ROW_GAP} flexShrink={1}
          {...(api ? { flexGrow: 1, justifyContent: 'flex-end' as const } : {})}
        >
          {mine.map(poolNode)}
        </Box>
      )
    }
    // The compact layout (`stacked`: narrow), the plan pools and the API accounts in one row two windows tall (on the desktop each a line of
    // text over its bar). The row is the band's whole width, held in from its two edges (`padX`), and sets its blocks from the middle of
    // it outward (`center`): the same fixed room (`group`) between every two neighbours, a hairline in the middle of each room, so
    // the blocks stand together however wide the band is and are never stretched to its edges. The hairlines are the row's own children,
    // between the blocks, and not parts of them. A row that does not fit even so wraps, each line centred, which is the safety net,
    // never the plan.
    // A plan pool is a block: its name at the left and, to the right of it, its windows stacked, session over week, each over its bar
    // where an Svg draws one. The name is level with the middle of the stack on the desktop, which can set a line between two rows,
    // and with its first line on the terminal, which cannot. A block never shrinks: it moves to the next line whole. The first API
    // account takes the free second line of the last plan pool when that reports a single window (`apiSlot`). That block is a column
    // of two rows, the pool's name and its one window (with its bar) in the first, the account in the second, which so starts at the
    // left edge of the name, under it, in line with the other pools' second window; a balance is no window, so it has no bar. The
    // other accounts, or all of them, are stacked in a block of their own at the end of the row, each a line of its name and amount,
    // right-aligned.
    const nameAt = Svg ? 'center' : 'flex-start'
    const account = (v: PoolView, key: string) => (
      <Box key={key} flexDirection="row" alignItems="center" columnGap={layout.gap.name} flexShrink={0}>
        {head(v)}
        {figure(v)}
      </Box>
    )
    // A plan pool's name and, to the right of it, its windows stacked, each over its bar where an Svg draws one: the figures are
    // left-aligned in the stack, one over the other, and `name` away from the pool's name.
    const stackedParts = (v: PoolView) => (
      <Box key={`band-parts-${v.def.id}`} flexDirection="row" alignItems={nameAt} columnGap={layout.gap.name} flexShrink={0}>
        {head(v)}
        {v.rows.length > 0 ? (
          <Box key={`band-windows-${v.def.id}`} flexDirection="column" alignItems="flex-start" flexShrink={0}>
            {windows(v)}
          </Box>
        ) : null}
      </Box>
    )
    const compact = (plans: PoolView[], apis: PoolView[]) => {
      const last = plans[plans.length - 1]
      const { slot, rest } = apiSlot(last?.rows.length, apis)
      // One plan pool: a column of rows, the name with its windows and then, for the last pool with a free line, the account under the name.
      // Where windows have bars (the desktop) that block is a bar shorter than the others, the account having none, and the row would
      // centre it, an account lower than the neighbours' second window by half a bar; held to the top of the row it is level with them.
      const block = (v: PoolView) => {
        const lent = v === last ? slot : undefined
        return (
          <Box
            key={`band-pool-${v.def.id}`} flexDirection="column" alignItems="flex-start" flexShrink={0}
            {...(lent && Svg && layout.bar > 0 ? { alignSelf: 'flex-start' as const } : {})}
          >
            {stackedParts(v)}
            {lent ? account(lent, `band-slot-${lent.def.id}`) : null}
          </Box>
        )
      }
      return (
        <Box
          flexDirection="row" flexWrap="wrap" alignItems={nameAt} columnGap={layout.gap.group} rowGap={ROW_GAP} width="100%"
          justifyContent={layout.justify} {...(layout.padX === undefined ? {} : { paddingX: layout.padX })}
        >
          {/* With no plan pool the spacer, taking the room, keeps the accounts' block at the end of the row. */}
          {plans.length === 0 ? <Box key="band-spacer" flexGrow={1} /> : null}
          {plans.flatMap((v, i) => [layout.rules && i > 0 ? rule(v) : null, block(v)])}
          {rest.length > 0 ? (
            <Box key="band-api" flexDirection="column" alignItems="flex-end" flexShrink={0}>
              {rest.map(v => account(v, `band-pool-${v.def.id}`))}
            </Box>
          ) : null}
        </Box>
      )
    }
    const plans = pools.filter(v => v.def.billing === 'plan')
    const apis = pools.filter(v => v.def.billing === 'api')
    if (layout.stacked) return compact(plans, apis)
    // Wide and medium: one row across the band's width: its groups side by side and the spacer between
    // them taking the room. It wraps only where its groups do not fit, which is the safety net: when even
    // the plans and the API group do not fit on one line, the spacer stays with the plans and the API
    // group goes to the last line, at the right.
    return (
      <Box
        flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={layout.gap.band} rowGap={ROW_GAP} width="100%"
        justifyContent={layout.justify} {...(layout.padX === undefined ? {} : { paddingX: layout.padX })}
      >
        {group('band-plan', plans)}
        <Box key="band-spacer" flexGrow={1} />
        {group('band-api', apis, true)}
      </Box>
    )
  })
}
