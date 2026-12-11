import { atom, read, update } from 'claude-code'
import type { EngineInterface, ProcessRunResult, Register } from 'claude-code'

import type { QuotaGroup, QuotaRow, QuotaSnapshot } from '../types'
import { clockTime, isWarning, parseAgy, parseCodex, planRows, rowText, stripRows, usedPercent } from './quota'

// No path of any one machine: `agy` is found by name on the PATH (agyPrograms adds
// the Windows installer's default folder), and the Codex helper ships inside this
// plugin, so it is run from `$.plugin.root`.
const AGY_ARGS = ['usage', '--json']
// Asks the Codex app-server for the ChatGPT plan's limits; sends no work.
const CODEX_SCRIPT = 'bin/codex-usage.mjs'
const EVERY_MS = 5 * 60 * 1000
// Outer bounds per provider: a call that never settles is given up on, and the
// others publish without it. The process ones sit past their own timeoutMs.
const AGY_MS = 15_000
const GPT_MS = 20_000
const PLAN_MS = 8_000
const GRACE_MS = 3_000

const EMPTY: QuotaSnapshot = { agy: [], agyError: '', plan: [], updatedAt: 0 }
const snapshot = atom({ plugin: 'quota-watch', key: 'snapshot' } as const, EMPTY, { shape: 'snapshot-1' })

// The thin rounded bar the desktop app's own usage screen draws: a pale track,
// a fill in the provider's brand colour (red at 85% used and up), a dot for a small value.
const FILL_AGY = '#4285f4' // Antigravity / Gemini blue
const FILL_CLAUDE = '#d97757' // Claude terracotta
const FILL_GPT = '#ffffff' // ChatGPT white
const LABEL_WHITE = '#ffffff' // provider labels in the band above the prompt
const FILL_WARN = '#e5484d'
const POOL_NAME = ['AGY', 'Claude', 'GPT'] as const
const POOL_FILL = [FILL_AGY, FILL_CLAUDE, FILL_GPT] as const
const BAND_PX = 72
const BAND_H = 3
const RULE_H = 26
const RULE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1" height="${RULE_H}" viewBox="0 0 1 ${RULE_H}"><rect width="1" height="${RULE_H}" fill="#8b93a1" fill-opacity="0.45"/></svg>`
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

type Provider = 'agy' | 'plan' | 'gpt'
const ERROR_KEY = { agy: 'agyError', plan: 'planError', gpt: 'gptError' } as const

/**
 * Commits one provider's reading, begun at `t0`: a success replaces the stored
 * rows unless a reading that began later is already there; a failure only
 * records its reason (the last good rows stay, shown as stale).
 */
async function commit($: EngineInterface, p: Provider, t0: number, rows: QuotaGroup[] | QuotaRow[] | undefined, error: string): Promise<void> {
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

/** Each provider publishes as soon as it answers; none waits on another. */
async function doRefresh($: EngineInterface): Promise<QuotaSnapshot> {
  await Promise.all([refreshAgy($), refreshPlan($), refreshGpt($)])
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
  lines.push(s.updatedAt ? `Son güncelleme ${clockTime(s.updatedAt)}` : 'Henüz güncellenmedi')
  return lines.join('\n')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({ name: 'kota', description: 'Antigravity ve Claude kotalarını hemen yenile ve göster' })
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

    return { text: asText(s) }
  })

  // One quiet row above the prompt, always in view: the three pools work is
  // routed by (Neon, the Claude plan, ChatGPT), each its session then its week.
  // The AG Claude pool and any extra windows are in /kota. A hook here answers its
  // own plugin's row of the band (the engine stacks the rows), so it draws only
  // that row and passes with next(e) when it has none.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const s = await read($, snapshot).catch(() => EMPTY)
    const items = [
      ...stripRows(s.agy.filter(g => /Neon/.test(g.title)).flatMap(g => g.rows)).map(r => ({ r, pool: 0, name: r.short.replace(/^Neon/, 'AGY') })),
      ...stripRows(s.plan).map(r => ({ r, pool: 1, name: `Claude ${r.short.toLowerCase()}` })),
      ...stripRows(s.gpt ?? []).map(r => ({ r, pool: 2, name: r.short })),
    ]
    // A pool whose last read failed keeps its figures, in italics, its bars grey;
    // with none to keep, its name stands alone as a warning.
    const stale = [s.agyError, s.planError, s.gptError].map(x => (x ?? '') !== '')
    // Each pool names itself once; its rows then read "oturum %11", "hafta %59".
    const pools = [0, 1, 2]
      .map(pool => ({ pool, rows: items.filter(x => x.pool === pool) }))
      .filter(g => g.rows.length > 0 || stale[g.pool])
    // A survey holds the band; and with no rows and no error yet there is nothing to say.
    if (e.props.hasSurvey || pools.length === 0) return next(e)
    const els = $.ui.resolve(e)
    const { Box, Text } = els
    const Svg = e.surface !== 'terminal' && 'Svg' in els ? els.Svg : undefined
    const rowWord = (name: string) => name.split(' ').slice(1).join(' ').toLowerCase() || name.toLowerCase()
    const head = (pool: number, hasRows: boolean) => (
      <Text bold color={hasRows ? LABEL_WHITE : 'warning'} wrap="truncate">{`${POOL_NAME[pool] ?? ''}${hasRows ? '' : ' okunamadı'}`}</Text>
    )
    const style = (r: QuotaRow, pool: number) => ({
      ...(isWarning(r) ? { color: 'warning', bold: true } : { dimColor: true }),
      ...(stale[pool] ? { italic: true } : {}),
    })
    const fill = (r: QuotaRow, pool: number) => (stale[pool] && !isWarning(r) ? FILL_STALE : POOL_FILL[pool] ?? FILL_AGY)

    // Where an Svg draws: each figure over its own thin bar, on one line per pool.
    if (Svg) {
      return (
        <Box flexDirection="row" flexWrap="nowrap" gap={3} alignItems="center" width="100%" justifyContent="center">
          {pools.flatMap(({ pool, rows }, i) => [
            // A hairline where one pool ends and the next begins.
            ...(i > 0 ? [<Svg key={`band-rule-${pool}`} source={RULE_SVG} alt="|" width={1} height={RULE_H} />] : []),
            <Box key={`band-pool-${pool}`} flexDirection="row" alignItems="center" gap={2} flexShrink={0}>
              {head(pool, rows.length > 0)}
              {rows.map(({ r, name }) => (
                <Box key={`band-${name}`} flexDirection="column" flexShrink={0}>
                  <Text {...style(r, pool)} wrap="truncate">{`${rowWord(name)} %${usedPercent(r)}`}</Text>
                  <Svg source={barSvg(r, BAND_PX, fill(r, pool), BAND_H)} alt={`${name} %${usedPercent(r)}`} width={BAND_PX} height={BAND_H} />
                </Box>
              ))}
            </Box>,
          ])}
        </Box>
      )
    }

    return (
      <Box flexDirection="row" flexWrap="nowrap" gap={1} width="100%" justifyContent="center">
        {pools.map(({ pool, rows }, i) => (
          <Box key={`band-pool-${pool}`} flexDirection="row" gap={1}>
            {i > 0 && <Text dimColor>|</Text>}
            {head(pool, rows.length > 0)}
            {rows.map(({ r, name }) => <Text key={`band-${name}`} {...style(r, pool)} wrap="truncate">{`${rowWord(name)} %${usedPercent(r)}`}</Text>)}
          </Box>
        ))}
      </Box>
    )
  })
}
