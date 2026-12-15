import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
const echo = process.argv.includes('--echo')
const exe = process.argv.includes('--release') ? 'release' : 'debug'
const server = spawn(
  'target/' + exe + '/' + (echo ? 'examples/echo' : 'avatar-server'),
  [],
  {
    windowsHide: true,
    stdio: 'inherit',
    env: { ...process.env, RTC_PORT: '8097' },
  },
)
try {
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw Error('server exited')
    try {
      if (
        (await fetch('http://127.0.0.1:' + (echo ? '8098' : '8097/health'))).ok
      )
        break
    } catch {}
    await wait(100)
  }
  await import(
    echo
      ? '../experiments/browser-interoperability/echo.mjs'
      : '../tests/call.mjs'
  )
} finally {
  server.kill()
}
