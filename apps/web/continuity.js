// Only accelerate the first reconnect of an established session. Avoid a
// fast retry loop when an unstable socket briefly resumes between failures.
export function reconnectPolicy() {
  let lastFast = -Infinity
  return (attempt, resumable, now, random = Math.random) => {
    if (resumable && attempt === 1 && now - lastFast >= 10000) {
      lastFast = now
      return 60 + Math.floor(random() * 100)
    }
    return Math.min(500 * 2 ** (attempt - 1), 5000)
  }
}

// Coalesce network and visibility hints without losing a real interface change.
// Negotiate only after a response on this socket, or after session resumption.
export function continuity({ socket, active, rejoin, restart }) {
  let timer,
    deadline,
    changed = false,
    inflight
  function reset() {
    clearTimeout(timer)
    clearTimeout(deadline)
    timer = deadline = inflight = null
    changed = false
  }
  function hint(moved) {
    if (!active()) return
    changed ||= moved
    if (timer || inflight) return
    timer = setTimeout(
      () => {
        timer = null
        const ws = socket()
        if (!active()) return reset()
        if (
          ws.readyState === WebSocket.CLOSED ||
          ws.readyState === WebSocket.CLOSING
        ) {
          reset()
          rejoin()
          return
        }
        if (ws.readyState !== WebSocket.OPEN) return reset()
        inflight = ws
        deadline = setTimeout(() => {
          const current = socket() === ws && active()
          reset()
          if (current) rejoin()
        }, 3000)
        ws.send(JSON.stringify({ op: 'probe' }))
      },
      moved ? 120 : 400,
    )
  }
  function alive() {
    if (!inflight || socket() !== inflight) return
    const moved = changed
    reset()
    if (moved && active()) restart()
  }
  return { reset, hint, alive }
}

// Only infer a stall after a working inbound path. An idle camera or a muted
// microphone alone is not enough. Cap attempts until packets actually advance.
export function stalled(link, stats, now) {
  let packets = 0
  for (const s of stats.values())
    if (s.type === 'inbound-rtp') packets += s.packetsReceived || 0
  if (!packets) return false
  if (link.flow?.packets !== packets) {
    link.flow = { packets, since: now, tries: 0 }
    return false
  }
  const flow = link.flow
  if (flow.tries >= 2 || now - flow.since < (flow.tries ? 12000 : 5000))
    return false
  flow.tries++
  flow.since = now
  return true
}

// Video can stop decoding while Opus continues to arrive. Ask the SFU for a
// keyframe on this subscription only. Never restart healthy audio for this.
export function needsKeyframe(link, stats, now) {
  let frames = 0,
    video = 0,
    audio = 0
  for (const s of stats.values()) {
    if (s.type !== 'inbound-rtp') continue
    if (s.kind === 'video') {
      frames += s.framesDecoded || 0
      video += s.packetsReceived || 0
    }
    if (s.kind === 'audio') audio += s.packetsReceived || 0
  }
  const old = link.decode
  if (!old || old.frames !== frames || audio <= old.audio) {
    link.decode = { frames, audio, video, since: now, tries: 0 }
    return false
  }
  // A decoder receiving packets without a frame can use the first normal
  // two-second poll. Keep the longer grace period on a quiet video path.
  const firstWait = video > old.video ? 1800 : 2500
  old.audio = audio
  old.video = video
  if (old.tries >= 2 || now - old.since < (old.tries ? 5000 : firstWait))
    return false
  old.since = now
  old.tries++
  return true
}
