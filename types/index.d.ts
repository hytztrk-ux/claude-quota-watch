export type QuotaRow = {
  /** Full-view label, e.g. "Mevcut oturum", "Neon · hafta". */
  label: string
  /** Widget label, e.g. "Neon hafta". */
  short: string
  /** Used fraction 0..1 (agy: 1 - remaining_fraction; Claude plan: percentUsed / 100). */
  used: number
  /** Which window: a 5-hour session, a week, or another the engine reported. */
  span: 'session' | 'week' | 'other'
  /** ISO reset time, or "" when unknown. */
  resetAt: string
}

export type QuotaGroup = { title: string; rows: QuotaRow[] }

export type QuotaSnapshot = {
  /** Last good Antigravity groups (kept when a later read fails). */
  agy: QuotaGroup[]
  /** Why the last agy read failed; "" when it succeeded. */
  agyError: string
  /** Claude plan rate-limit rows from $.session.usage(); empty off a subscription. */
  plan: QuotaRow[]
  /** Last good ChatGPT plan rows from the Codex app-server; absent before the first read. */
  gpt?: QuotaRow[]
  /** Why the last ChatGPT read failed; "" or absent when it succeeded. */
  gptError?: string
  /** Why the last Claude plan read failed; "" or absent when it succeeded. */
  planError?: string
  /** Epoch ms when each provider's stored reading began (its last success); a reading that began earlier is never committed over it. */
  okAt?: { agy?: number; plan?: number; gpt?: number }
  /** Epoch ms of the last refresh attempt; 0 before the first. */
  updatedAt: number
}

declare module 'claude-code' {
  interface PluginState {
    'quota-watch': { snapshot: Shaped<QuotaSnapshot> }
  }
}
