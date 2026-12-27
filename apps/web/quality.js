// Normal sampling is every two seconds. Use shorter windows in audio priority.
export function classify({
  rtt = 0,
  loss = 0,
  jitter = 0,
  concealed = 0,
  available = Infinity,
}) {
  if (
    concealed >= 0.1 ||
    loss >= 0.09 ||
    rtt >= 0.85 ||
    jitter >= 0.15 ||
    available < 115000
  )
    return 3
  if (
    concealed >= 0.05 ||
    loss >= 0.045 ||
    rtt >= 0.48 ||
    jitter >= 0.09 ||
    available < 280000
  )
    return 2
  if (loss >= 0.02 || rtt >= 0.26 || jitter >= 0.05 || available < 550000)
    return 1
  return 0
}

export function nextLevel(link, sample) {
  // Give a newly selected path two windows at a moderate video rate.
  // Keep stricter limits and require fresh evidence before escalating.
  if (sample.moved) {
    link.streak = link.probe = 0
    link.settling = 2
  }
  let requested = classify(sample)
  link.level ??= 0
  // During a blackout the jitter buffer can conceal an entire window.
  // The missing packets are then reported as loss *after* traffic returns.
  // Do not count both observations toward switching video off.
  if (sample.starved) {
    link.cleanAudio = link.streak = link.probe = 0
    link.urgent = true
    link.level = Math.max(2, link.level)
    return link.level
  }
  // A capped encoder can hold the bandwidth estimate near its own ceiling.
  // Probe one level after four healthy windows. Keep WebRTC congestion
  // control active and never mask loss, jitter or RTT during a probe.
  const transport = classify({ ...sample, available: Infinity })
  if (link.probe > 0) {
    link.probe--
    requested = transport
    if (transport > 0) link.probe = 0
  } else if (link.level > 0 && requested === link.level && transport === 0) {
    requested = 0
  }
  const direction = Math.sign(requested - link.level)
  // Only shorten the first recovery step. Missing reports or a path
  // transition cannot count as evidence that audio has recovered.
  link.cleanAudio =
    link.level === 3 && !sample.moved && sample.freshAudio && requested <= 1
      ? (link.cleanAudio ?? 0) + 1
      : 0
  link.streak = direction === link.direction ? link.streak + 1 : 1
  link.direction = direction
  // An outage often appears as one very lossy window just as packets
  // return. Cut the rate now, but verify the next window before pausing.
  link.urgent = !!sample.severeAudio && direction > 0 && link.streak === 1
  if (link.urgent) {
    link.level = Math.max(2, link.level)
  } else if (direction > 0 && link.streak >= 2) {
    link.level = requested
    link.streak = 0
  } else if (direction < 0 && (link.streak >= 4 || link.cleanAudio >= 2)) {
    link.level--
    link.streak = 0
    if (classify(sample) > link.level) link.probe = 2
  }
  if (link.settling > 0) {
    link.settling--
    return Math.max(1, link.level)
  }
  return link.level
}

export function measure(link, stats, up) {
  const sample = { loss: 0, rtt: 0, jitter: 0, volume: 0, relay: false }
  const next = new Map()
  for (const s of stats.values()) {
    if (s.type !== 'transport' || !s.selectedCandidatePairId) continue
    if (link.pair && link.pair !== s.selectedCandidatePairId)
      sample.moved = true
    link.pair = s.selectedCandidatePairId
    break
  }
  let encoderLimit
  for (const s of stats.values()) {
    if (up && s.type === 'outbound-rtp' && s.kind === 'video')
      encoderLimit = s.qualityLimitationReason
    if (s.type === 'transport' && s.selectedCandidatePairId) {
      const pair = stats.get(s.selectedCandidatePairId)
      if (!pair) continue
      sample.relay = [pair.localCandidateId, pair.remoteCandidateId].some(
        (id) => stats.get(id)?.candidateType === 'relay',
      )
      sample.rtt = pair.currentRoundTripTime || 0
      if (up)
        sample.audioHeadroom =
          Number.isFinite(pair.currentRoundTripTime) &&
          pair.currentRoundTripTime < 0.26 &&
          pair.availableOutgoingBitrate >= 115000
      if (up && link.applied !== 3 && pair.availableOutgoingBitrate > 0)
        sample.available = pair.availableOutgoingBitrate
    }
    if (up && s.type === 'remote-inbound-rtp') {
      const previous = link.previous?.get(s.id)
      next.set(s.id, s)
      if (
        sample.moved ||
        (previous && s.timestamp != null && previous.timestamp === s.timestamp)
      )
        continue
      // A paused encoder can leave the last video loss report frozen indefinitely.
      if (s.kind === 'video' && link.applied === 3) continue
      if (
        s.kind === 'audio' &&
        s.timestamp > previous?.timestamp &&
        Number.isFinite(s.fractionLost)
      ) {
        sample.freshAudio = true
        sample.audioLoss = s.fractionLost
        sample.audioJitter = s.jitter
        sample.reportMs = s.timestamp - previous.timestamp
      }
      sample.loss = Math.max(sample.loss, s.fractionLost || 0)
      sample.jitter = Math.max(sample.jitter, s.jitter || 0)
    }
    if (!up && s.type === 'inbound-rtp') {
      sample.volume = Math.max(sample.volume, s.audioLevel || 0)
      const prev = link.previous?.get(s.id)
      next.set(s.id, s)
      if (!prev || sample.moved) continue
      const received = s.packetsReceived - prev.packetsReceived
      const lost = Math.max(0, s.packetsLost - prev.packetsLost)
      if (s.kind === 'video' && (link.paused || link.videoGap)) {
        // A paused forwarding gate skips sequence numbers intentionally.
        // Keep audio history and rebase video on its first live interval.
        if (!link.paused && received > 0) link.videoGap = false
        continue
      }
      if (s.kind === 'audio') {
        if (received >= 16) {
          sample.freshAudio = true
          sample.audioJitter = s.jitter
          if (Number.isFinite(lost)) sample.audioLoss = lost / (received + lost)
          const discarded = s.packetsDiscarded - prev.packetsDiscarded
          if (discarded >= 0) sample.discarded = discarded / received
        }
        const samples = s.totalSamplesReceived - prev.totalSamplesReceived
        const concealed = s.concealedSamples - prev.concealedSamples
        if (samples >= 8000 && concealed >= 0 && concealed <= samples)
          sample.concealed = concealed / samples
        if (
          sample.concealed >= 0.2 &&
          (received === 0 || s.timestamp - s.lastPacketReceivedTimestamp >= 500)
        )
          sample.starved = true
      }
      if (received >= 0 && received + lost >= 16) {
        sample.loss = Math.max(sample.loss, lost / (lost + received))
        sample.jitter = Math.max(sample.jitter, s.jitter || 0)
        // A short spike on video alone must not silence the camera.
        if (
          s.kind === 'audio' &&
          received + lost >= 32 &&
          (lost / (lost + received) >= 0.18 || sample.concealed >= 0.2)
        )
          sample.severeAudio = true
      }
    }
  }
  // An idle or CPU-limited encoder may send far below the link capacity.
  if (encoderLimit === 'none' || encoderLimit === 'cpu') delete sample.available
  link.previous = next
  return sample
}

// Receiver hints are local to one inbound audio stream. Video loss, a stale
// report or a new candidate pair cannot authorize a larger playout delay.
export function tunePlayout(link, sample) {
  let target = link.playout ?? null
  const receiver = link.pc.getReceivers().find((r) => r.track?.kind === 'audio')
  if (!receiver || !('jitterBufferTarget' in receiver)) return
  // RED receivers may count unused copies as discards, even on a clean
  // link. Only jitter or concealment should grow their playout budget.
  const redundant =
    link.preferRed &&
    receiver.getParameters().codecs[0]?.mimeType.toLowerCase() === 'audio/red'
  if (sample.moved) {
    link.cleanPlayout = 0
    target = null
  } else if (sample.starved || !sample.freshAudio) {
    link.cleanPlayout = 0
    return
  } else if (
    (!redundant && sample.discarded >= 0.02) ||
    sample.audioJitter >= 0.03
  ) {
    link.cleanPlayout = 0
    target = 80
  } else if (sample.audioLoss >= 0.045 || sample.concealed >= 0.05) {
    link.cleanPlayout = 0
    target = redundant && !(sample.concealed >= 0.05) ? 0 : 32
  } else if (target !== null) {
    // An effective target can itself stop discards. Wait for jitter to
    // subside as well, so the same late stream cannot toggle the hint.
    if (sample.audioJitter >= 0.02 || sample.audioLoss >= 0.02) {
      link.cleanPlayout = 0
      return
    }
    link.cleanPlayout = (link.cleanPlayout ?? 0) + 1
    if (link.cleanPlayout >= 3) target = null
  }
  if (target === (link.playout ?? null)) return
  try {
    receiver.jitterBufferTarget = target
    link.playout = target
  } catch {
    // Keep browser adaptation and the rest of the call running.
  }
}

// In a direct call the peer's RTCP reports describe our audio. With stable
// moderate loss even at 16 kbit/s, leave room for the Opus encoder to use
// in-band FEC. The browser still controls the actual rate and redundancy.
export function directAudioProbe(link, sample, now) {
  const active = !!link.repairUntil
  const loss = sample.audioLoss
  const moderate = sample.audioJitter < 0.03 && loss >= 0.09 && loss < 0.18
  const backOff =
    active && (now >= link.repairUntil || loss > link.repairLoss + 0.03)
  if (
    sample.moved ||
    !sample.audioHeadroom ||
    (sample.freshAudio && !moderate) ||
    backOff
  ) {
    if (active) link.repairAfter = now + 30000
    link.repairUntil = 0
    return
  }
  // Repeated snapshots of the same RTCP report cannot extend a probe.
  if (
    !sample.freshAudio ||
    !(sample.reportMs >= 1500 && sample.reportMs <= 8500)
  )
    return
  if (!active) {
    if (
      link.audioCap !== 16000 ||
      link.repairAfter > now ||
      !(now - link.audioCapSince >= sample.reportMs)
    )
      return
    link.repairLoss = loss
  }
  link.repairUntil = now + 8500
}

// The stats timer and a peer's receive_limit can arrive while setParameters
// is outstanding. Serialize encoder changes and keep only the latest budget.
export async function applyDirectBudget(link, manual, display) {
  const level = Math.max(
    manual,
    link.localLevel ?? 0,
    performance.now() < link.remoteUntil ? link.remoteLevel : 0,
  )
  link.pendingBudget = { level, display }
  if (link.applyingBudget) return level
  link.applyingBudget = true
  try {
    while (link.pendingBudget && link.pc.connectionState === 'connected') {
      const current = link.pendingBudget
      link.pendingBudget = null
      await applySender(link, current.level, current.display)
    }
  } finally {
    link.applyingBudget = false
  }
  return level
}

const standardClass = {
  maxBitrate: 540000,
  maxFramerate: 15,
  scaleResolutionDownBy: 1.5,
}
const largeClass = {
  maxBitrate: 360000,
  maxFramerate: 12,
  scaleResolutionDownBy: 2,
}
const fullClass = {
  maxBitrate: 280000,
  maxFramerate: 8,
  scaleResolutionDownBy: 2,
}

export function cameraBudget(seats) {
  if (seats > 36) return fullClass
  if (seats > 30) return largeClass
  return seats > 16 ? standardClass : null
}

export async function applySender(link, level, display, classSize = 0) {
  const audio = link.senders.audio
  if (level !== 3) link.repairUntil = 0
  // Preserve the negotiated audio transport. Cap Opus before reducing video.
  const audioFirst = link.repairUntil > performance.now() ? 24000 : 16000
  const cap = [48000, 40000, 24000, audioFirst][level]
  if (audio?.track && link.audioCap !== cap) {
    try {
      const params = audio.getParameters()
      if (params.encodings?.length) {
        params.encodings[0].maxBitrate = cap
        params.encodings[0].priority = 'high'
        await audio.setParameters(params)
        link.audioCap = cap
        link.audioCapSince = performance.now()
      }
    } catch {
      // Some engines do not allow audio overrides. Keep adapting video.
    }
  }
  const sender = link.senders.video
  if (!sender.track || sender.track.readyState !== 'live') return
  // A camera publication fans out to every listener. Preserve screen detail
  // and the stricter network limits, and restore the usual cap as seats leave.
  const budget = display ? null : cameraBudget(classSize)
  if (
    link.applied === level &&
    link.source === sender.track &&
    link.cameraBudget === budget
  )
    return
  const params = sender.getParameters()
  const enc = params.encodings?.[0]
  if (!enc) return
  const full = params.encodings.find((e) => e.rid === 'f') || enc
  full.active = level < 3
  full.maxBitrate = (
    display
      ? [1800000, 620000, 225000, 100000]
      : [900000, 420000, 165000, 90000]
  )[level]
  full.maxFramerate = (display ? [15, 9, 5, 3] : [24, 18, 10, 5])[level]
  full.scaleResolutionDownBy = (display ? [1, 1, 1.5, 2] : [1, 1.5, 2, 2])[
    level
  ]
  if (budget) {
    full.maxBitrate = Math.min(full.maxBitrate, budget.maxBitrate)
    full.maxFramerate = Math.min(full.maxFramerate, budget.maxFramerate)
    if (params.encodings.length === 1)
      full.scaleResolutionDownBy = Math.max(
        budget.scaleResolutionDownBy,
        full.scaleResolutionDownBy,
      )
  }
  const preview = params.encodings.find((e) => e.rid === 'q')
  if (preview && preview !== full) {
    preview.active = full.active
    preview.maxBitrate = Math.min(150000, Math.floor(full.maxBitrate * 0.25))
    full.maxBitrate -= preview.maxBitrate
    preview.maxFramerate = Math.min(full.maxFramerate, 12)
    preview.scaleResolutionDownBy = full.scaleResolutionDownBy * 2
  }
  await sender.setParameters(params)
  link.cameraBudget = budget
  link.applied = level
  link.source = sender.track
}
