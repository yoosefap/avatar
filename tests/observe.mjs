export function observe() {
  window.peers = []
  window.pausedSources = new Set()
  // Match a browser connection to the source named in its offer locally.
  // Never send identifiers or descriptions to the test reporter.
  const targets = new WeakMap()
  window.pausedPeer = (pc) => pausedSources.has(targets.get(pc))
  const Socket = window.WebSocket
  window.WebSocket = class extends Socket {
    send(data) {
      if (typeof data === 'string') {
        const message = JSON.parse(data)
        if (message.op === 'offer') {
          const pc = peers.find(
            (p) =>
              p.connectionState !== 'closed' &&
              p.localDescription?.sdp === message.sdp,
          )
          if (pc) {
            targets.set(pc, message.target)
            pausedSources.delete(message.target)
          }
        }
      }
      return super.send(data)
    }
    constructor(...a) {
      super(...a)
      window.signal = this
      this.addEventListener('message', ({ data }) => {
        const { op, id, target, on, members } = JSON.parse(data)
        if (op === 'state') window.roster = Object.keys(members).sort()
        if (op === 'video') {
          if (on) pausedSources.delete(target)
          else pausedSources.add(target)
        }
        if (op === 'joined') window.member = id
        if (op === 'resumed') window.resumed = id
      })
    }
  }
  const Native = window.RTCPeerConnection
  window.RTCPeerConnection = class extends Native {
    constructor(...a) {
      super(...a)
      peers.push(this)
    }
  }
  localStorage.lang = 'en'
}
