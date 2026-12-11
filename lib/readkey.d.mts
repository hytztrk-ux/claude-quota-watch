/**
 * The value of the variable `name`, trimmed: the process environment's when that is not empty, else
 * (Windows only) the user variable saved in the registry; undefined when neither holds one.
 */
export function readKey(name: string): string | undefined
