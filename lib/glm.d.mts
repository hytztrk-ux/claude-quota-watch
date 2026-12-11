export const GLOBAL_HOST: 'api.z.ai'
export const CHINA_HOST: 'open.bigmodel.cn'
/** `plan` and `apiKey` from the text of chelper's ~/.chelper/config.yaml; a field that is missing or empty is left out. */
export function chelperConfig(text: string): { plan?: string; apiKey?: string }
/** Which host serves the quota endpoint: the one ANTHROPIC_BASE_URL names, else chelper's plan, else the global one. */
export function glmHost(baseUrl: unknown, plan: unknown): typeof GLOBAL_HOST | typeof CHINA_HOST
/** One window of what bin/glm-usage.mjs prints: used fraction 0..1, reset as ISO text or "" when unknown. */
export type GlmRow = { span: 'session' | 'week'; used: number; resetAt: string }
/** The 5-hour and weekly rows of a quota-limit reply, session first; throws on a body with no limits list. */
export function glmRows(body: unknown, nowMs?: number): GlmRow[]
