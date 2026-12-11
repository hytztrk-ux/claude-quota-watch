/** A finite number from a JSON amount that is a number or a numeric string; undefined for anything else. */
export function amount(v: unknown): number | undefined
/** What bin/deepseek-usage.mjs prints once it has read the balance. */
export type BalanceLine = { configured: true; available: boolean; balances: { currency: string; total: number }[] }
/** The line the helper prints for a `GET /user/balance` body; throws when the body is not a balance. */
export function balanceLine(body: unknown): BalanceLine
