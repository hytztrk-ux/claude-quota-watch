// Pure helpers for bin/glm-usage.mjs: which of Z.ai's two hosts serves the quota
// endpoint, what chelper's config file holds, and how the endpoint's reply is read
// into rows. No imports and no I/O, so the hooks tests can load it too.

export const GLOBAL_HOST = 'api.z.ai'
export const CHINA_HOST = 'open.bigmodel.cn'

/** `plan` and `apiKey` from the text of chelper's ~/.chelper/config.yaml: flat `key: value` lines, so no YAML library is needed. */
export function chelperConfig(text) {
  const out = {}
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^(plan|api_key)[ \t]*:(.*)$/.exec(line)
    if (!m) continue
    const v = scalar(m[2])
    if (v) out[m[1] === 'api_key' ? 'apiKey' : 'plan'] = v
  }
  return out
}

/** A one-line YAML scalar without its quotes or trailing comment; "" for an empty or null one. */
function scalar(raw) {
  const t = raw.trim()
  const q = /^(['"])(.*?)\1(?:[ \t]+#.*)?$/.exec(t)
  const v = (q ? q[2] : t.replace(/[ \t]+#.*$/, '')).trim()
  return v === 'null' || v === '~' ? '' : v
}

/** The hostname of a URL text, lowercase; "" when it is not a URL. */
function hostOf(url) {
  try {
    return new URL(String(url)).hostname.toLowerCase()
  } catch {
    return ''
  }
}

/**
 * Which host serves the quota endpoint: the one ANTHROPIC_BASE_URL names (how the
 * official glm-plan-usage plugin picks), else the one chelper's plan names, else
 * the global one. The key goes to one of these two hosts and to no other.
 */
export function glmHost(baseUrl, plan) {
  const h = hostOf(baseUrl)
  if (h === CHINA_HOST) return CHINA_HOST
  if (h === GLOBAL_HOST) return GLOBAL_HOST
  return plan === 'glm_coding_plan_china' ? CHINA_HOST : GLOBAL_HOST
}

// How many minutes one `unit` of a limit's (unit, number) window is, as the quota endpoint spells it.
const MINUTES = { 1: 1440, 3: 60, 5: 1, 6: 10080 }
const SESSION_MINUTES = 300 // the 5-hour window: unit 3 x 5, or unit 5 x 300
const WEEK_MINUTES = 10080 // the weekly window: unit 6 x 1

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** ISO text of a reset stamp (epoch ms, or seconds); "" when unknown or further off than its own window can be. */
function resetIso(v, minutes, nowMs) {
  const n = num(v)
  if (n === undefined || n <= 0) return ''
  const ms = n < 1e11 ? n * 1000 : n
  if (ms > nowMs + (minutes + 1) * 60_000) return ''
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

/**
 * The rows the helper prints for a `GET /api/monitor/usage/quota/limit` body: the
 * 5-hour and the weekly model window, each with its used fraction (0..1) and reset
 * time, session first. The windows are told apart by their (unit, number) size, not
 * by `type`, which Z.ai renamed from TOKENS_LIMIT to CREDIT_LIMIT; TIME_LIMIT is the
 * monthly allowance of MCP calls, not model quota, and is left out. Throws on a body
 * with no limits list.
 */
export function glmRows(body, nowMs = Date.now()) {
  const data = body && typeof body === 'object' ? (body.data ?? body) : undefined
  const limits = data && typeof data === 'object' ? data.limits : undefined
  if (!Array.isArray(limits)) throw new Error('limits yok')
  const rows = []
  for (const l of limits) {
    if (!l || (l.type !== 'TOKENS_LIMIT' && l.type !== 'CREDIT_LIMIT')) continue
    const per = typeof l.unit === 'number' ? MINUTES[l.unit] : undefined
    const count = num(l.number)
    const minutes = per !== undefined && count !== undefined && count > 0 ? per * count : undefined
    const span = minutes === SESSION_MINUTES ? 'session' : minutes === WEEK_MINUTES ? 'week' : undefined
    if (minutes === undefined || span === undefined || rows.some(r => r.span === span)) continue
    // `percentage` is the consumed share of the window; the counts only stand in when it is missing.
    let pct = num(l.percentage)
    if (pct === undefined) {
      const used = num(l.currentValue)
      const total = num(l.usage)
      if (used !== undefined && total !== undefined && total > 0) pct = (used / total) * 100
    }
    if (pct === undefined) continue
    rows.push({ span, used: Math.min(1, Math.max(0, pct / 100)), resetAt: resetIso(l.nextResetTime, minutes, nowMs) })
  }
  return rows.sort((a, b) => (a.span === b.span ? 0 : a.span === 'session' ? -1 : 1))
}
