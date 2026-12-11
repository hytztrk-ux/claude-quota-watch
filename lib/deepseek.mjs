// Pure helpers for bin/deepseek-usage.mjs: what the DeepSeek balance reply is
// read into. No imports and no I/O, so the hooks tests can load it too.

/** A finite number from a JSON amount that is a number or a numeric string ("4.20"); undefined for anything else. */
export function amount(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  if (typeof v !== 'string' || v.trim() === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

/**
 * The one line the helper prints for a `GET /user/balance` body: whether the
 * account can pay for calls, and what it holds per currency. Amounts only,
 * nothing of the account or the key. Throws when the body is not a balance.
 */
export function balanceLine(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.balance_infos)) throw new Error('balance_infos yok')
  const balances = []
  for (const b of body.balance_infos) {
    const total = amount(b?.total_balance)
    if (typeof b?.currency !== 'string' || total === undefined) continue
    balances.push({ currency: b.currency.toUpperCase(), total })
  }
  const available = typeof body.is_available === 'boolean' ? body.is_available : balances.some(b => b.total > 0)
  return { configured: true, available, balances }
}
