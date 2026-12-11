/** `text` with each %NAME% replaced by that variable of `env` (names compared without case); a name `env` lacks stays as written. */
export function expandVars(text: string, env?: Record<string, string | undefined>): string
/**
 * The string value of `name` in the stdout of `reg query HKCU\Environment /v <name>` (REG_EXPAND_SZ
 * expanded from `env`); undefined when that text holds no string value of it.
 */
export function parseRegValue(stdout: string, name: string, env?: Record<string, string | undefined>): string | undefined
