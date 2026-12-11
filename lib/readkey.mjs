// Where bin/deepseek-usage.mjs and bin/glm-usage.mjs find an API key. It runs a program, so
// the hooks tests do not load it: the part they check, reading the `reg query` text, is
// lib/regenv.mjs.
//
// A key is looked for in the process environment first. On Windows a user variable saved
// after Claude Code started is not in that environment (the app reads it once, at launch), so
// when the process has none the user's saved environment is read from the registry, as a
// restart would. The key is only handed back to the caller: nothing here prints, logs or writes
// it, and what `reg` printed (its stdout and stderr) is never passed on.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { parseRegValue } from './regenv.mjs'

const REG_TIMEOUT_MS = 5_000
// A plain variable name only: it goes to `reg` as an argument and must never read as a switch.
const NAME_OK = /^[A-Za-z_][A-Za-z0-9_]*$/

/** The user variable `name` as saved in HKCU\Environment; undefined when it is not there or `reg` cannot say. Never throws. */
function savedUserVar(name) {
  try {
    // reg.exe by its absolute path in the system folder: a bare "reg" is looked for in the working folder first.
    const root = process.env.SystemRoot || process.env.windir
    const exe = root ? join(root, 'System32', 'reg.exe') : 'reg'
    const r = spawnSync(exe, ['query', 'HKCU\\Environment', '/v', name], { encoding: 'utf8', windowsHide: true, timeout: REG_TIMEOUT_MS })
    if (r.error || r.status !== 0 || typeof r.stdout !== 'string') return undefined
    return parseRegValue(r.stdout, name, process.env)
  } catch {
    return undefined
  }
}

/**
 * The value of the variable `name`, trimmed: the process environment's when that is not
 * empty, else (Windows only) the user variable saved in the registry; undefined when neither
 * holds one. A non-Windows system, a failing or missing `reg`, and a value of another type
 * than a string all give undefined.
 */
export function readKey(name) {
  const set = (process.env[name] ?? '').trim()
  if (set) return set
  if (process.platform !== 'win32' || !NAME_OK.test(name)) return undefined
  return savedUserVar(name)
}
