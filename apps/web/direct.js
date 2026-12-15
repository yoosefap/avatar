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
  const pc = new RTCPeerConnection(ice)
  const link = { pc, target, stream: new MediaStream(), senders: {} }
  let closed = false
  let deadline = setTimeout(failed, 15000)
  link.close = () => {
    closed = true
    clearTimeout(deadline)
    pc.close()
  }
  pc.onconnectionstatechange = () => {
    if (closed) return
    if (pc.connectionState === 'connected') {
      clearTimeout(deadline)
      connected()
    }
    if (pc.connectionState === 'failed') failed()
    if (pc.connectionState === 'disconnected') {
      clearTimeout(deadline)
      deadline = setTimeout(failed, 4500)
    }
  }
  pc.ontrack = ({ track }) => {
    if (closed) return
    link.stream.addTrack(track)
    deliver(link.stream)
  }
  async function publish(answer) {
    for (const kind of ['audio', 'video']) {
      const tr = answer
        ? pc.getTransceivers().find((t) => t.receiver.track.kind === kind)
        : pc.addTransceiver(kind)
      if (!tr) throw Error('Missing media slot')
      tr.direction = 'sendrecv'
      link.senders[kind] = tr.sender
      await tr.sender.replaceTrack(source(kind))
    }
    await pc.setLocalDescription(
      answer ? await pc.createAnswer() : await pc.createOffer(),
    )
    if (pc.iceGatheringState !== 'complete') {
      await new Promise((resolve) => {
        const timer = setTimeout(done, 5000)
        function done() {
          clearTimeout(timer)
          pc.onicegatheringstatechange = null
          resolve()
        }
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') done()
        }
      })
    }
    if (closed) return
    const { type, sdp } = pc.localDescription
    if (!sdp.includes('a=candidate:')) throw Error('No candidate')
    send({ op: 'direct', target, kind: type, sdp })
  }
  link.receive = async ({ kind, sdp }) => {
    if (closed || pc.remoteDescription) return
    await pc.setRemoteDescription({ type: kind, sdp })
    if (kind === 'offer') await publish(true)
  }
  if (uid < target)
    publish(false).catch(() => {
      if (!closed) failed()
    })
  return link
}
