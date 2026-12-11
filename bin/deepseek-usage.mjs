// Reads the DeepSeek account balance with the user's own API key (env DEEPSEEK_API_KEY; on
// Windows, when the process has none, the user variable saved in the registry, see
// lib/readkey.mjs) and prints one JSON line of amounts. The key goes to api.deepseek.com and
// nowhere else, and is never printed, logged, written to a file or put on a command line.
//   no key         {"configured":false}                                        exit 0
//   balance read   {"configured":true,"available":true,"balances":[{"currency":"USD","total":4.2}]}  exit 0
//   a call failed  {"configured":true,"error":"http 401"}                      exit 2
// A failure reason is one of a few fixed words (http <status>, timeout, network, parse), never reply text.
import { balanceLine } from '../lib/deepseek.mjs'
import { readKey } from '../lib/readkey.mjs'

const BALANCE_URL = 'https://api.deepseek.com/user/balance'
const TIMEOUT_MS = 10_000

const fail = error => ({ line: { configured: true, error }, code: 2 })
const timedOut = e => e?.name === 'TimeoutError' || e?.name === 'AbortError'

async function run() {
  const key = readKey('DEEPSEEK_API_KEY')
  if (!key) return { line: { configured: false }, code: 0 }
  let res
  try {
    res = await fetch(BALANCE_URL, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    })
  } catch (e) {
    return fail(timedOut(e) ? 'timeout' : 'network')
  }
  if (!res.ok) return fail(`http ${res.status}`)
  try {
    return { line: balanceLine(await res.json()), code: 0 }
  } catch (e) {
    return fail(timedOut(e) ? 'timeout' : 'parse')
  }
}

const { line, code } = await run().catch(() => fail('error'))
process.stdout.write(JSON.stringify(line) + '\n', () => process.exit(code))
