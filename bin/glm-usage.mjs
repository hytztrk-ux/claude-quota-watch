// Reads the GLM Coding Plan's limits from Z.ai's quota endpoint with the user's own key
// and prints one JSON line of used fractions and reset times. The key comes from, in
// this order: env ZAI_API_KEY, env GLM_API_KEY (each, on Windows, when the process has
// none, the user variable saved in the registry: see lib/readkey.mjs), the key `chelper
// auth` saved in ~/.chelper/config.yaml. It goes to api.z.ai (open.bigmodel.cn on the China
// plan) and nowhere else, and is never printed, logged, written to a file or put on a command line.
//   no key         {"configured":false}                                        exit 0
//   limits read    {"configured":true,"rows":[{"span":"session","used":0.12,"resetAt":"2026-12-11T15:30:00.000Z"}, ...]}  exit 0
//   a call failed  {"configured":true,"error":"http 401"}                      exit 2
// A failure reason is one of a few fixed words (http <status>, api <code>, timeout,
// network, parse, no-windows), never reply text.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chelperConfig, glmHost, glmRows } from '../lib/glm.mjs'
import { readKey } from '../lib/readkey.mjs'

const QUOTA_PATH = '/api/monitor/usage/quota/limit'
const TIMEOUT_MS = 10_000

const fail = error => ({ line: { configured: true, error }, code: 2 })
const timedOut = e => e?.name === 'TimeoutError' || e?.name === 'AbortError'

/** What chelper saved (its key and its plan), or {} when it saved none. */
function saved() {
  try {
    return chelperConfig(readFileSync(join(homedir(), '.chelper', 'config.yaml'), 'utf8'))
  } catch {
    return {}
  }
}

async function run() {
  const env = process.env
  const chelper = saved()
  const key = readKey('ZAI_API_KEY') || readKey('GLM_API_KEY') || chelper.apiKey || ''
  if (!key) return { line: { configured: false }, code: 0 }
  let res
  try {
    // The key goes as it is, with no "Bearer": the form the official glm-plan-usage plugin sends.
    res = await fetch(`https://${glmHost(env.ANTHROPIC_BASE_URL, chelper.plan)}${QUOTA_PATH}`, {
      headers: { Authorization: key, 'Accept-Language': 'en-US,en', 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    })
  } catch (e) {
    return fail(timedOut(e) ? 'timeout' : 'network')
  }
  if (!res.ok) return fail(`http ${res.status}`)
  let body
  try {
    body = await res.json()
  } catch (e) {
    return fail(timedOut(e) ? 'timeout' : 'parse')
  }
  // A refusal can also come as a 200 whose body carries a business code.
  if (body?.success === false || (typeof body?.code === 'number' && body.code !== 200)) {
    return fail(`api ${typeof body.code === 'number' ? body.code : 'refused'}`)
  }
  try {
    const rows = glmRows(body)
    return rows.length > 0 ? { line: { configured: true, rows }, code: 0 } : fail('no-windows')
  } catch {
    return fail('parse')
  }
}

const { line, code } = await run().catch(() => fail('error'))
process.stdout.write(JSON.stringify(line) + '\n', () => process.exit(code))
