import type { QuotaGroup, QuotaRow } from '../types'

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi']
/** Warning at or above this used fraction. */
export const WARN_AT = 0.85

const pad2 = (n: number) => String(n).padStart(2, '0')
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
/** A finite number, else undefined: the row is then unavailable and left out. */
const finite = (n: unknown): number | undefined => (typeof n === 'number' && Number.isFinite(n) ? n : undefined)
/** ISO text for an epoch-seconds reset, or "" (unknown) when it is not a real date. */
function isoFromSeconds(s: unknown): string {
  const n = finite(s)
  if (n === undefined) return ''
  const d = new Date(n * 1000)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

export function clockTime(ms: number): string {
  const d = new Date(ms)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** "Pazartesi 07:00" for weekly windows, "14:00" for 5-hour ones; "" when unknown. Local time of the hooks environment. */
export function resetText(r: QuotaRow): string {
  if (!r.resetAt) return ''
  const d = new Date(r.resetAt)
  if (Number.isNaN(d.getTime())) return ''
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
  return r.span === 'session' ? hm : `${DAYS[d.getDay()]} ${hm}`
}

export const usedPercent = (r: QuotaRow) => Math.round(r.used * 100)
export const isWarning = (r: QuotaRow) => r.used >= WARN_AT

/** One line for /kota: "Neon · hafta: kullanılan %59 · Sıfırlanma: Salı 12:13". */
export function rowText(r: QuotaRow): string {
  const when = resetText(r)
  return `${r.label}: kullanılan %${usedPercent(r)}${when ? ` · Sıfırlanma: ${when}` : ''}`
}

/** How many of `width` cells the filled (used) part of a row's bar takes. */
export const fillCells = (r: QuotaRow, width: number) =>
  Math.min(width, Math.max(0, Math.round((usedPercent(r) / 100) * width)))

function groupNames(name: string): { title: string; base: string; short: string } {
  if (/gemini/i.test(name)) return { title: 'Antigravity · Gemini (Neon)', base: 'Neon', short: 'Neon' }
  if (/claude/i.test(name)) return { title: 'Antigravity · Claude', base: 'AG Claude', short: 'AGC' }
  return { title: `Antigravity · ${name}`, base: name, short: name.slice(0, 5) }
}

type AgyBucket = { id?: unknown; window?: unknown; remaining_fraction?: unknown; reset_time?: unknown }
type AgyGroup = { name?: unknown; buckets?: unknown }

/** Parses `agy usage --json` stdout; throws on anything it cannot read. */
export function parseAgy(stdout: string): QuotaGroup[] {
  const start = stdout.indexOf('{')
  const end = stdout.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('JSON yok')
  const doc = JSON.parse(stdout.slice(start, end + 1)) as { command?: { data?: { groups?: unknown } } }
  const groups = doc?.command?.data?.groups
  if (!Array.isArray(groups)) throw new Error('command.data.groups yok')
  const out: QuotaGroup[] = []
  for (const g of groups as AgyGroup[]) {
    if (typeof g?.name !== 'string' || !Array.isArray(g.buckets)) continue
    const { title, base, short } = groupNames(g.name)
    const rows: QuotaRow[] = []
    for (const b of g.buckets as AgyBucket[]) {
      const remaining = finite(b?.remaining_fraction)
      if (remaining === undefined) continue
      const span = b.window === '5h' ? 'session' : b.window === 'weekly' ? 'week' : 'other'
      const word = span === 'session' ? 'oturum' : span === 'week' ? 'hafta' : String(b.window ?? b.id ?? '?')
      rows.push({
        label: `${base} · ${word}`,
        short: `${short} ${word}`,
        used: clamp01(1 - remaining),
        span,
        resetAt: typeof b.reset_time === 'string' ? b.reset_time : '',
      })
    }
    // Session first, then week, as the app's usage screen orders them.
    const rank = (r: QuotaRow) => (r.span === 'session' ? 0 : r.span === 'week' ? 1 : 2)
    rows.sort((a, b) => rank(a) - rank(b))
    if (rows.length > 0) out.push({ title, rows })
  }
  if (out.length === 0) throw new Error('kova yok')
  return out
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Claude plan windows from SessionRateLimit[] (`kind`, `percentUsed` 0..100, `resetsAt`): only the kinds reported. */
export function planRows(limits: readonly { kind: string; percentUsed: number; resetsAt?: string }[]): QuotaRow[] {
  return limits.flatMap(l => {
    const pct = finite(l?.percentUsed)
    if (pct === undefined || typeof l.kind !== 'string') return []
    const tail = l.kind.startsWith('seven_day_') ? cap(l.kind.slice('seven_day_'.length).replace(/_/g, ' ')) : ''
    const [label, short, span]: [string, string, QuotaRow['span']] =
      l.kind === 'five_hour' ? ['Mevcut oturum', 'Oturum', 'session']
      : l.kind === 'seven_day' ? ['Bu hafta', 'Hafta', 'week']
      : tail ? [tail, tail.slice(0, 10), 'week']
      : l.kind === 'spend_limit' ? ['Harcama limiti', 'Harcama', 'other']
      : [cap(l.kind.replace(/_/g, ' ')), l.kind.slice(0, 10), 'other']
    return [{ label, short, used: clamp01(pct / 100), span, resetAt: typeof l.resetsAt === 'string' ? l.resetsAt : '' }]
  })
}

type CodexWindow = { usedPercent?: unknown; windowDurationMins?: unknown; resetsAt?: unknown }

/** Parses the `account/rateLimits/read` result line of `codex app-server`; throws on anything it cannot read. */
export function parseCodex(stdout: string): QuotaRow[] {
  // Whole lines only; the reply is the one answering request 2 with a result.
  type Reply = { id?: unknown; result?: { rateLimits?: { primary?: CodexWindow; secondary?: CodexWindow } } }
  let limits: NonNullable<Reply['result']>['rateLimits']
  for (const l of stdout.split('\n')) {
    try {
      const msg = JSON.parse(l) as Reply
      if (msg?.id === 2 && msg.result && typeof msg.result === 'object') { limits = msg.result.rateLimits; break }
    } catch { /* not a whole frame */ }
  }
  if (!limits) throw new Error('yanıt yok')
  const rows: QuotaRow[] = []
  for (const w of [limits.primary, limits.secondary]) {
    const pct = finite(w?.usedPercent)
    if (!w || pct === undefined) continue
    const span = w.windowDurationMins === 300 ? 'session' : w.windowDurationMins === 10080 ? 'week' : 'other'
    const word = span === 'session' ? 'oturum' : span === 'week' ? 'hafta' : `${w.windowDurationMins} dk`
    rows.push({
      label: `ChatGPT · ${word}`,
      short: `GPT ${word}`,
      used: clamp01(pct / 100),
      span,
      resetAt: isoFromSeconds(w.resetsAt),
    })
  }
  if (rows.length === 0) throw new Error('pencere yok')
  return rows
}

/**
 * What the strip above the prompt shows of a pool: exactly its session row,
 * then its week row, each only when reported. Extra windows (a model's own
 * week, a spend limit) stay in the /kota panel.
 */
export function stripRows(rows: readonly QuotaRow[]): QuotaRow[] {
  const word = (r: QuotaRow) => r.short.toLowerCase().split(' ').pop()
  return (['oturum', 'hafta'] as const).flatMap(w => rows.filter(r => word(r) === w).slice(0, 1))
}
