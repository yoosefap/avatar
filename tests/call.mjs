import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  b,
  base,
  metrics,
  join,
  stats,
  check,
  wait,
  handover,
} from './browser.mjs'
try {
  console.log(b.version())
  const lobby = await b.newPage({ viewport: { width: 1180, height: 760 } })
  await lobby.goto(base)
  await lobby.screenshot({ path: '.lab/home.png' })
  await lobby.setViewportSize({ width: 375, height: 720 })
  await lobby.screenshot({ path: '.lab/mobile.png', fullPage: true })
  assert(
    await lobby.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
  await lobby.close()
  const a = await join('A')
  // Hold back presentation of the first remote frame while RTP is flowing.
  await a.evaluate(() => {
    const native = HTMLVideoElement.prototype.requestVideoFrameCallback
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (callback) {
      if (this.muted) return native.call(this, callback)
      window.reveal = () => {
        HTMLVideoElement.prototype.requestVideoFrameCallback = native
        native.call(this, callback)
      }
      return 0
    }
  })
  const guest = await join('B', a.url())
  await check([a, guest], 2)
  await a.setViewportSize({ width: 1280, height: 720 })
  await a.evaluate(() => document.fonts.ready)
  const actions = a.locator('#members .memberActions').first()
  await actions.waitFor()
  assert(
    await actions.evaluate((group) => {
      const rect = group.closest('#members').getBoundingClientRect()
      const boxes = [...group.querySelectorAll('button')].map((btn) =>
        btn.getBoundingClientRect(),
      )
      return (
        boxes.length === 3 &&
        boxes.every(
          (b) =>
            b.top === boxes[0].top &&
            b.left >= rect.left - 1 &&
            b.right <= rect.right + 1 &&
            b.bottom <= rect.bottom + 1 &&
            b.top >= rect.top - 1,
        )
      )
    }),
    'all moderator actions must fit on one visible row',
  )
  await a.locator('aside').screenshot({ path: '.lab/panel12.png' })
  await a.waitForFunction(() => !!window.reveal)
  const pending = a.locator('.tile:not(:first-child) video')
  assert.equal(await pending.evaluate((v) => getComputedStyle(v).opacity), '0')
  await a.evaluate(() => window.reveal())
  await a.waitForFunction(
    () => document.querySelectorAll('.tile[data-frame="ready"]').length === 2,
  )
  await guest.click('#video')
  await a.waitForSelector('.tile[data-frame="off"]')
  await guest.click('#video')
  await a.waitForFunction(
    () => document.querySelectorAll('.tile[data-frame="ready"]').length === 2,
  )
  await guest.setViewportSize({ width: 375, height: 720 })
  assert(
    await guest.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
  await guest.setViewportSize({ width: 1280, height: 720 })
  console.log('Frame placeholder, camera off and presentation recovery OK')
  assert(await guest.locator('#record').isHidden())
  a.once('dialog', (d) => d.accept())
  await a.click('#record')
  await guest.waitForSelector('#acceptRecord')
  assert(await a.locator('header .live').isHidden())
  await guest.click('#acceptRecord')
  await guest.waitForSelector('header .live')
  await wait(2400)
  const download = a.waitForEvent('download')
  await guest.click('#denyRecord')
  const bytes = await readFile(await (await download).path())
  assert(bytes.length > 4096)
  assert(
    bytes.includes(Buffer.from('V_VP8')) &&
      bytes.includes(Buffer.from('A_OPUS')),
  )
  await guest.waitForSelector('header .live', { state: 'hidden' })
  console.log('Recording has VP8 and Opus tracks')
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
  await a.evaluate(
    (id) => {
      window.guestPaused = false
      signal.addEventListener('message', ({ data }) => {
        const event = JSON.parse(data)
        if (event.op === 'video' && event.target === id)
          window.guestPaused = !event.on
      })
    },
    await guest.evaluate(() => member),
  )
  await a
    .locator('#members .row')
    .filter({ hasText: '✋ B' })
    .getByText('Audio only')
    .click()
  await a.waitForSelector('.tile[data-frame="off"]')
  // The tile hides optimistically. Wait for the SFU acknowledgement, then
  // allow frames already in the decoder to drain on the original B link.
  await a.waitForFunction(() => guestPaused)
  let previous = (await stats(a))[1]
  for (let i = 0; i < 8; i++) {
    await wait(250)
    const current = (await stats(a))[1]
    if (current.v === previous.v) break
    previous = current
  }
  const muted = await stats(a)
  await wait(1200)
  const now = await stats(a)
  assert(now[1].packets > muted[1].packets && now[1].a > muted[1].a)
  assert.equal(now[1].v, muted[1].v)
  assert(now[2].v > muted[2].v)
  assert.equal(await a.evaluate(() => peers.length), 3)
  await a.getByRole('button', { name: 'Video', exact: true }).click()
  await a.waitForFunction(() => !guestPaused)
  await check([a, guest, c], 3)
  await a
    .locator('#members .row')
    .filter({ hasText: '✋ B' })
    .getByText('Remove')
    .click()
  await guest.waitForSelector('#call', { state: 'hidden' })
  await check([a, c], 2)
  await handover(c)
  await check([a, c], 2)
  console.log('reconnection OK')
  await a.click('#leave')
  await c.click('#leave')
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
  assert.equal((await stats(student)).length, 1)
  await teacher.getByText('Allow', { exact: true }).click()
  await student.click('#audio')
  await student.click('#video')
  await check([teacher, student], 2)
  await teacher.evaluate(() => {
    window.oldSubscription = peers[1].localDescription.sdp
  })
  await student.evaluate(() => {
    window.oldUpload = peers.find((p) =>
      p.getTransceivers().some((t) => t.direction === 'sendonly'),
    ).localDescription.sdp
  })
  await teacher.getByText('Block', { exact: true }).click()
  await wait(1000)
  assert.equal((await stats(student)).length, 1)
  assert.equal((await stats(teacher)).length, 1)
  await student.evaluate(() => {
    signal.addEventListener('message', ({ data }) => {
      const m = JSON.parse(data)
      if (m.op === 'error' && m.request === 9002) window.denied = m.code
    })
    signal.send(
      JSON.stringify({
        op: 'offer',
        target: 'self',
        request: 9002,
        video: true,
        sdp: window.oldUpload,
      }),
    )
    delete window.oldUpload
  })
  await student.waitForFunction(() => window.denied === 'negotiation')
  // Replay a previously valid offer after the grant is revoked. The server
  // must reject it even if the subscriber ignores its roster.
  await teacher.evaluate(
    (target) => {
      signal.addEventListener('message', ({ data }) => {
        const m = JSON.parse(data)
        if (m.op === 'error' && m.request === 9001) window.denied = m.code
      })
      signal.send(
        JSON.stringify({
          op: 'offer',
          target,
          request: 9001,
          video: true,
          sdp: window.oldSubscription,
        }),
      )
      delete window.oldSubscription
    },
    await student.evaluate(() => member),
  )
  await teacher.waitForFunction(() => window.denied === 'negotiation')
  assert.match(await metrics(), /rtc_sfu_links 2\b/)
  console.log('classroom gate OK')
  await teacher.click('#share')
  await teacher.getByText('Stop sharing', { exact: true }).waitFor()
  await wait(1400)
  const first = (await stats(student))[0].v
  await wait(1200)
  assert((await stats(student))[0].v > first)
  await teacher.click('#share')
  console.log('screen OK')
  await teacher.getByText('Allow', { exact: true }).click()
  await student.click('#audio')
  await student.click('#video')
  await check([teacher, student], 2)
  teacher.once('dialog', (d) => d.accept())
  await teacher.click('#end')
  await student.waitForSelector('#call', { state: 'hidden' })
  await teacher.waitForSelector('#call', { state: 'hidden' })
  console.log('end OK')
} finally {
  await b.close()
}
