/** Splits a buffer into whole lines; the unfinished tail stays in `rest`. */
export function takeFrames(buf: string): { frames: string[]; rest: string }
/** The reply frame (its text) for request `id` with an object `result`; undefined if none. */
export function findReply(frames: readonly string[], id: number): string | undefined
