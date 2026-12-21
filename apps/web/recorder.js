// The recording owns its canvas and audio destination, never the source tracks.
export function captureMeeting(tiles, local, onStop) {
  const canvas = document.createElement('canvas')
  canvas.width = 1280
  canvas.height = 720
  const ctx = canvas.getContext('2d')
  const type = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(
    (v) => MediaRecorder.isTypeSupported(v),
  )
  if (!type || !ctx || !canvas.captureStream) throw Error('Unsupported')
  const audio = new AudioContext()
  const mix = audio.createMediaStreamDestination()
  const sources = new Map()
  const stream = canvas.captureStream(15)
  stream.addTrack(mix.stream.getAudioTracks()[0])
  const chunks = []
  let size = 0,
    timer,
    deadline,
    recorder,
    failed = false,
    resolve
  const finished = new Promise((done) => {
    resolve = done
  })
  function dispose() {
    clearInterval(timer)
    clearTimeout(deadline)
    for (const node of sources.values()) node.disconnect()
    for (const track of stream.getTracks()) track.stop()
    audio.close().catch(() => {})
  }
  function draw() {
    const active = new Set()
    const visible = [...tiles.values()].filter((tile) => !tile.box.hidden)
    const cols = Math.max(1, Math.ceil(Math.sqrt(visible.length)))
    const w = 1280 / Math.max(1, cols),
      h = 720 / Math.max(1, Math.ceil(visible.length / cols))
    ctx.fillStyle = '#111831'
    ctx.fillRect(0, 0, 1280, 720)
    let i = 0
    for (const { video, label } of visible) {
      const x = (i % cols) * w,
        y = Math.floor(i++ / cols) * h
      for (const track of [
        ...local.getAudioTracks(),
        ...(video.srcObject?.getAudioTracks() || []),
      ]) {
        if (track.readyState !== 'live') continue
        active.add(track)
        if (!sources.has(track)) {
          const src = audio.createMediaStreamSource(new MediaStream([track]))
          src.connect(mix)
          sources.set(track, src)
        }
      }
      if (!video.hidden && video.readyState >= 2 && video.videoWidth) {
        const scale = Math.min(w / video.videoWidth, h / video.videoHeight)
        const vw = video.videoWidth * scale,
          vh = video.videoHeight * scale
        ctx.drawImage(video, x + (w - vw) / 2, y + (h - vh) / 2, vw, vh)
      }
      ctx.fillStyle = '#0c1527ce'
      ctx.fillRect(x, y + h - 35, w, 35)
      ctx.font = '18px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = 'white'
      ctx.fillText(label.textContent, x + w / 2, y + h - 11, w - 16)
    }
    for (const [track, src] of sources)
      if (!active.has(track)) {
        src.disconnect()
        sources.delete(track)
      }
  }
  function stop() {
    if (recorder.state !== 'inactive') recorder.stop()
    return finished
  }
  try {
    recorder = new MediaRecorder(stream, {
      mimeType: type,
      videoBitsPerSecond: 1800000,
      audioBitsPerSecond: 96000,
    })
    recorder.ondataavailable = ({ data }) => {
      if (!data.size) return
      if (size + data.size > 256 * 1024 * 1024) {
        failed = true
        stop()
        return
      }
      size += data.size
      chunks.push(data)
      if (size >= 240 * 1024 * 1024) stop()
    }
    recorder.onerror = () => {
      failed = true
      stop()
    }
    recorder.onstop = () => {
      dispose()
      if (chunks.length) {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob(chunks, { type }))
        a.download =
          'Avatar-' + Date.now() + (type.includes('mp4') ? '.mp4' : '.webm')
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      }
      onStop(failed || !chunks.length)
      resolve()
    }
    draw()
    recorder.start(1000)
    timer = setInterval(draw, 1000 / 15)
    deadline = setTimeout(stop, 15 * 60 * 1000)
    return { stop }
  } catch (e) {
    dispose()
    throw e
  }
}
