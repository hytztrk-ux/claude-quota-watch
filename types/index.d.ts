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

/** DeepSeek is pay-as-you-go: what the account holds, with no window and no percentage. */
export type DeepseekBalance = {
  /** The API's `is_available`: false when the balance cannot pay for calls. */
  available: boolean
  /** One entry per currency the account holds (USD, CNY). */
  balances: { currency: string; total: number }[]
}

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
  /** Last good GLM (Z.ai) rows; absent while the pool is off or unread. */
  glm?: QuotaRow[]
  /** Why the last GLM read failed; "" or absent when it succeeded. */
  glmError?: string
  /** Last good DeepSeek balance; absent while the pool is off or unread. */
  deepseek?: DeepseekBalance
  /** Why the last DeepSeek read failed; "" or absent when it succeeded. */
  deepseekError?: string
  /**
   * Whether each key-based pool's helper reported a key. Only `true` pools are drawn and listed;
   * absent or false means off, and a stored value from before these pools existed reads as off.
   */
  configured?: { glm?: boolean; deepseek?: boolean }
  /** Epoch ms when each provider's stored reading began (its last success); a reading that began earlier is never committed over it. */
  okAt?: { agy?: number; plan?: number; gpt?: number; glm?: number; deepseek?: number }
  /** Epoch ms of the last refresh attempt; 0 before the first. */
  updatedAt: number
}

declare module 'claude-code' {
  interface PluginState {
    'quota-watch': { snapshot: Shaped<QuotaSnapshot> }
  }
}
