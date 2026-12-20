// One deterministic offerer avoids glare. Each SDP includes gathered candidates.
export function directLink({
  ice,
  uid,
  target,
  source,
  deliver,
  send,
  failed,
  connected,
}) {
  const pc = new RTCPeerConnection({ ...ice, bundlePolicy: 'max-bundle' })
  const link = { pc, target, stream: new MediaStream(), senders: {} }
  let closed = false,
    recovering = false,
    disconnectTimer,
    lastRestart = -Infinity
  const relay = ice.iceTransportPolicy === 'relay'
  const timeout = relay ? 24000 : 15000
  let deadline = setTimeout(failed, timeout)
  pc.onicecandidateerror = ({ errorCode }) => {
    if (errorCode === 486) link.quota = true
  }
  link.close = () => {
    closed = true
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
    for (const kind of restart ? [] : ['audio', 'video']) {
      const tr = answer
        ? pc.getTransceivers().find((t) => t.receiver.track.kind === kind)
        : pc.addTransceiver(kind)
      if (!tr) throw Error('Missing media slot')
      tr.direction = 'sendrecv'
      link.senders[kind] = tr.sender
      await tr.sender.replaceTrack(source(kind))
    }
    link.quota = false
    await pc.setLocalDescription(
      answer
        ? await pc.createAnswer()
        : await pc.createOffer({ iceRestart: restart }),
    )
    // On restart the old generation may still report "complete" for one task.
    const gathered = () =>
      pc.iceGatheringState === 'complete' &&
      pc.localDescription?.sdp.includes('a=candidate:')
    if (!gathered()) {
      await new Promise((resolve) => {
        const timer = setTimeout(done, relay ? 9000 : 5000)
        function done() {
          clearTimeout(timer)
          pc.onicegatheringstatechange = null
          resolve()
        }
        pc.onicegatheringstatechange = () => {
          if (gathered()) done()
        }
      })
    }
    if (closed) return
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
        if (pc.signalingState === 'have-local-offer' && (resume || requested))
          await pc.setLocalDescription({ type: 'rollback' })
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
