import { chromium } from 'playwright-core'
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

// One synthetic publisher. Never print the signaling exchange or browser exceptions.
const browser = await chromium.launch({
  channel: process.env.BROWSER || 'chrome',
  args: [
    '--allow-loopback-in-peer-connection',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
  ],
})
let stage = 'capture'
const exe = 'avatar-webrtc-020' + (process.platform === 'win32' ? '.exe' : '')
const path = fileURLToPath(new URL('./target/debug/' + exe, import.meta.url))
const env = {
  ...process.env,
  PROBE_BIND: '127.0.0.1',
  PROBE_PORTS: undefined,
  PROBE_PUBLIC: undefined,
}
async function trial(mode) {
  let child
  stage = 'capture'
  const page = await browser.newPage()
  try {
    await page.route('**/*', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<title>Loopback</title>',
      }),
    )
    await page.goto('http://127.0.0.1/')
    const offer = await page.evaluate(async () => {
      const source = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: true,
      })
      const pc = (window.probe = new RTCPeerConnection({
        iceServers: [],
        bundlePolicy: 'max-bundle',
      }))
      pc.addTransceiver(source.getAudioTracks()[0], { direction: 'sendonly' })
      const video = pc.addTransceiver(source.getVideoTracks()[0], {
        direction: 'sendonly',
      })
      video.setCodecPreferences(
        RTCRtpSender.getCapabilities('video').codecs.filter(
          (c) => c.mimeType === 'video/VP8',
        ),
      )
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      return { type: offer.type, sdp: offer.sdp }
    })
    stage = 'answer'
    child = spawn(path, [], {
      env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 32000,
    })
    child.stdin.on('error', () => {})
    child.stderr.on('data', (data) => {
      for (const line of String(data).split('\n'))
        if (/^(Remote track|(?:Peer|ICE) [A-Za-z]+)$/.test(line))
          console.log(line)
    })
    const finished = once(child, 'close').catch(() => [1])
    const lines = createInterface({ input: child.stdout })[
      Symbol.asyncIterator
    ]()
    async function answerOffer(description) {
      child.stdin.write(JSON.stringify(description) + '\n')
      const { value } = await lines.next()
      assert(value && value.length < 48000)
      const answer = JSON.parse(value)
      stage = 'loopback policy'
      const candidates = answer.sdp
        .split(/\r?\n/)
        .filter((l) => l.startsWith('a=candidate:'))
      assert(
        candidates.length &&
          candidates.every((l) => l.split(' ')[4] === '127.0.0.1'),
      )
      assert(answer.sdp.includes('a=ice-lite'))
      stage = 'apply answer'
      await page.evaluate(
        (answer) => window.probe.setRemoteDescription(answer),
        answer,
      )
    }
    await answerOffer(offer)
    stage = 'initial packets'
    assert.equal((await lines.next()).value, 'received')
    if (mode === 'bad-restart') {
      stage = 'reject invalid restart'
      child.stdin.end('{}\n')
      assert.equal((await finished)[0], 2)
      return
    }
    stage = 'restart offer'
    const restart = await page.evaluate(async () => {
      const pc = window.probe
      window.pair = async () => {
        const stats = await pc.getStats()
        const transport = [...stats.values()].find(
          (s) => s.selectedCandidatePairId,
        )
        return transport && stats.get(transport.selectedCandidatePairId)
      }
      window.initialPair = (await window.pair()).id
      const previous = pc.localDescription.sdp.match(/^a=ice-ufrag:(.+)/m)[1]
      const next = await pc.createOffer({ iceRestart: true })
      if (previous === next.sdp.match(/^a=ice-ufrag:(.+)/m)[1])
        throw Error('ICE generation unchanged')
      await pc.setLocalDescription(next)
      return { type: next.type, sdp: next.sdp }
    })
    stage = 'restart answer'
    await answerOffer(restart)
    if (mode === 'cancel') {
      stage = 'cancel before restart confirmation'
      child.stdin.end()
      assert.equal((await finished)[0], 2)
      return
    }
    stage = 'new ICE pair'
    await page.waitForFunction(
      async () => {
        const pair = await window.pair()
        return (
          pair &&
          pair.id !== window.initialPair &&
          pair.state === 'succeeded' &&
          pair.bytesSent > 0 &&
          window.probe.connectionState === 'connected'
        )
      },
      null,
      { timeout: 8000 },
    )
    child.stdin.end('1')
    stage = 'RTP and teardown'
    const [code] = await finished
    assert.equal(code, 0)
    await page.evaluate(() => window.probe.close())
    console.log(
      'Browser to webrtc 0.20 loopback ICE-lite, 30 RTP packets per track before and after ICE restart, shutdown OK',
    )
  } finally {
    if (child?.exitCode === null) child.kill()
    await page.close()
  }
}
try {
  stage = 'invalid input and teardown'
  for (const input of ['{}', 'x'.repeat(48000)]) {
    const invalid = spawnSync(path, {
      env,
      input,
      windowsHide: true,
      timeout: 10000,
    })
    assert.equal(invalid.status, 2)
    assert.equal(invalid.stdout.length, 0)
  }
  await trial('bad-restart')
  await trial('cancel')
  console.log('Invalid restart and cancellation closed cleanly')
  await trial('resume')
} catch {
  console.error('Probe failed during', stage)
  process.exitCode = 1
} finally {
  await browser.close()
}
