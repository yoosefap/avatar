// Only direct peers can negotiate redundant Opus. Retain the native codec
// list so an endpoint without RED can answer with plain Opus.
export function preferRed(transceiver, api = globalThis) {
  try {
    const codecs = api.RTCRtpReceiver.getCapabilities('audio').codecs
    const send = api.RTCRtpSender.getCapabilities('audio').codecs
    const red = (c) =>
      c.mimeType.toLowerCase() === 'audio/red' && c.clockRate === 48000
    const opus = (c) => c.mimeType.toLowerCase() === 'audio/opus'
    if (![codecs, send].every((list) => list.some(red) && list.some(opus)))
      return false
    transceiver.setCodecPreferences([
      ...codecs.filter(red),
      ...codecs.filter((c) => !red(c)),
    ])
    return true
  } catch {
    return false
  }
}

// One deterministic offerer avoids glare. Each SDP includes gathered candidates.
export function directLink({
  protectAudio,
  ice,
  uid,
  target,
  source,
  deliver,
  send,
  failed,
  connected,
  interrupted,
}) {
  const pc = new RTCPeerConnection({ ...ice, bundlePolicy: 'max-bundle' })
  const link = { pc, target, stream: new MediaStream(), senders: {} }
  let closed = false,
    recovering = false,
    disconnectTimer,
    lastRestart = -Infinity
  const relay = ice.iceTransportPolicy === 'relay'
  const urls = (ice.iceServers || [])
    .flatMap((server) => server.urls)
    .filter((url) => /^turns?:/i.test(url))
  const singleUdp =
    relay && urls.length === 1 && /[?]transport=udp$/i.test(urls[0])
  let endGathering,
    generation = 0
  const timeout = relay ? 24000 : 15000
  let deadline = setTimeout(failed, timeout)
  pc.onicecandidateerror = ({ errorCode }) => {
    if (errorCode === 486) link.quota = true
  }
  link.close = () => {
    closed = true
    endGathering?.()
    clearTimeout(disconnectTimer)
    clearTimeout(deadline)
    pc.close()
  }
  pc.onconnectionstatechange = () => {
    if (closed) return
    if (pc.connectionState === 'connected') {
      clearTimeout(disconnectTimer)
      recovering = false
      clearTimeout(deadline)
      connected()
    }
    if (['failed', 'disconnected'].includes(pc.connectionState)) interrupted()
    if (pc.connectionState === 'failed' && !recovering) link.restart()
    if (pc.connectionState === 'disconnected') {
      clearTimeout(disconnectTimer)
      disconnectTimer = setTimeout(() => link.restart(), 1800)
    }
  }
  pc.ontrack = ({ track }) => {
    if (closed) return
    link.stream.addTrack(track)
    deliver(link.stream)
  }
  async function publish(answer, restart = false) {
    const attempt = ++generation
    endGathering?.()
    for (const kind of restart ? [] : ['audio', 'video']) {
      const tr = answer
        ? pc.getTransceivers().find((t) => t.receiver.track.kind === kind)
        : pc.addTransceiver(kind)
      if (!tr) throw Error('Missing media slot')
      if (kind === 'audio' && protectAudio) link.preferRed = preferRed(tr)
      tr.direction = 'sendrecv'
      link.senders[kind] = tr.sender
      await tr.sender.replaceTrack(source(kind))
    }
    if (closed || attempt !== generation) return
    link.quota = false
    await pc.setLocalDescription(
      answer
        ? await pc.createAnswer()
        : await pc.createOffer({ iceRestart: restart }),
    )
    if (closed || attempt !== generation) return
    // On restart the old generation may still report "complete" for one task.
    // Let adjacent UDP candidates arrive together without waiting for
    // unreachable adapters. TCP and multi-URL setups need the full set.
    const gathered = () => {
      const description = pc.localDescription?.sdp
      return (
        description?.includes('a=candidate:') &&
        pc.iceGatheringState === 'complete'
      )
    }
    if (!gathered()) {
      await new Promise((resolve) => {
        const timer = setTimeout(done, relay ? 9000 : 5000)
        let settle
        function done() {
          clearTimeout(timer)
          clearTimeout(settle)
          pc.removeEventListener('icegatheringstatechange', check)
          pc.removeEventListener('icecandidate', check)
          if (endGathering === done) endGathering = null
          resolve()
        }
        function check() {
          if (gathered()) return done()
          if (
            singleUdp &&
            !settle &&
            /^a=candidate:.* typ relay\b/m.test(pc.localDescription?.sdp)
          )
            settle = setTimeout(done, restart ? 100 : 250)
          // On handover with STUN alone, an obsolete adapter may never finish.
          if (
            restart &&
            !relay &&
            !urls.length &&
            !settle &&
            /^a=candidate:.* typ srflx\b/m.test(pc.localDescription?.sdp)
          )
            settle = setTimeout(done, 400)
        }
        endGathering = done
        pc.addEventListener('icegatheringstatechange', check)
        pc.addEventListener('icecandidate', check)
        check()
      })
    }
    if (closed || attempt !== generation) return
    const { type, sdp } = pc.localDescription
    if (!sdp.includes('a=candidate:')) {
      // The old relay may still carry media while a new allocation is denied.
      if (restart && !answer && pc.signalingState === 'have-local-offer') {
        await pc.setLocalDescription({ type: 'rollback' })
        if (pc.connectionState === 'connected') {
          recovering = false
          clearTimeout(deadline)
          connected()
          return
        }
      }
      throw Error('No candidate')
    }
    send({ op: 'direct', target, kind: type, sdp })
  }
  function arm() {
    recovering = true
    clearTimeout(deadline)
    deadline = setTimeout(() => {
      recovering = false
      if (
        !closed &&
        (pc.connectionState !== 'connected' || pc.signalingState !== 'stable')
      )
        failed()
    }, timeout)
  }
  link.restart = async (resume = false, requested = false) => {
    if (closed || (!resume && !requested && !pc.remoteDescription)) return
    if (!resume && (recovering || performance.now() - lastRestart < 2500))
      return
    lastRestart = performance.now()
    arm()
    try {
      if (uid > target) send({ op: 'reice', target })
      else {
        if (pc.signalingState === 'have-local-offer' && (resume || requested)) {
          generation++
          endGathering?.()
          await pc.setLocalDescription({ type: 'rollback' })
        }
        if (pc.signalingState === 'stable')
          await publish(false, !!link.senders.audio)
      }
    } catch {
      if (!closed) failed()
    }
  }
  link.receive = async ({ kind, sdp }) => {
    if (
      closed ||
      (kind === 'answer' && pc.signalingState !== 'have-local-offer')
    )
      return
    const restart = !!pc.remoteDescription
    await pc.setRemoteDescription({ type: kind, sdp })
    if (kind === 'offer') await publish(true, restart)
    if (restart && pc.connectionState === 'connected') {
      recovering = false
      clearTimeout(deadline)
    }
  }
  if (uid < target)
    publish(false).catch(() => {
      if (!closed) failed()
    })
  return link
}
