import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
const base = process.env.AVATAR_TEST_BASE
const b = await chromium.launch({
  channel: process.env.BROWSER || 'chrome',
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--auto-select-desktop-capture-source=Entire screen',
    '--autoplay-policy=no-user-gesture-required',
  ],
})
const metrics = async () => await (await fetch(base + '/metrics')).text()
async function join(name, url = base, lesson = false) {
  const p = await b.newPage()
  p.setDefaultTimeout(20000)
  p.on('pageerror', (e) => console.error(name, e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') console.error(name, m.text().slice(0, 130))
  })
  await p.addInitScript(() => {
    window.peers = []
    const Socket = window.WebSocket
    window.WebSocket = class extends Socket {
      constructor(...a) {
        super(...a)
        window.signal = this
      }
    }
    const Native = window.RTCPeerConnection
    window.RTCPeerConnection = class extends Native {
      constructor(...a) {
        super(...a)
        peers.push(this)
      }
    }
    localStorage.lang = 'en'
  })
  await p.goto(url)
  await p.fill('#name', name)
  if (lesson) await p.click('#classroom')
  await p.click('#enter')
  await p.waitForSelector('#call:visible')
  return p
}
async function stats(p) {
  return p.evaluate(async () =>
    Promise.all(
      peers
        .filter((pc) => pc.connectionState !== 'closed')
        .map(async (pc) => {
          let v = 0,
            a = 0,
            out = 0,
            packets = 0,
            concealed = 0
          for (const s of (await pc.getStats()).values()) {
            if (s.type === 'inbound-rtp') {
              v += s.framesDecoded || 0
              a += s.totalSamplesReceived || 0
              if (s.kind === 'audio') {
                packets += s.packetsReceived
                concealed += s.concealedSamples || 0
              }
            }
            if (s.type === 'outbound-rtp') out += s.packetsSent || 0
          }
          return { state: pc.connectionState, v, a, out, packets, concealed }
        }),
    ),
  )
}
async function check(pages, n) {
  for (let i = 0; i < 60; i++) {
    const before = await Promise.all(pages.map(stats))
    await wait(550)
    const after = await Promise.all(pages.map(stats))
    if (i % 12 === 0) console.log(JSON.stringify(after))
    if (
      after.every(
        (rows, j) =>
          rows.length === n &&
          rows[0].out > 0 &&
          rows
            .slice(1)
            .every(
              (s, k) =>
                s.packets > (before[j][k + 1]?.packets ?? Infinity) &&
                s.v > (before[j][k + 1]?.v ?? Infinity) &&
                s.a > (before[j][k + 1]?.a ?? Infinity),
            ),
      )
    ) {
      console.log('verified', JSON.stringify(after))
      return
    }
  }
  throw Error('media timeout')
}
try {
  console.log(b.version())
  const lobby = await b.newPage({ viewport: { width: 1180, height: 760 } })
  await lobby.goto(base)
  await lobby.screenshot({ path: '.lab/home.png' })
  await lobby.setViewportSize({ width: 375, height: 720 })
  assert(
    await lobby.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
  await lobby.close()
  const a = await join('A')
  const guest = await join('B', a.url())
  await check([a, guest], 2)
  // Trigger the failure handler once. Both browsers and the SFU still do real ICE.
  await guest.evaluate(() => {
    const pc = peers[0]
    window.oldIce = pc.localDescription.sdp.match(/a=ice-ufrag:(.+)/)[1]
    Object.defineProperty(pc, 'connectionState', {
      configurable: true,
      value: 'failed',
    })
    pc.dispatchEvent(new Event('connectionstatechange'))
    setTimeout(() => delete pc.connectionState, 300)
  })
  await guest.waitForFunction(
    () =>
      peers[0].localDescription.sdp.match(/a=ice-ufrag:(.+)/)[1] !== oldIce &&
      peers[0].signalingState === 'stable' &&
      peers[0].connectionState === 'connected',
  )
  await wait(1500)
  await check([a, guest], 2)
  assert.equal(await guest.evaluate(() => peers.length), 2)
  console.log('ICE restart OK')
  const encoding = () =>
    peers[0]
      .getSenders()
      .find((s) => s.track?.kind === 'video')
      .getParameters().encodings[0]
  await a.selectOption('#budget', '2')
  await a.waitForFunction(
    () =>
      peers[0]
        .getSenders()
        .find((s) => s.track?.kind === 'video')
        .getParameters().encodings[0].maxBitrate === 165000,
  )
  assert.equal((await a.evaluate(encoding)).maxFramerate, 10)
  await a.selectOption('#budget', '3')
  await a.waitForFunction(
    () =>
      !peers[0]
        .getSenders()
        .find((s) => s.track?.kind === 'video')
        .getParameters().encodings[0].active,
  )
  const audioBefore = (await stats(a))[1].packets
  await wait(800)
  assert((await stats(a))[1].packets > audioBefore)
  await a.selectOption('#budget', '0')
  await check([a, guest], 2)
  console.log('rate limits and audio priority OK')
  const c = await join('C', a.url())
  await check([a, guest, c], 3)
  await a.screenshot({ path: '.lab/call.png' })
  console.log(await metrics())
  await guest.fill('#text', 'hello <b>safe</b>')
  await guest.press('#text', 'Enter')
  await a.getByText('hello <b>safe</b>').waitFor()
  await guest.click('#hand')
  await a.getByText('✋ B', { exact: true }).first().waitFor()
  await a
    .locator('#members .row')
    .filter({ hasText: '✋ B' })
    .getByText('Audio only')
    .click()
  await wait(2000)
  assert((await stats(a)).some((s) => s.a > 0 && !s.v))
  await a.getByRole('button', { name: 'Video', exact: true }).click()
  await check([a, guest, c], 3)
  await a
    .locator('#members .row')
    .filter({ hasText: '✋ B' })
    .getByText('Remove')
    .click()
  await guest.waitForSelector('#call', { state: 'hidden' })
  await check([a, c], 2)
  await c.evaluate(() => signal.close())
  await c.waitForFunction(
    () =>
      peers.length >= 5 &&
      peers.filter((p) => p.connectionState === 'connected').length === 2,
  )
  await check([a, c], 2)
  console.log('reconnection OK')
  await a.close()
  await c.close()
  await wait(1000)
  assert.match(await metrics(), /rtc_members 0/)
  console.log('cleanup OK')
  const teacher = await join('Teacher', base, true)
  const student = await join('Learner', teacher.url())
  await student.getByRole('button', { name: 'Unmute', exact: true }).waitFor()
  await wait(1200)
  assert((await stats(teacher)).every((s) => !s.v && !s.a))
  await teacher.getByText('Allow', { exact: true }).click()
  await student.click('#audio')
  await student.click('#video')
  await check([teacher, student], 2)
  await teacher.getByText('Block', { exact: true }).click()
  await wait(1000)
  // Keep sending after revocation to check enforcement independently of UI controls.
  await student.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true,
    })
    const pc = peers.find(
      (p) =>
        p.getTransceivers().some((t) => t.direction === 'sendonly') &&
        p.connectionState === 'connected',
    )
    for (const tr of pc.getTransceivers())
      await tr.sender.replaceTrack(
        stream.getTracks().find((t) => t.kind === tr.receiver.track.kind),
      )
  })
  await wait(600)
  const sent = (await stats(student))[0].out
  const prev = await stats(teacher)
  await wait(1000)
  const next = await stats(teacher)
  assert((await stats(student))[0].out > sent)
  assert.equal(prev[1].v, next[1].v)
  console.log('blocked', prev[1], next[1])
  assert.equal(prev[1].packets, next[1].packets)
  console.log('classroom gate OK')
  await teacher.click('#share')
  await teacher.getByText('Stop sharing', { exact: true }).waitFor()
  await wait(1400)
  const first = (await stats(student))[1].v
  await wait(1200)
  assert((await stats(student))[1].v > first)
  await teacher.click('#share')
  console.log('screen OK')
  teacher.once('dialog', (d) => d.accept())
  await teacher.click('#end')
  await student.waitForSelector('#call', { state: 'hidden' })
  await teacher.waitForSelector('#call', { state: 'hidden' })
  console.log('end OK')
} finally {
  await b.close()
}
