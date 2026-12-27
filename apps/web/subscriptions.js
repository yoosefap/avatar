// Keep the speaker in view across short pauses without rotating tiles on
// every microphone peak. A pinned camera and a presentation take precedence.
export function speakerTracker() {
  let speaker, candidate, since
  return (active, now) => {
    if (active !== candidate) {
      candidate = active
      since = now
    } else if (active && now - since >= 1500) speaker = active
    return speaker
  }
}

export function selectedVideos(rows, focus, speaker, manual) {
  const eligible = rows.filter((r) => !r.audioOnly && r.level < 3)
  const order = [
    ...eligible.filter((r) => r.id === focus),
    ...eligible.filter((r) => r.sharing),
    ...eligible.filter((r) => r.id === speaker),
    ...eligible,
  ]
  const selected = new Set()
  if (manual === 3) return selected
  for (const row of order) {
    if (selected.size >= (manual === 2 ? 1 : 3)) break
    if (row.level === 2 && selected.size && !row.sharing) continue
    selected.add(row.id)
  }
  return selected
}

// Spread a new speaker's DTLS handshakes across the roster. Joining listeners
// and the speaker itself must not wait for a promotion wave.
export function promotionDelay(members, previous, uid, source) {
  if (
    source === 'self' ||
    !previous?.[uid] ||
    previous[source]?.allowed !== false
  )
    return 0
  const ids = Object.keys(members)
  if (ids.length <= 16) return 0
  const index = ids
    .filter((id) => id !== source)
    .sort()
    .indexOf(uid)
  return Math.max(0, Math.floor(index / 4)) * 150
}
