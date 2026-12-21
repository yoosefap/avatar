// Only numeric deltas and temporary participant IDs leave the sampler.
export function fieldLog() {
  const rows = []
  let previous = new WeakMap()
  let network
  let resumes = 0
  return {
    resumed() {
      if (network) resumes++
    },
    start(label) {
      resumes = 0
      rows.length = 0
      previous = new WeakMap()
      network = label
    },
    stop() {
      network = null
    },
    record(self, state, links, level, rtt, loss) {
      if (!network || !state || !self || rows.length >= 450) return
      const others = Object.keys(state.members).filter((id) => id !== self)
      const now = Date.now()
      const row = {
        at: now,
        resumes,
        localRelay: 0,
        remoteRelay: 0,
        self,
        peer: others.length === 1 ? others[0] : null,
        route: state.route,
        level,
        rttMs: Math.round(rtt * 1000),
        lossPct: Math.round(loss * 10000) / 100,
        relay: 0,
        paths: links.length,
        audio: 0,
        audioLost: null,
        discarded: null,
        emitted: null,
        bufferDelayMs: null,
        pathChanges: 0,
        video: 0,
        upKbps: 0,
        jitterMs: 0,
        concealed: null,
        samples: null,
        freezeMs: null,
        baseline: false,
      }
      for (const [pc, stats] of links) {
        const prev = previous.get(pc)
        const elapsed = now - (prev?.at ?? now)
        const next = new Map()
        let pairId = prev?.pairId
        for (const s of stats.values()) {
          if (s.type === 'transport') {
            const pair = stats.get(s.selectedCandidatePairId)
            if (pair) {
              if (pairId && pairId !== s.selectedCandidatePairId)
                row.pathChanges++
              pairId = s.selectedCandidatePairId
            }
            if (
              pair &&
              stats.get(pair.localCandidateId)?.candidateType === 'relay'
            )
              row.localRelay++
            if (
              pair &&
              stats.get(pair.remoteCandidateId)?.candidateType === 'relay'
            )
              row.remoteRelay++
            if (
              pair &&
              [pair.localCandidateId, pair.remoteCandidateId].some(
                (id) => stats.get(id)?.candidateType === 'relay',
              )
            )
              row.relay++
          }
          if (!['inbound-rtp', 'outbound-rtp'].includes(s.type)) continue
          const old = prev?.streams.get(s.id)
          const counters = {}
          next.set(s.id, counters)
          const delta = (key, name, scale = 1) => {
            if (!Number.isFinite(s[key])) return
            counters[key] = s[key]
            if (
              !Number.isFinite(old?.[key]) ||
              s[key] < old[key] ||
              elapsed <= 0 ||
              elapsed > 6000
            ) {
              row.baseline = true
              return
            }
            row[name] =
              (row[name] ?? 0) + Math.round((s[key] - old[key]) * scale)
          }
          if (s.type === 'outbound-rtp')
            delta('bytesSent', 'upKbps', 8 / elapsed)
          else if (s.kind === 'audio') {
            delta('packetsReceived', 'audio')
            // Late arrivals can reduce cumulative loss. Keep the signed
            // correction and compute the ratio over the entire paired run.
            if (Number.isFinite(s.packetsLost)) {
              counters.packetsLost = s.packetsLost
              if (
                Number.isFinite(old?.packetsLost) &&
                s.packetsReceived >= old.packetsReceived &&
                elapsed > 0 &&
                elapsed <= 6000
              )
                row.audioLost =
                  (row.audioLost ?? 0) + s.packetsLost - old.packetsLost
            }
            delta('packetsDiscarded', 'discarded')
            delta('jitterBufferEmittedCount', 'emitted')
            delta('jitterBufferDelay', 'bufferDelayMs', 1000)
            delta('concealedSamples', 'concealed')
            delta('totalSamplesReceived', 'samples')
            row.jitterMs = Math.max(
              row.jitterMs,
              Math.round((s.jitter || 0) * 1000),
            )
          } else if (s.kind === 'video') {
            delta('framesDecoded', 'video')
            delta('totalFreezesDuration', 'freezeMs', 1000)
          }
        }
        previous.set(pc, { at: now, streams: next, pairId })
      }
      rows.push(row)
      return rows.length
    },
    report() {
      return { version: 1, network, rows: rows.slice() }
    },
  }
}
