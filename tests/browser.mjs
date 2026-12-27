import { observe } from './observe.mjs'
import { chromium } from 'playwright-core'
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
async function join(
  name,
  url = base,
  lesson = false,
  mode = 'sfu',
  rejectStage = false,
  protectAudio = false,
) {
  const p = await b.newPage()
  p.setDefaultTimeout(20000)
  p.on('pageerror', (e) => console.error(name, e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') console.error(name, m.text().slice(0, 130))
  })
  await p.addInitScript(observe)
  if (rejectStage)
    await p.addInitScript(() => {
      const Native = window.RTCPeerConnection
      window.RTCPeerConnection = class extends Native {
        async createOffer() {
          await new Promise((r) => setTimeout(r, 1100))
          throw Error('intentional migration failure')
        }
      }
    })
  await p.goto(url)
  if (url === base && mode) await p.selectOption('#topology', mode)
  if (protectAudio) await p.check('#protectedAudio')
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
          return {
            state: pc.connectionState,
            v,
            a,
            out,
            packets,
            concealed,
            paused: pausedPeer(pc),
          }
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
          rows.every((s) => s.state === 'connected') &&
          rows.filter((s) => s.out > 0).length === 1 &&
          rows.filter(
            (s, k) =>
              s.packets > (before[j][k]?.packets ?? Infinity) &&
              s.v > (before[j][k]?.v ?? Infinity) &&
              s.a > (before[j][k]?.a ?? Infinity),
          ).length ===
            n - 1,
      )
    ) {
      console.log('verified', JSON.stringify(after))
      return
    }
  }
  throw Error('media timeout')
}
async function handover(p, drop = true) {
  await p.evaluate((disconnect) => {
    window.beforeId = member
    window.beforeLinks = peers.filter(
      (pc) => pc.connectionState === 'connected',
    )
    window.beforeIce = beforeLinks.map(
      (pc) => pc.localDescription.sdp.match(/a=ice-ufrag:(.+)/)[1],
    )
    window.resumed = null
    if (disconnect) signal.close()
    else {
      window.dispatchEvent(new Event('online'))
      document.dispatchEvent(new Event('visibilitychange'))
    }
  }, drop)
  await p.waitForFunction(
    (disconnect) =>
      (!disconnect || resumed === beforeId) &&
      beforeLinks.length > 0 &&
      beforeLinks.every(
        (pc, i) =>
          pc.signalingState === 'stable' &&
          pc.connectionState === 'connected' &&
          pc.localDescription.sdp.match(/a=ice-ufrag:(.+)/)[1] !== beforeIce[i],
      ),
    drop,
  )
}
export { b, base, metrics, join, stats, check, wait, handover }
