import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { once } from 'node:events'

mkdirSync('.lab', { recursive: true })
const echo = process.argv.includes('--echo')
const exe = process.argv.includes('--release') ? 'release' : 'debug'
const reservation = createServer()
reservation.listen(echo ? 8098 : 0, '127.0.0.1')
await once(reservation, 'listening')
const port = reservation.address().port
reservation.close()
await once(reservation, 'close')
const env = { ...process.env }
for (const k of Object.keys(env)) if (k.startsWith('RTC_')) delete env[k]
env.RTC_PORT = String(port)
// The scale fixture uses one loopback address for the entire classroom.
if (
  process.argv.includes('--scale') &&
  process.argv.some((a) => /^--seats=(3[3-9]|4[0-8])$/.test(a))
)
  env.RTC_SESSIONS_PER_IP = '48'
const classrooms = process.argv.includes('--classrooms')
if (classrooms) {
  env.RTC_SESSIONS_PER_IP = '96'
  env.RTC_WS_ATTEMPTS_PER_IP = '128'
}
const simulcast = process.argv.includes('--simulcast')
const workers = process.argv.find((arg) => arg.startsWith('--workers='))
if (workers) env.RTC_WORKERS = workers.slice('--workers='.length)
if (simulcast) env.RTC_SIMULCAST = 'true'
process.env.AVATAR_TEST_BASE = 'http://127.0.0.1:' + port
const server = spawn(
  process.env.AVATAR_TEST_SERVER ||
    'target/' + exe + '/' + (echo ? 'examples/echo' : 'avatar-server'),
  [],
  { windowsHide: true, stdio: 'inherit', env },
)
try {
  let ready = false
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw Error('server exited')
    try {
      const response = await fetch(
        process.env.AVATAR_TEST_BASE + (echo ? '/' : '/health'),
      )
      if (response.ok) {
        ready = true
        break
      }
    } catch {}
    await wait(100)
  }
  if (!ready || server.exitCode !== null) throw Error('server not ready')
  if (classrooms) {
    const { run } = await import('../tests/classrooms.mjs')
    await run(server.pid)
  } else if (process.argv.includes('--soak')) {
    const { soak } = await import('../tests/soak.mjs')
    await soak(server.pid)
  } else
    await import(
      echo
        ? '../experiments/browser-interoperability/echo.mjs'
        : simulcast
          ? '../tests/simulcast.mjs'
          : process.argv.includes('--hybrid')
            ? '../tests/hybrid.mjs'
            : process.argv.includes('--scale')
              ? '../tests/scale.mjs'
              : '../tests/call.mjs'
    )
} finally {
  server.kill()
}
