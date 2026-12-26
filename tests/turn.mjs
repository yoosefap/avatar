import assert from 'node:assert/strict'
import { relayHandover } from './relay-handover.mjs'
import { observe } from './observe.mjs'
import { audioExperiment, audioFilter } from './audio.mjs'
import { chromium } from 'playwright-core'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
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
const blocked = new Set()
let isolatedDrops = 0
const audio = audioFilter()
let loss = 0,
  burst = false,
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
        if (
          blocked.has(src.port) &&
          msg.length >= 16 &&
          msg[4] >> 6 === 2 &&
          !(msg[5] >= 192 && msg[5] <= 223)
        ) {
          isolatedDrops++
          return
        }
        const defer = (ms) => {
          if (pending >= 1024) return
          pending++
          delayed++
          setTimeout(() => {
            pending--
            if (!closing) proxy.send(msg, src.port, media)
          }, ms)
        }
        if (audio.intercept(msg, src.port, defer)) return
        total++
        if (total % loss === 0 || (burst && total % 12 < 3)) {
          dropped++
          return
        }
        if (delay) return defer(70 + (total % 5) * 5)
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
  process.env.AVATAR_TEST_SERVER ||
    (process.argv.includes('--release')
      ? 'target/release/avatar-server'
      : 'target/debug/avatar-server'),
)
let b
async function open(url, name, mode = 'sfu') {
  const p = await b.newPage()
  p.setDefaultTimeout(18000)
  p.on('pageerror', (e) => console.error(e.name))
  await p.addInitScript(observe)
  await p.goto(url)
  if (url === base && process.argv.includes('--isolation'))
    await p.click('#classroom')
  else if (url === base) await p.selectOption('#topology', mode)
  if (
    url === base &&
    process.argv.includes('--severe') &&
    !process.argv.includes('--baseline')
  )
    await p.check('#protectedAudio')
  await p.fill('#name', name)
  await p.click('#enter')
  await p.waitForSelector('#call:visible')
  return p
}
async function observeFrames(p) {
  await p.locator('.tile video').nth(1).waitFor({ state: 'attached' })
  await p.evaluate(() => {
    const video = document.querySelectorAll('.tile video')[1]
    window.presented = 0
    function frame() {
      window.presented++
      video.requestVideoFrameCallback(frame)
    }
    video.requestVideoFrameCallback(frame)
  })
}
async function sample(p, direct = false) {
  return p.evaluate(async (direct) => {
    const result = {
      paths: 0,
      audio: 0,
      emitted: 0,
      presented: window.presented || 0,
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
            (direct
              ? remote.candidateType !== 'relay'
              : remote.port < 46100 || remote.port > 46163)
          )
            throw Error('wrong ICE route')
          result.paths++
        }
        if (s.type === 'inbound-rtp') {
          if (s.kind === 'audio') {
            result.audio += s.packetsReceived
            result.emitted += s.jitterBufferEmittedCount || 0
          }
          result.video += s.framesDecoded || 0
          result.loss += s.packetsLost || 0
        }
      }
    }
    return result
  }, direct)
}
try {
  await wait(300)
  assert.equal(server.exitCode, null)
  assert.equal(relay.exitCode, null)
  b = await chromium.launch({
    channel: process.env.BROWSER || 'chrome',
    args: [
      '--use-fake-device-for-media-stream',
      ...(process.argv.includes('--audio') && process.env.AVATAR_TEST_WAV
        ? [
            '--use-file-for-fake-audio-capture=' +
              resolve(process.env.AVATAR_TEST_WAV),
          ]
        : []),
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  })
  if (process.argv.includes('--audio'))
    await audioExperiment(open, base, audio, sample)
  else if (process.argv.includes('--isolation')) await isolation()
  else await runSuite()
} finally {
  closing = true
  relay.kill()
  server.kill()
  for (const s of routes.values()) s.close()
  proxy.close()
  await b?.close()
}

// A classroom has one live publication. Block only the last viewer's RTP,
// leaving TURN permissions, DTLS, RTCP and both healthy receivers intact.
async function isolation() {
  const teacher = await open(base, 'Teacher')
  const readers = []
  const read = () => Promise.all(readers.map((p) => sample(p)))
  async function moving() {
    for (let i = 0; i < 24; i++) {
      const before = await read()
      await wait(600)
      const now = await read()
      if (
        now.every(
          (r, j) =>
            r.paths === 2 &&
            r.emitted > before[j].emitted &&
            r.video > before[j].video,
        )
      )
        return
    }
    throw Error('Expected all viewers to play audio and video')
  }
  for (const name of ['One', 'Two'])
    readers.push(await open(teacher.url(), name))
  await moving()
  const healthy = new Set(routes.keys())
  readers.push(await open(teacher.url(), 'Impaired'))
  await moving()
  for (const port of routes.keys()) if (!healthy.has(port)) blocked.add(port)
  assert(blocked.size > 0)
  await wait(1500)
  const before = await read()
  for (let i = 0; i < 4; i++) {
    const prev = await read()
    await wait(900)
    const now = await read()
    for (const j of [0, 1]) {
      assert(
        now[j].emitted > prev[j].emitted && now[j].video > prev[j].video,
        'A healthy viewer stalled',
      )
    }
    assert.equal(now[2].audio, before[2].audio)
    assert.equal(now[2].video, before[2].video)
  }
  assert(isolatedDrops > 50)
  blocked.clear()
  await moving()
  const counters = await (await fetch(base + '/metrics')).text()
  assert.match(counters, /^rtc_write_errors_total 0$/m)
  console.log(
    'Isolated viewer recovered, two healthy viewers advanced in all four windows',
    { isolatedDrops },
  )
}

async function runSuite() {
  const a = await open(base, 'A'),
    c = await open(a.url(), 'B')
  for (const p of [a, c]) {
    await observeFrames(p)
    await p.click('#diagnose')
    await p.selectOption('#network', 'lab')
    await p.click('#beginTest')
  }
  const read = () => Promise.all([a, c].map((p) => sample(p)))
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
  for (const p of [a, c])
    assert(
      await p.evaluate(() =>
        peers.every((pc) =>
          pc.remoteDescription?.sdp.includes('useinbandfec=1'),
        ),
      ),
      'Opus FEC negotiation',
    )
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
  async function firstVideo(before, label, poll = read) {
    const start = performance.now()
    let rows
    do {
      await wait(250)
      rows = await poll()
      if (
        rows.every(
          (r, i) =>
            r.video > before[i].video &&
            r.presented > before[i].presented &&
            r.emitted > before[i].emitted,
        )
      ) {
        console.log(
          label,
          'both decoded, presented and emitted audio in ms',
          Math.round(performance.now() - start),
        )
        return rows
      }
    } while (performance.now() - start < 30000)
    throw Error(label + ' presentation timeout')
  }
  const recovered = (rows) =>
    rows.every(
      (r, i) =>
        r.video > impaired[i].video &&
        r.audio > impaired[i].audio &&
        r.paths === 2 &&
        r.quality.includes('Normal'),
    )
  const started = performance.now()
  await firstVideo(impaired, 'periodic')
  let end
  do {
    await wait(1000)
    end = await read()
  } while (!recovered(end) && performance.now() - started < 50000)
  console.log('restored', end, Math.round(performance.now() - started), 'ms')
  assert(recovered(end))
  const beforeBurst = dropped
  burst = true
  await wait(7000)
  const middle = await read()
  await wait(3000)
  const severe = await read()
  burst = false
  console.log('burst loss', severe, { dropped: dropped - beforeBurst })
  assert(
    dropped > beforeBurst &&
      severe.every(
        (r, i) =>
          r.audio > middle[i].audio &&
          r.emitted > middle[i].emitted &&
          r.video === middle[i].video &&
          r.quality.includes('Audio first') &&
          r.paths === 2 &&
          r.loss > end[i].loss,
      ),
  )
  await firstVideo(severe, 'burst')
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
  const pair = [caller, receiver]
  await Promise.all(pair.map(observeFrames))
  const readDirect = () => Promise.all(pair.map((p) => sample(p, true)))
  const directBefore = await readDirect()
  const initialDrops = dropped
  burst = true
  await wait(8000)
  const during = await readDirect()
  await wait(2500)
  const impairedDirect = await readDirect()
  burst = false
  console.log('P2P burst', impairedDirect, { dropped: dropped - initialDrops })
  assert(
    dropped > initialDrops &&
      impairedDirect.every(
        (r, i) =>
          r.paths === 1 &&
          r.audio > during[i].audio &&
          r.emitted > during[i].emitted &&
          r.loss > directBefore[i].loss &&
          r.quality.includes('Audio first'),
      ),
  )
  const recoveredDirect = await firstVideo(
    impairedDirect,
    'P2P burst',
    readDirect,
  )
  assert(recoveredDirect.every((r) => r.paths === 1 && r.states.length === 1))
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
}
