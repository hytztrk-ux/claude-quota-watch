// Pure helpers for reading JSON-RPC replies from `codex app-server`: one JSON
// object per line. No imports, so the hooks tests can load it too.

/** Splits a buffer into whole lines; the unfinished tail stays in `rest`. */
export function takeFrames(buf) {
  const parts = String(buf).split('\n')
  const rest = parts.pop() ?? ''
  return { frames: parts.map(l => l.trim()).filter(l => l !== ''), rest }
}

/** The reply frame (its text) for request `id` with an object `result`; undefined if none. */
export function findReply(frames, id) {
  for (const line of frames) {
    let msg
    try { msg = JSON.parse(line) } catch { continue }
    if (msg && typeof msg === 'object' && msg.id === id && msg.result && typeof msg.result === 'object') return line
  }
  return undefined
}
