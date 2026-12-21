import { t } from './ui.js'

// Keep the media element playing under the placeholder. A playing event can
// be audio-only, so only a presented video frame should reveal the element.
export function frameGate(box, video) {
  const status = document.createElement('div')
  status.className = 'frameStatus'
  status.setAttribute('role', 'status')
  box.append(status)
  let source,
    track,
    pending,
    timeout,
    generation = 0,
    enabled = false
  const update = (phase, label = '') => {
    box.dataset.frame = phase
    status.textContent = label
    box.setAttribute(
      'aria-busy',
      String(phase === 'waiting' || phase === 'recovering'),
    )
  }
  function cancel() {
    generation++
    clearTimeout(timeout)
    if (pending != null) video.cancelVideoFrameCallback?.(pending)
    pending = null
  }
  function ready() {
    if (
      !enabled ||
      video.paused ||
      !video.videoWidth ||
      !track ||
      track.muted ||
      track.readyState !== 'live'
    )
      return false
    cancel()
    update('ready')
    return true
  }
  function wait(recovering = false) {
    cancel()
    if (!enabled) return
    update(
      recovering ? 'recovering' : 'waiting',
      recovering
        ? t('در حال بازیابی تصویر…', 'Restoring video…')
        : t('در انتظار تصویر…', 'Waiting for video…'),
    )
    const id = generation
    timeout = setTimeout(() => {
      if (generation === id)
        update('delayed', t('هنوز تصویری دریافت نشده', 'No video received yet'))
    }, 10000)
    if (!track || !video.requestVideoFrameCallback) return
    function frame() {
      if (id !== generation) return
      if (!ready()) pending = video.requestVideoFrameCallback(frame)
    }
    pending = video.requestVideoFrameCallback(frame)
  }
  const stalled = () => {
    if (enabled && box.dataset.frame === 'ready') wait(true)
  }
  const resume = () => {
    if (enabled && !video.requestVideoFrameCallback) ready()
  }
  function detach() {
    track?.removeEventListener('mute', stalled)
    track?.removeEventListener('ended', stalled)
    track?.removeEventListener('unmute', resume)
  }
  video.addEventListener('waiting', stalled)
  video.addEventListener('playing', resume)
  video.addEventListener('resize', resume)
  video.addEventListener('timeupdate', resume)
  return {
    show(stream, visible, label = '') {
      const next = stream?.getVideoTracks().find((x) => x.readyState === 'live')
      const changed = stream !== source || next !== track || enabled !== visible
      if (changed) {
        detach()
        source = stream
        track = next
        track?.addEventListener('mute', stalled)
        track?.addEventListener('ended', stalled)
        track?.addEventListener('unmute', resume)
      }
      enabled = visible
      if (video.srcObject !== stream) video.srcObject = stream
      video.hidden = !visible
      if (!visible) {
        cancel()
        update('off', label)
      } else if (changed) wait()
    },
    stalled,
    dispose() {
      enabled = false
      cancel()
      detach()
      video.removeEventListener('waiting', stalled)
      video.removeEventListener('playing', resume)
      video.removeEventListener('resize', resume)
      video.removeEventListener('timeupdate', resume)
      video.srcObject = null
    },
  }
}
