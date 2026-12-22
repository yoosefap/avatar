import assert from 'node:assert/strict'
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
async function route(p, value) {
  await p.waitForFunction(
    (v) => document.querySelector('#route').textContent === v,
    value,
  )
}
async function direct(pair) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const prev = await Promise.all(pair.map(stats))
    await wait(600)
    const next = await Promise.all(pair.map(stats))
    if (attempt % 6 === 0) console.log('P2P', next)
    if (
      next.every(
        (rows, i) =>
          rows.length === 1 &&
          rows[0].state === 'connected' &&
          rows[0].packets > prev[i][0]?.packets &&
          rows[0].a > prev[i][0]?.a &&
          rows[0].v > prev[i][0]?.v &&
          rows[0].out > prev[i][0]?.out,
      )
    )
      return
  }
  throw Error('missing bidirectional P2P media')
}
const ingress = async () =>
  Number((await metrics()).match(/rtc_ingress_packets_total (\d+)/)[1])
try {
  console.log(b.version())
  for (const mode of ['p2p', 'auto']) {
    const before = await ingress()
    const automatic = mode === 'auto'
    const a = await join(
      'A',
      base,
      false,
      automatic ? null : mode,
      false,
      automatic,
    )
    const g = await join('B', a.url())
    await direct([a, g])
    for (const p of [a, g])
      assert.equal(
        await p.evaluate(() =>
          peers[0]
            .getReceivers()
            .find((r) => r.track.kind === 'audio')
            .getParameters()
            .codecs[0].mimeType.toLowerCase(),
        ),
        automatic ? 'audio/red' : 'audio/opus',
      )
    assert.equal(await ingress(), before)
    await route(a, 'P2P')
    console.log(mode, 'direct without SFU ingress OK')
    if (mode === 'p2p') {
      // Even knowing the invitation and a public participant ID cannot resume a session.
      assert.equal(
        await a.evaluate(async () => {
          const current = signal
          const probe = new WebSocket(current.url)
          window.signal = current
          const reply = new Promise((resolve, reject) => {
            probe.onmessage = ({ data }) => resolve(JSON.parse(data).code)
            probe.onclose = () => reject(Error('resume check closed'))
          })
          probe.onopen = () =>
            probe.send(
              JSON.stringify({
                v: 1,
                room: location.hash.slice(1),
                resume: member,
              }),
            )
          return reply
        }),
        'resume_expired',
      )
      await a.click('#lock')
      await a.getByText('Unlock', { exact: true }).waitFor()
      await handover(g)
      await direct([a, g])
      assert.match(await metrics(), /rtc_session_resumes_total 1\b/)
      await wait(2600)
      await handover(a, false)
      await direct([a, g])
      // The socket looks open after a move but its probe does not arrive.
      await a.evaluate(() => {
        const original = signal.send.bind(signal)
        signal.send = (data) => {
          if (JSON.parse(data).op !== 'probe') original(data)
        }
        window.resumed = null
        window.dispatchEvent(new Event('online'))
      })
      await a.waitForFunction(
        () => resumed === beforeId && peers[0] === beforeLinks[0],
      )
      await direct([a, g])
      assert.match(await metrics(), /rtc_session_resumes_total 2\b/)
      assert.equal(await ingress(), before)
      console.log('P2P session resume and ICE handover OK')
      await a.selectOption('#budget', '3')
      await g.waitForFunction(() => {
        const encoding = (kind) =>
          peers[0]
            .getSenders()
            .find((s) => s.track?.kind === kind)
            ?.getParameters().encodings[0]
        return (
          encoding('video')?.active === false &&
          encoding('audio')?.maxBitrate === 16000
        )
      })
      const prev = await stats(a)
      await wait(1200)
      assert((await stats(a))[0].packets > prev[0].packets)
      await a.selectOption('#budget', '0')
      await direct([a, g])
      console.log('P2P receiver limit and audio continuity OK')
      await a.close()
      await g.close()
      continue
    }
    await a.click('#share')
    await a.getByText('Stop sharing', { exact: true }).waitFor()
    await direct([a, g])
    const bad = await join('Failed', a.url(), false, 'sfu', true)
    await bad.waitForSelector('#call', { state: 'hidden' })
    await route(a, 'P2P')
    await direct([a, g])
    console.log('rollback OK')
    await bad.close()
    const at = performance.now()
    const third = await join('C', a.url())
    for (const p of [a, g, third]) await route(p, 'SFU')
    console.log(
      'SFU selected after third join',
      Math.round(performance.now() - at),
      'ms including browser startup',
    )
    await check([a, g, third], 3)
    assert((await ingress()) > before)
    for (const p of [a, g]) {
      assert(
        await p.evaluate(
          () =>
            peers[0].connectionState === 'closed' &&
            document.querySelectorAll('#grid video').length === 3,
        ),
      )
    }
    await a.click('#share')
    await check([a, g, third], 3)
    await third.click('#leave')
    await third.close()
    await check([a, g], 2)
    await route(a, 'SFU')
    await g.close()
    await a.close()
    console.log('one-way migration OK')
  }
  const d = await join('D', base, false, 'auto')
  const e = await join('E', d.url())
  await direct([d, e])
  for (const p of [d, e])
    await p.evaluate(() => {
      peers[0].createOffer = async () => {
        throw Error('restart unavailable')
      }
    })
  await d.evaluate(() => {
    const pc = peers[0]
    Object.defineProperty(pc, 'connectionState', {
      configurable: true,
      value: 'failed',
    })
    pc.dispatchEvent(new Event('connectionstatechange'))
    delete pc.connectionState
  })
  await route(d, 'SFU')
  await check([d, e], 2)
  console.log('direct failure fallback OK')
} finally {
  await b.close()
}
