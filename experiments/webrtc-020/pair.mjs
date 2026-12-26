import { fixture } from './route.mjs'
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const exe = fileURLToPath(
  new URL(
    './target/debug/avatar-webrtc-020' +
      (process.platform === 'win32' ? '.exe' : ''),
    import.meta.url,
  ),
)
const browsers = []
let network
let server
let stage = 'startup'

async function endpoint(index) {
  const channel =
    (index ? process.env.SECOND_BROWSER : null) ||
    process.env.BROWSER ||
    'chrome'
  const browser = await chromium.launch({
    channel,
    args: [
      '--allow-loopback-in-peer-connection',
      '--autoplay-policy=no-user-gesture-required',
    ],
  })
  browsers.push(browser)
  const page = await browser.newPage()
  await page.route('**/*', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<video autoplay playsinline muted></video>',
    }),
  )
  await page.goto('http://127.0.0.1/')
  const offer = await page.evaluate(async (i) => {
    const ctx = (window.audio = new AudioContext())
    await ctx.resume()
    const tone = ctx.createOscillator()
    tone.frequency.value = i ? 880 : 440
    const destination = ctx.createMediaStreamDestination()
    tone.connect(destination)
    tone.start()
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const g = canvas.getContext('2d')
    let x = 0
    window.animation = setInterval(() => {
      g.fillStyle = i ? 'blue' : 'red'
      g.fillRect(0, 0, 320, 180)
      g.fillStyle = 'white'
      g.fillRect((x++ * 8) % 300, 130, 20, 20)
    }, 50)
    const pc = (window.pc = new RTCPeerConnection({
      iceServers: [],
      bundlePolicy: 'max-bundle',
    }))
    const video = document.querySelector('video')
    const analyser = (window.analyser = ctx.createAnalyser())
    analyser.fftSize = 2048
    const silent = ctx.createGain()
    silent.gain.value = 0
    analyser.connect(silent).connect(ctx.destination)
    pc.ontrack = ({ track }) => {
      const stream = new MediaStream([track])
      if (track.kind === 'audio') {
        const element = document.createElement('audio')
        element.autoplay = true
        element.srcObject = stream
        element.volume = 0
        document.body.append(element)
        window.remoteAudio = ctx.createMediaStreamSource(stream)
        remoteAudio.connect(analyser)
      } else video.srcObject = stream
    }
    window.framesShown = 0
    video.requestVideoFrameCallback(function frame() {
      window.framesShown++
      video.requestVideoFrameCallback(frame)
    })
    for (const track of [
      destination.stream.getAudioTracks()[0],
      canvas.captureStream(20).getVideoTracks()[0],
    ]) {
      const tr = pc.addTransceiver(track, { direction: 'sendrecv' })
      const type = track.kind === 'audio' ? 'audio/opus' : 'video/VP8'
      tr.setCodecPreferences(
        RTCRtpSender.getCapabilities(track.kind).codecs.filter(
          (c) => c.mimeType === type,
        ),
      )
    }
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    return { type: offer.type, sdp: offer.sdp }
  }, index)
  return { offer, page }
}

async function sample(page) {
  return page.evaluate(async () => {
    const video = document.querySelector('video')
    const ctx = document.createElement('canvas').getContext('2d')
    if (video.readyState >= 2) ctx.drawImage(video, 0, 0)
    const [red, , blue] = ctx.getImageData(5, 5, 1, 1).data
    const bins = new Float32Array(analyser.frequencyBinCount)
    analyser.getFloatFrequencyData(bins)
    const peak = Math.max(...bins)
    const hz =
      peak > -60
        ? Math.round((bins.indexOf(peak) * audio.sampleRate) / analyser.fftSize)
        : 0
    let packets = 0,
      keys = 0,
      pli = 0,
      emitted = 0,
      decoded = 0,
      received = 0,
      sent = 0
    for (const s of (await pc.getStats()).values()) {
      if (s.type === 'inbound-rtp' && s.kind === 'video')
        packets = s.packetsReceived
      if (s.type === 'outbound-rtp' && s.kind === 'video') {
        keys = s.keyFramesEncoded
        pli = s.pliCount
      }
      if (s.type === 'outbound-rtp' && s.kind === 'audio') sent = s.packetsSent
      if (s.type === 'inbound-rtp' && s.kind === 'audio')
        received = s.packetsReceived
      if (s.type !== 'inbound-rtp') continue
      if (s.kind === 'audio') emitted += s.jitterBufferEmittedCount || 0
      else decoded += s.framesDecoded || 0
    }
    return {
      state: pc.connectionState,
      red,
      blue,
      hz,
      emitted,
      decoded,
      shown: framesShown,
      received,
      sent,
      packets,
      keys,
      pli,
    }
  })
}

try {
  const ends = [await endpoint(0), await endpoint(1)]
  if (process.argv.includes('--network')) network = await fixture()
  server = spawn(exe, ['--pair'], {
    windowsHide: true,
    env: {
      ...process.env,
      PROBE_BIND: '127.0.0.1',
      PROBE_PUBLIC: undefined,
      PROBE_PORTS: undefined,
      ...network?.env,
    },
    timeout: 46000,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  server.stdin.on('error', () => {})
  server.stderr.on('data', (data) => {
    for (const line of String(data).split('\n'))
      if (/^(Remote track|(?:Peer|ICE) [A-Za-z]+)$/.test(line))
        console.log(line)
  })
  const finished = once(server, 'close').catch(() => [1])
  const lines = createInterface({ input: server.stdout })[
    Symbol.asyncIterator
  ]()
  async function negotiate({ page, offer }) {
    stage = 'answer'
    server.stdin.write(JSON.stringify(offer) + '\n')
    const { value } = await lines.next()
    assert(value && value.length < 48000)
    const answer = JSON.parse(value)
    stage = 'candidate mapping'
    network?.route(answer, page === ends[1].page)
    const candidates = answer.sdp
      .split(/\r?\n/)
      .filter((l) => l.startsWith('a=candidate:'))
    assert(
      candidates.length &&
        candidates.every((l) => l.split(' ')[4] === '127.0.0.1'),
    )
    assert(answer.sdp.includes('a=ice-lite'))
    stage = 'set remote'
    await page.evaluate((a) => pc.setRemoteDescription(a), answer)
  }
  for (const end of ends) await negotiate(end)
  async function verify() {
    let previous = [],
      stable = 0
    for (let k = 0; k < 40 && stable < 3; k++) {
      await new Promise((resolve) => setTimeout(resolve, 400))
      const rows = await Promise.all(ends.map(({ page }) => sample(page)))
      const ok = rows.every(
        (r, i) =>
          r.state === 'connected' &&
          Math.abs(r.hz - (i ? 440 : 880)) < 40 &&
          (i ? r.red - r.blue : r.blue - r.red) > 150 &&
          r.emitted > previous[i]?.emitted &&
          r.decoded > previous[i]?.decoded &&
          r.shown > previous[i]?.shown,
      )
      stable = ok ? stable + 1 : 0
      previous = rows
      if (k % 10 === 0 || stable === 3) console.log(rows)
    }
    assert.equal(stable, 3)
  }
  stage = 'bidirectional media'
  await verify()
  if (network) {
    stage = 'RTCP repair'
    const stats = () =>
      ends[1].page.evaluate(async () => {
        const rows = [...(await pc.getStats()).values()]
        return {
          nacks:
            rows.find((s) => s.type === 'inbound-rtp' && s.kind === 'video')
              ?.nackCount || 0,
          sr: rows.some(
            (s) => s.type === 'remote-outbound-rtp' && s.kind === 'video',
          ),
          rr: rows.some(
            (s) => s.type === 'remote-inbound-rtp' && s.kind === 'video',
          ),
        }
      })
    const before = await stats()
    network.drop()
    for (let i = 0; i < 80; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      const feedback = await stats()
      const repaired = network.repaired()
      const ok =
        repaired && feedback.nacks > before.nacks && feedback.sr && feedback.rr
      if (i % 20 === 0 || ok) console.log({ ...feedback, repaired })
      if (ok) break
      assert(i < 79)
    }
    console.log('UDP range, mapped ICE, NACK repair and RTCP reports OK')
    stage = 'publisher NACK'
    const counts = () =>
      Promise.all(
        ends.map(({ page }, i) =>
          page.evaluate(async (publisher) => {
            const rows = [...(await pc.getStats()).values()]
            const video = rows.find(
              (s) =>
                s.type === (publisher ? 'outbound-rtp' : 'inbound-rtp') &&
                s.kind === 'video',
            )
            return video?.nackCount || 0
          }, !!i),
        ),
      )
    const [viewer, publisher] = await counts()
    network.dropUpload()
    for (let i = 0; i < 60; i++) {
      await new Promise((resolve) => setTimeout(resolve, 80))
      const [down, up] = await counts()
      const repaired = network.recovered()
      const ok = repaired && up > publisher
      if (i % 10 === 0 || ok)
        console.log({
          publisherNacks: up - publisher,
          viewerNacks: down - viewer,
          repaired,
        })
      if (ok) break
      assert(i < 59)
    }
    await verify()
    assert.equal((await counts())[0], viewer)
    console.log('Publisher retransmitted VP8 without viewer NACK')
  }
  stage = 'restart'
  const page = ends[0].page
  const offer = await page.evaluate(async () => {
    window.selected = async () => {
      const stats = await pc.getStats()
      const transport = [...stats.values()].find(
        (s) => s.selectedCandidatePairId,
      )
      return transport && stats.get(transport.selectedCandidatePairId)
    }
    window.oldPair = (await selected()).id
    const next = await pc.createOffer({ iceRestart: true })
    await pc.setLocalDescription(next)
    return { type: next.type, sdp: next.sdp }
  })
  server.stdin.write('R')
  await negotiate({ page, offer })
  stage = 'new candidate pair'
  await page.waitForFunction(
    async () => {
      const pair = await selected()
      return (
        pair &&
        pair.id !== oldPair &&
        pair.state === 'succeeded' &&
        pair.bytesSent > 0
      )
    },
    null,
    { timeout: 8000 },
  )
  server.stdin.write('C')
  stage = 'media after restart'
  await verify()
  stage = 'close'
  server.stdin.end(network ? 'N' : '1')
  assert.equal((await finished)[0], 0)
  await Promise.all(
    ends.map(({ page }) =>
      page.evaluate(async () => {
        clearInterval(window.animation)
        for (const sender of pc.getSenders()) sender.track?.stop()
        pc.close()
        await audio.close()
      }),
    ),
  )
  console.log(
    'Two-way Opus and VP8 before and after ICE restart, both Rust ports reusable',
  )
} catch {
  console.error('Pair failed during', stage)
  process.exitCode = 1
} finally {
  network?.close()
  if (server?.exitCode === null) server.kill()
  await Promise.all(browsers.map((b) => b.close()))
}
