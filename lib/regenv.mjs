// Pure helpers for lib/readkey.mjs: how the text `reg query HKCU\Environment /v NAME`
// prints is read into the value of that user variable. No imports and no I/O, so the
// hooks tests can load it too.

/** `text` with each %NAME% replaced by that variable of `env` (names compared without case, as Windows does); a name `env` lacks stays as written. */
export function expandVars(text, env = {}) {
  const byName = new Map()
  for (const [k, v] of Object.entries(env ?? {})) if (typeof v === 'string') byName.set(k.toLowerCase(), v)
  return String(text).replace(/%([^%\r\n]+)%/g, (whole, name) => byName.get(name.toLowerCase()) ?? whole)
}

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The string value of the variable `name` in the stdout of `reg query HKCU\Environment /v <name>`;
 * undefined when that text holds none. The line it looks for is
 *     NAME    REG_SZ    value
 * the name and the type token set apart by blanks: the value is everything after the type
 * token, trimmed. A REG_EXPAND_SZ value has its %VAR% parts filled in from `env`; a REG_SZ one
 * is taken as it is. Any other type (a number, a list), an empty value, another name and the
 * error text `reg` prints for a missing value are no value.
 */
export function parseRegValue(stdout, name, env = {}) {
  const line = new RegExp(`^[ \\t]*${escapeRe(String(name))}[ \\t]+(REG_SZ|REG_EXPAND_SZ)(?:[ \\t]+(.*))?$`, 'i')
  for (const l of String(stdout).split(/\r?\n/)) {
    const m = line.exec(l)
    if (!m) continue
    const raw = (m[2] ?? '').trim()
    const value = (m[1].toUpperCase() === 'REG_EXPAND_SZ' ? expandVars(raw, env) : raw).trim()
    return value === '' ? undefined : value
  }
  return undefined
}
