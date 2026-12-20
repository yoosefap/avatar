export function observe() {
  window.peers = []
  const Socket = window.WebSocket
  window.WebSocket = class extends Socket {
    constructor(...a) {
      super(...a)
      window.signal = this
      this.addEventListener('message', ({ data }) => {
        const { op, id } = JSON.parse(data)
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
