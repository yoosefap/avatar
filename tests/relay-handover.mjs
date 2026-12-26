import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'

// Never print the SDP, selected addresses, candidate identifiers or credentials.
async function inspect(page) {
  return page.evaluate(async () => {
    const active = peers.filter((pc) => pc.connectionState !== 'closed')
    if (active.length !== 1) return null
    const pc = active[0]
    if (pc.getConfiguration().iceTransportPolicy !== 'relay')
      throw Error('relay policy required')
    const stats = await pc.getStats()
    let audio = 0,
      emitted = 0,
      video = 0,
      via
    for (const s of stats.values()) {
      if (s.type === 'inbound-rtp') {
        if (s.kind === 'audio') {
          audio += s.packetsReceived
          emitted += s.jitterBufferEmittedCount || 0
        }
        if (s.kind === 'video') video += s.framesDecoded || 0
      }
      if (s.type === 'transport' && s.selectedCandidatePairId) {
        const pair = stats.get(s.selectedCandidatePairId)
        const local = stats.get(pair.localCandidateId)
        if (
          local?.candidateType !== 'relay' ||
          stats.get(pair.remoteCandidateId)?.candidateType !== 'relay'
        )
          throw Error('expected two relay candidates')
        via = local.relayProtocol || 'unknown'
      }
    }
    return via && pc.connectionState === 'connected'
      ? { audio, emitted, video, via }
      : null
  })
}
async function increasing(pair, protocol) {
  let prev = []
  const start = performance.now()
  do {
    await wait(750)
    const next = await Promise.all(pair.map(inspect))
    if (
      next.every(
        (s, i) =>
          s &&
          s.audio > prev[i]?.audio &&
          s.emitted > prev[i]?.emitted &&
          s.video > prev[i]?.video,
      )
    ) {
      if (protocol)
        assert(
          next.every((s) => s.via === protocol),
          'unexpected TURN transport',
        )
      return next
    }
    prev = next
  } while (performance.now() - start < 25000)
  throw Error('two-way TURN media missing')
}
export async function relayHandover(a, b, protocol, breakPath) {
  const pair = [a, b]
  const start = performance.now()
  console.log(
    'selected relay on both endpoints',
    await increasing(pair, protocol),
  )
  // Sample the longest gap between observable counter advances on each endpoint.
  // Playout can continue briefly after the relay mappings disappear.
  const last = await Promise.all(pair.map(inspect))
  assert(last.every(Boolean))
  const fields = ['audio', 'emitted', 'video']
  const cut = performance.now()
  const clocks = pair.map(() => fields.map(() => cut))
  const gaps = pair.map(() => fields.map(() => 0))
  if (breakPath)
    assert(breakPath() >= 2, 'expected at least two active UDP mappings')
  await b.evaluate(() => {
    window.prior = peers[0]
    window.priorIce = prior.localDescription.sdp.match(/a=ice-ufrag:(.+)/)[1]
    window.resumed = null
    window.priorId = member
    signal.close()
  })
  const observed = pair.map(() => new Set())
  while (performance.now() - cut < 12000) {
    await wait(40)
    const sample = await Promise.all(pair.map(inspect))
    const now = performance.now()
    sample.forEach((s, i) => {
      if (!s || !last[i]) return
      fields.forEach((field, k) => {
        if (s[field] <= last[i][field]) return
        gaps[i][k] = Math.max(gaps[i][k], Math.round(now - clocks[i][k]))
        clocks[i][k] = now
        if (now - cut > 1500) observed[i].add(field)
      })
      last[i] = s
    })
    if (observed.every((s) => s.size === fields.length)) break
  }
  if (observed.every((s) => s.size === fields.length))
    console.log('Longest observed receive, playout and decode gaps (ms)', gaps)
  else console.log('Incomplete 12-second gap sample')
  await b.waitForFunction(
    () =>
      resumed === priorId &&
      prior.connectionState === 'connected' &&
      prior.signalingState === 'stable' &&
      prior.localDescription.sdp.match(/a=ice-ufrag:(.+)/)[1] !== priorIce,
  )
  const after = await increasing(pair, protocol)
  console.log(
    'Time to verify initial media / recovered media (ms)',
    Math.round(cut - start),
    Math.round(performance.now() - cut),
  )
  assert(await b.evaluate(() => peers.length === 1 && peers[0] === prior))
  console.log('same session and media after relay ICE restart', after)
}
