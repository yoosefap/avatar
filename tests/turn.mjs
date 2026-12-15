import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { createSocket } from 'node:dgram'
import { setTimeout as wait } from 'node:timers/promises'

const media =
  process.env.AVATAR_TEST_IP ||
  Object.values(networkInterfaces())
    .flat()
    .find(
      (a) =>
        a.family === 'IPv4' &&
        /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address),
    )?.address
assert(media, 'No private IPv4 interface')
const base = 'http://127.0.0.1:8095'
const env = {
  ...process.env,
  RTC_BIND: '127.0.0.1',
  RTC_PORT: '8095',
  RTC_MEDIA_IP: media,
  RTC_UDP_RANGE: '46100-46163',
  RTC_TURN_SECRET: randomBytes(32).toString('hex'),
  RTC_ICE_POLICY: 'relay',
}
for (const k of [
  'RTC_ORIGIN',
  'RTC_CREATE_KEY',
  'RTC_PUBLIC_IP',
  'RTC_STUN_URLS',
])
  delete env[k]
const loop = '127.0.0.1'
const proxy = createSocket('udp4')
const routes = new Map()
let loss = 0,
  dropped = 0,
  total = 0
proxy.on('message', (data, src) => {
  if (src.address !== media) return
  if (!routes.has(src.port)) {
    if (routes.size >= 32) return
    const upstream = createSocket('udp4')
    routes.set(src.port, upstream)
    upstream.on('message', (msg, peer) => {
      if (peer.port !== 13478 || peer.address !== loop) return
      // Drop only TURN ChannelData, leaving allocation and permission messages untouched.
      if ((msg[0] & 0xc0) === 0x40 && ++total % loss === 0) {
        dropped++
        return
      }
      proxy.send(msg, src.port, media)
    })
  }
  routes.get(src.port).send(data, 13478, loop)
})
await new Promise((ok, fail) => proxy.once('error', fail).bind(0, media, ok))
env.RTC_TURN_URLS =
  'turn:' + media + ':' + proxy.address().port + '?transport=udp'
const launch = (path) =>
  spawn(path, [], { env, stdio: 'inherit', windowsHide: true })
const relay = launch('target/debug/examples/relay')
const server = launch(
  process.argv.includes('--release')
    ? 'target/release/avatar-server'
    : 'target/debug/avatar-server',
)
let b
async function open(url, name) {
  const p = await b.newPage()
  p.setDefaultTimeout(18000)
  p.on('pageerror', (e) => console.error(e.name))
  await p.addInitScript(() => {
    window.peers = []
    const Native = RTCPeerConnection
    window.RTCPeerConnection = class extends Native {
      constructor(...args) {
        super(...args)
        peers.push(this)
      }
    }
    localStorage.lang = 'en'
  })
  await p.goto(url)
  if (url === base) await p.selectOption('#topology', 'sfu')
  await p.fill('#name', name)
  await p.click('#enter')
  await p.waitForSelector('#call:visible')
  return p
}
async function sample(p) {
  return p.evaluate(async () => {
    const result = {
      paths: 0,
      audio: 0,
      video: 0,
      loss: 0,
      states: peers.map((pc) => pc.iceConnectionState),
      quality: document.getElementById('quality').textContent,
    }
    for (const pc of peers.filter((p) => p.connectionState !== 'closed')) {
      const stats = await pc.getStats()
      for (const s of stats.values()) {
        if (s.type === 'transport' && s.selectedCandidatePairId) {
          const pair = stats.get(s.selectedCandidatePairId),
            local = stats.get(pair.localCandidateId),
            remote = stats.get(pair.remoteCandidateId)
          if (
            local.candidateType !== 'relay' ||
            remote.port < 46100 ||
            remote.port > 46163
          )
            throw Error('wrong ICE route')
          result.paths++
        }
        if (s.type === 'inbound-rtp') {
          if (s.kind === 'audio') result.audio += s.packetsReceived
          result.video += s.framesDecoded || 0
          result.loss += s.packetsLost || 0
        }
      }
    }
    return result
  })
}
try {
  await wait(300)
  assert.equal(server.exitCode, null)
  assert.equal(relay.exitCode, null)
  b = await chromium.launch({
    channel: process.env.BROWSER || 'chrome',
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  })
  const a = await open(base, 'A'),
    c = await open(a.url(), 'B')
  const read = () => Promise.all([a, c].map(sample))
  for (let i = 0; i < 30; i++) {
    await wait(500)
    if (
      (await read()).every((r) => r.paths === 2 && r.audio > 15 && r.video > 3)
    )
      break
  }
  const start = await read()
  console.log('relay', start, { total, routes: routes.size })
  assert(start.every((r) => r.paths === 2 && r.audio > 15 && r.video > 3))
  loss = 7
  await wait(11000)
  const paused = await read()
  await wait(3000)
  loss = 0
  const impaired = await read()
  console.log('impaired', impaired, { dropped, total })
  assert(dropped > 0 && impaired.every((r, i) => r.audio > start[i].audio))
  assert(
    impaired.every(
      (r, i) =>
        r.paths === 2 &&
        r.loss > 0 &&
        r.quality.includes('Audio first') &&
        r.video === paused[i].video &&
        r.audio > paused[i].audio,
    ),
  )
  // Three recovery levels need at least twelve clean two-second samples.
  // Allow for delayed RTCP feedback and encoder ramp-up on shared runners.
  const recovered = (rows) =>
    rows.every(
      (r, i) =>
        r.video > impaired[i].video &&
        r.audio > impaired[i].audio &&
        r.paths === 2 &&
        r.quality.includes('Normal'),
    )
  const started = performance.now()
  let end
  do {
    await wait(1000)
    end = await read()
  } while (!recovered(end) && performance.now() - started < 50000)
  console.log('restored', end, Math.round(performance.now() - started), 'ms')
  assert(recovered(end))
} finally {
  relay.kill()
  server.kill()
  for (const s of routes.values()) s.close()
  proxy.close()
  await b?.close()
}
