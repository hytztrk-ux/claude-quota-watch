import type { DeepseekBalance, QuotaGroup, QuotaRow } from '../types'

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

/** The one JSON object a key-based pool's helper (`bin/glm-usage.mjs`, `bin/deepseek-usage.mjs`) printed; throws when there is none. */
export function helperLine(stdout: string): Record<string, unknown> {
  const start = stdout.indexOf('{')
  const end = stdout.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('JSON yok')
  const doc: unknown = JSON.parse(stdout.slice(start, end + 1))
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('JSON nesnesi yok')
  return doc as Record<string, unknown>
}

/** What a helper says of its key: true when one is set, false when none is, undefined when its output cannot be read. */
export function helperConfigured(stdout: string): boolean | undefined {
  try {
    const { configured } = helperLine(stdout)
    return typeof configured === 'boolean' ? configured : undefined
  } catch {
    return undefined
  }
}

/** The failure reason a helper gave ("http 401", "timeout"); only short plain words pass, so nothing odd reaches the screen. */
export function helperError(stdout: string): string | undefined {
  try {
    const { error } = helperLine(stdout)
    return typeof error === 'string' && /^[\w .:-]{1,40}$/.test(error) ? error : undefined
  } catch {
    return undefined
  }
}

/** ISO text as given, or "" (unknown) when it is not a real date. */
const isoText = (v: unknown): string => (typeof v === 'string' && !Number.isNaN(new Date(v).getTime()) ? v : '')

/** Parses what `bin/glm-usage.mjs` printed into the session and week rows; throws on anything it cannot read, and when the helper says no key is set. */
export function parseGlm(stdout: string): QuotaRow[] {
  const doc = helperLine(stdout)
  if (doc.configured !== true || !Array.isArray(doc.rows)) throw new Error('satır yok')
  const rows: QuotaRow[] = []
  for (const w of doc.rows as { span?: unknown; used?: unknown; resetAt?: unknown }[]) {
    const used = finite(w?.used)
    if (used === undefined || (w.span !== 'session' && w.span !== 'week')) continue
    const word = w.span === 'session' ? 'oturum' : 'hafta'
    rows.push({ label: `GLM · ${word}`, short: `GLM ${word}`, used: clamp01(used), span: w.span, resetAt: isoText(w.resetAt) })
  }
  if (rows.length === 0) throw new Error('pencere yok')
  // Session first, then week, as the other pools list them.
  return rows.sort((a, b) => Number(a.span !== 'session') - Number(b.span !== 'session'))
}

/** Parses what `bin/deepseek-usage.mjs` printed; throws on anything it cannot read, and when the helper says no key is set. */
export function parseDeepseek(stdout: string): DeepseekBalance {
  const doc = helperLine(stdout)
  if (doc.configured !== true || !Array.isArray(doc.balances)) throw new Error('bakiye yok')
  const balances = (doc.balances as { currency?: unknown; total?: unknown }[]).flatMap(b => {
    const total = finite(b?.total)
    return typeof b?.currency === 'string' && total !== undefined ? [{ currency: b.currency.toUpperCase(), total }] : []
  })
  return { available: doc.available !== false, balances }
}

/** The DeepSeek balance warns below this much, in the currency shown. */
export const DEEPSEEK_LOW = 1
const SYMBOL: Record<string, string> = { USD: '$', CNY: '¥' }

/** "$4.20", "¥30.00"; a currency with no symbol of its own is named: "EUR 4.20". */
export function money(currency: string, total: number): string {
  return `${SYMBOL[currency] ?? `${currency} `}${total.toFixed(2)}`
}

/** What the band shows of DeepSeek: the USD balance (else the first currency held), warning when the account cannot pay for calls or that balance is low. */
export function deepseekShown(b: DeepseekBalance): { text: string; warn: boolean } {
  const shown = b.balances.find(x => x.currency === 'USD') ?? b.balances[0]
  if (!shown) return { text: 'bakiye yok', warn: true }
  return { text: money(shown.currency, shown.total), warn: !b.available || shown.total < DEEPSEEK_LOW }
}

/** The /kota lines of a DeepSeek balance: one per currency held, then a notice when the account cannot pay for calls. */
export function balanceLines(b: DeepseekBalance): string[] {
  const lines = b.balances.map(x => `Bakiye (${x.currency}): ${money(x.currency, x.total)}${x.total < DEEPSEEK_LOW ? ' !' : ''}`)
  if (lines.length === 0) lines.push('Bakiye yok !')
  if (!b.available) lines.push('API çağrıları için bakiye yetersiz !')
  return lines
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

/**
 * How the band is set out for the room it has. None of them tells less: every pool shows both its
 * windows, each under its whole word, and on the desktop each over a thin bar. Wide is one row at the
 * app's own text size, a pool's two windows side by side; medium is the same row in smaller text
 * (`footnote`), thinner bars and the smallest gaps; narrow is the compact layout: smaller text
 * (`caption`) and bars a little narrower, each pool a block with its windows stacked, session over
 * week, the blocks set out from the middle of the band a fixed room apart and held in from its two
 * edges, never stretched across it.
 */
export type BandMode = 'wide' | 'medium' | 'narrow'

/**
 * Where the API accounts go in the compact band, which draws each pool as a block of two lines. A plan
 * pool that reports a single window leaves the second line of its block empty: when the last plan pool
 * shown is such a one, the first API account takes that line and the rest stand in a block of their own
 * at the right end. Otherwise (the last plan pool has two windows or none, or no plan pool is shown) they
 * all stand in that block. `lastPlanWindows` is how many windows the last plan pool draws, absent when no
 * plan pool is shown.
 */
export function apiSlot<A>(lastPlanWindows: number | undefined, apis: readonly A[]): { slot: A | undefined; rest: A[] } {
  const slot = lastPlanWindows === 1 ? apis[0] : undefined
  return { slot, rest: slot === undefined ? [...apis] : apis.slice(1) }
}

/**
 * Cells the band needs for a layout, sized for the full set of five pools (fewer pools just step
 * down a little earlier than they must). `bodyColumns` counts cells: the terminal's
 * columns, and on the desktop the width of one character of its text, assumed to be about 8px,
 * so 144 is about 1150px and 108 about 860px. That is an assumption, and the band's column is
 * narrower than the window by what sits beside it: `/kota` prints the width the band was
 * last given (`widthLine`), to tune these against a real window.
 */
export const WIDE_COLUMNS = 144
export const MEDIUM_COLUMNS = 108

/**
 * The layout for a band `columns` cells wide (`bodyColumns` of its `AbovePrompt` props). A width the
 * engine has not measured (absent, 0, not a number) is no reason to shrink: it reads as wide, and
 * the band's wrapping catches what does not fit.
 */
export function bandMode(columns: unknown): BandMode {
  const n = finite(columns)
  if (n === undefined || n <= 0) return 'wide'
  return n >= WIDE_COLUMNS ? 'wide' : n >= MEDIUM_COLUMNS ? 'medium' : 'narrow'
}

/** The last line of /kota: the width the band was last given, in cells, and the layout that width picks; "ölçülmedi" when the engine has given none. */
export function widthLine(columns: unknown): string {
  const n = finite(columns)
  return n === undefined ? 'Şerit genişliği: ölçülmedi' : `Şerit genişliği: ${n} sütun (${bandMode(n)})`
}
