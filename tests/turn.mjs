import assert from 'node:assert/strict'
import { relayHandover } from './relay-handover.mjs'
import { observe } from './observe.mjs'
import { chromium } from 'playwright-core'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { createSocket } from 'node:dgram'
import { setTimeout as wait } from 'node:timers/promises'

mkdirSync('.lab', { recursive: true })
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
  closing = false,
  delay = false,
  delayed = 0,
  pending = 0,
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
      if ((msg[0] & 0xc0) === 0x40) {
        if (++total % loss === 0) {
          dropped++
          return
        }
        if (delay) {
          if (pending >= 1024) return
          pending++
          delayed++
          setTimeout(
            () => {
              pending--
              if (!closing) proxy.send(msg, src.port, media)
            },
            70 + (total % 5) * 5,
          )
          return
        }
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
async function open(url, name, mode = 'sfu') {
  const p = await b.newPage()
  p.setDefaultTimeout(18000)
  p.on('pageerror', (e) => console.error(e.name))
  await p.addInitScript(observe)
  await p.goto(url)
  if (url === base) await p.selectOption('#topology', mode)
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
  for (const p of [a, c]) {
    await p.click('#diagnose')
    await p.selectOption('#network', 'lab')
    await p.click('#beginTest')
  }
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
  delay = true
  await wait(8000)
  const slow = await read()
  console.log('variable downstream delay 70–90 ms', delayed, slow)
  assert(
    delayed > 0 &&
      slow.every((r, i) => r.audio > end[i].audio && r.video > end[i].video),
  )
  delay = false
  await wait(150)
  loss = 1
  await wait(1000)
  const gap = await read()
  await wait(1500)
  const outage = await read()
  loss = 0
  assert(outage.every((r, i) => r.audio === gap[i].audio))
  const resumedAt = performance.now()
  let resumed
  do {
    await wait(500)
    resumed = await read()
  } while (
    !resumed.every(
      (r, i) => r.audio > outage[i].audio && r.video > outage[i].video,
    ) &&
    performance.now() - resumedAt < 30000
  )
  console.log(
    'after 2.5s interruption',
    Math.round(performance.now() - resumedAt),
    'ms',
    resumed,
  )
  assert(
    resumed.every(
      (r, i) =>
        r.paths === 2 && r.audio > outage[i].audio && r.video > outage[i].video,
    ),
  )
  for (const [i, p] of [a, c].entries()) {
    await p.click('#diagnose')
    const saved = p.waitForEvent('download')
    await p.click('#saveTest')
    await (await saved).saveAs('.lab/turn-side-' + i + '.json')
  }
  await a.close()
  await c.close()
  const caller = await open(base, 'C', 'p2p')
  const receiver = await open(caller.url(), 'D')
  await relayHandover(caller, receiver)
  // Simulate a restart with no fresh allocation while the old relay works.
  const offerer =
    (await caller.evaluate(() => peers[0].localDescription.type)) === 'offer'
      ? caller
      : receiver
  await wait(2600)
  await offerer.evaluate(() => {
    const pc = peers[0]
    window.rolledBack = false
    Object.defineProperty(pc, 'localDescription', {
      configurable: true,
      get() {
        return pc.pendingLocalDescription
          ? { type: 'offer', sdp: '' }
          : pc.currentLocalDescription
      },
    })
    const apply = pc.setLocalDescription.bind(pc)
    pc.setLocalDescription = async (value) => {
      await apply(value)
      if (value.type === 'rollback') {
        delete pc.localDescription
        window.rolledBack = true
      }
    }
    window.dispatchEvent(new Event('online'))
  })
  await offerer.waitForFunction(
    () => rolledBack && peers[0].signalingState === 'stable',
  )
  await relayHandover(caller, receiver)
} finally {
  closing = true
  relay.kill()
  server.kill()
  for (const s of routes.values()) s.close()
  proxy.close()
  await b?.close()
}
