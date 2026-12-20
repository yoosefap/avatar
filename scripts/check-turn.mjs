// Short, opt-in public relay test. Never part of CI. Use only a trusted relay.
import { readFileSync, statSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { relayHandover } from '../tests/relay-handover.mjs'

const file = process.argv[2]
if (!file || statSync(file).size > 16384)
  throw Error('Expected a small temporary TURN JSON file')
let config
try {
  config = JSON.parse(readFileSync(file, 'utf8'))
} catch {
  throw Error('Invalid TURN configuration')
}
const { urls, username, credential, expires } = config ?? {}
if (
  !Array.isArray(urls) ||
  !urls.length ||
  urls.length > 8 ||
  !urls.every(
    (s) =>
      typeof s === 'string' &&
      /^turns?:[a-z0-9.-]+:\d+(\?transport=(udp|tcp))?$/i.test(s),
  ) ||
  typeof username !== 'string' ||
  typeof credential !== 'string' ||
  !Number.isSafeInteger(expires) ||
  expires < Date.now() / 1000 + 90 ||
  expires > Date.now() / 1000 + 3600
)
  throw Error('Expected temporary TURN-only URLs and 90–3600 seconds remaining')
const local = '127.0.0.1'
const reservation = createServer().listen(0, local)
await once(reservation, 'listening')
const port = reservation.address().port
reservation.close()
await once(reservation, 'close')
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('RTC_')),
)
Object.assign(env, {
  RTC_PORT: String(port),
  RTC_ICE_POLICY: 'relay',
  RTC_TURN_URLS: urls.join(','),
  RTC_TURN_USERNAME: username,
  RTC_TURN_CREDENTIAL: credential,
  RTC_TURN_EXPIRES: String(expires),
})
const base = (process.env.AVATAR_TEST_BASE = 'http://' + local + ':' + port)
const server = spawn('target/release/avatar-server', [], {
  env,
  windowsHide: true,
  stdio: 'ignore',
})
let browser
try {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw Error('TURN configuration rejected')
    if (
      await fetch(base + '/ready')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break
    await wait(100)
  }
  const { b, join } = await import('../tests/browser.mjs')
  browser = b
  const caller = await join('A', base, false, 'p2p')
  await caller.selectOption('#budget', '2')
  const callee = await join('B', caller.url())
  await callee.selectOption('#budget', '2')
  await relayHandover(caller, callee)
} finally {
  server.kill()
  await browser?.close()
}
