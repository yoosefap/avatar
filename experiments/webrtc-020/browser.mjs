import { chromium } from 'playwright-core'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

// One synthetic audio sender. Never print the signaling exchange or browser exceptions.
const browser = await chromium.launch({
  channel: process.env.BROWSER || 'chrome',
  args: [
    '--allow-loopback-in-peer-connection',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
  ],
})
let child
let stage = 'capture'
try {
  const page = await browser.newPage()
  await page.route('**/*', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Loopback</title>',
    }),
  )
  await page.goto('http://127.0.0.1/')
  const offer = await page.evaluate(async () => {
    const source = await navigator.mediaDevices.getUserMedia({ audio: true })
    const pc = (window.probe = new RTCPeerConnection({ iceServers: [] }))
    pc.addTransceiver(source.getAudioTracks()[0], { direction: 'sendonly' })
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    return { type: offer.type, sdp: offer.sdp }
  })
  stage = 'answer'
  const exe = 'avatar-webrtc-020' + (process.platform === 'win32' ? '.exe' : '')
  const path = fileURLToPath(new URL('./target/debug/' + exe, import.meta.url))
  stage = 'invalid input and teardown'
  for (const input of ['{}', 'x'.repeat(48000)]) {
    const invalid = spawnSync(path, {
      input,
      windowsHide: true,
      timeout: 10000,
    })
    assert.equal(invalid.status, 2)
    assert.equal(invalid.stdout.length, 0)
  }
  stage = 'answer'
  child = spawn(path, [], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 24000,
  })
  child.stdin.on('error', () => {})
  child.stderr.on('data', (data) => {
    for (const line of String(data).split('\n'))
      if (/^(Remote track|(?:Peer|ICE) [A-Za-z]+)$/.test(line))
        console.log(line)
  })
  const finished = once(child, 'close').catch(() => [1])
  child.stdin.end(JSON.stringify(offer))
  let text = ''
  for await (const chunk of child.stdout) {
    text += chunk
    assert(text.length < 48000)
    if (text.endsWith('\n')) break
  }
  const answer = JSON.parse(text)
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
  stage = 'RTP and teardown'
  const [code] = await finished
  assert.equal(code, 0)
  await page.evaluate(() => window.probe.close())
  console.log(
    'Browser to webrtc 0.20 loopback ICE-lite, 30 RTP packets and shutdown OK',
  )
} catch {
  console.error('Probe failed during', stage)
  process.exitCode = 1
} finally {
  if (child?.exitCode === null) child.kill()
  await browser.close()
}
