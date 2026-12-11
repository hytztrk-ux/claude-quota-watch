// Asks the Codex app-server for the ChatGPT plan's rate limits without sending
// any work, prints the one JSON-RPC result line, and exits. Spends no quota.
// Every exit path ends the whole process tree this script started (and only it).
import { spawn, spawnSync } from 'node:child_process'
import { findReply, takeFrames } from '../lib/frames.mjs'

const REPLY_ID = 2
const TIMEOUT_MS = Number(process.env.QUOTA_WATCH_CODEX_TIMEOUT_MS) > 0 ? Number(process.env.QUOTA_WATCH_CODEX_TIMEOUT_MS) : 12_000

let child
let finished = false
function killTree() {
  const pid = child?.pid
  if (!pid) return
  try {
    if (process.platform === 'win32') {
      // cmd.exe -> node codex.js -> codex.exe: end the tree under our own PID.
      spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true, timeout: 5000 })
    } else {
      try { process.kill(-pid, 'SIGTERM') } catch { child.kill('SIGTERM') }
    }
  } catch { /* best effort */ }
}
function done(code, line) {
  if (finished) return
  finished = true
  clearTimeout(timer)
  killTree()
  if (line === undefined) process.exit(code)
  process.stdout.write(line + '\n', () => process.exit(code))
}
const timer = setTimeout(() => done(2), TIMEOUT_MS)

try {
  child = spawn('codex app-server', {
    shell: true,
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
    detached: process.platform !== 'win32',
  })
} catch {
  done(3)
}

if (child) {
  let buf = ''
  child.stdout.on('data', d => {
    const { frames, rest } = takeFrames(buf + d)
    buf = rest
    const line = findReply(frames, REPLY_ID)
    if (line !== undefined) done(0, line)
  })
  child.stdout.on('error', () => done(5))
  child.stdin.on('error', () => done(5))
  child.on('error', () => done(3))
  child.on('exit', () => done(4))
  try {
    for (const m of [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'quota-watch', version: '0.1.0' } } },
      { jsonrpc: '2.0', method: 'initialized' },
      { jsonrpc: '2.0', id: REPLY_ID, method: 'account/rateLimits/read' },
    ]) child.stdin.write(JSON.stringify(m) + '\n')
  } catch {
    done(5)
  }
}
