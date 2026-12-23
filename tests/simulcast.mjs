import assert from 'node:assert/strict'
import { b, join, base, wait, metrics, handover } from './browser.mjs'

async function writeErrors(stage) {
  const counters = await metrics()
  const errors = Number(/^rtc_write_errors_total (\d+)$/m.exec(counters)?.[1])
  assert(Number.isSafeInteger(errors))
  console.log(stage, 'cumulative RTP write errors', errors)
  return errors
}

async function read(p) {
  return p.evaluate(async () => {
    let audio = 0,
      large = 0,
      small = 0
    const outbound = {}
    for (const pc of peers) {
      if (pc.connectionState !== 'connected') continue
      for (const s of (await pc.getStats()).values()) {
        if (s.type === 'inbound-rtp') {
          if (s.kind === 'audio') audio += s.jitterBufferEmittedCount || 0
          if (s.kind === 'video' && s.mid === '1') large += s.framesDecoded || 0
          if (s.kind === 'video' && s.mid === '2') small += s.framesDecoded || 0
        }
        if (s.type === 'outbound-rtp' && s.kind === 'video' && s.framesEncoded)
          outbound[s.rid] = s.frameWidth
      }
    }
    const width = Math.max(
      0,
      ...[...document.querySelectorAll('#grid video')]
        .filter((v) => !v.paused)
        .map((v) => v.videoWidth),
    )
    return { audio, large, small, width, outbound }
  })
}
try {
  const host = await join('Teacher', base, true)
  const a = await join('Low', host.url())
  const c = await join('Full', host.url())
  const snapshot = () => Promise.all([host, a, c].map(read))
  async function verify(low) {
    for (let i = 0; i < 30; i++) {
      const [, prev, other] = await snapshot()
      await wait(500)
      const [teacher, one, two] = await snapshot()
      const { q, f } = teacher.outbound
      if (
        q > 0 &&
        f > q &&
        one.width === (low ? q : f) &&
        two.width === f &&
        one.audio > prev.audio &&
        two.audio > other.audio &&
        two.large > other.large &&
        (low
          ? one.small > prev.small && one.large === prev.large
          : one.large > prev.large && one.small === prev.small)
      ) {
        console.log(
          'Displayed widths',
          one.width,
          two.width,
          'with audio output on both paths',
        )
        return
      }
    }
    console.log(await snapshot())
    assert.fail('Simulcast did not deliver the selected videos and audio')
  }
  await verify(false)
  assert.equal(await writeErrors('Initial'), 0)
  await a.selectOption('#budget', '2')
  await verify(true)
  assert.equal(await writeErrors('Low'), 0)
  // The browser can still report "connected" on the old ICE pair. Keep the
  // identifiers in the page and prove incoming traffic on a different pair.
  await a.evaluate(async () => {
    const pc = peers.find((p) =>
      p.getTransceivers().some((t) => t.currentDirection === 'recvonly'),
    )
    window.downstreamPair = async () => {
      const stats = await pc.getStats()
      const transport = [...stats.values()].find(
        (s) => s.selectedCandidatePairId,
      )
      return transport && stats.get(transport.selectedCandidatePairId)
    }
    window.beforePair = (await downstreamPair()).id
  })
  await handover(a)
  await writeErrors('Signaling resumed')
  await a.waitForFunction(async () => {
    const pair = await downstreamPair()
    return (
      pair &&
      pair.id !== beforePair &&
      pair.state === 'succeeded' &&
      pair.bytesReceived > 0
    )
  })
  await verify(true)
  const restart = await writeErrors('Media returned on new pair')
  assert.equal(restart, 0)
  console.log((await metrics()).match(/rtc_rtp_waiting_for_pair_total \d+/)[0])
  for (let i = 0; i < 3; i++) {
    await verify(true)
    assert.equal(await writeErrors('Stable playback'), restart)
  }
  await a.selectOption('#budget', '3')
  await wait(1500)
  const [, paused, full] = await snapshot()
  await wait(800)
  const [, still, moving] = await snapshot()
  assert.equal(still.large, paused.large)
  assert.equal(still.small, paused.small)
  assert(still.audio > paused.audio)
  assert(moving.large > full.large && moving.audio > full.audio)
  assert.equal(await writeErrors('Paused'), restart)
  await a.selectOption('#budget', '2')
  await verify(true)
  assert.equal(await writeErrors('Resumed'), restart)
  await a.selectOption('#budget', '0')
  await verify(false)
  assert.equal(await writeErrors('Full'), restart)
} finally {
  await b.close()
}
