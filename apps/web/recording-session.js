import { captureMeeting } from './recorder.js'
import { ui, t } from './ui.js'

export function recordingSession({ mine, roster, send, tiles, local, note }) {
  let recorder, pending
  function stopRecording() {
    clearTimeout(pending)
    pending = null
    ui.busy = false
    return recorder?.stop()
  }
  function record() {
    if (recorder) return stopRecording()
    if (pending) {
      send({ op: 'record', on: false })
      return stopRecording()
    }
    if (!mine()?.host || !ui.online) return
    if (
      !confirm(
        t(
          'با رضایت همه، صدا و تصویر جلسه روی این دستگاه ضبط می‌شود. حداکثر ۱۵ دقیقه یا ۲۴۰ مگابایت. شروع شود؟',
          'With everyone’s consent, record meeting audio and video on this device for up to 15 minutes or 240 MiB?',
        ),
      )
    )
      return
    ui.busy = true
    send({ op: 'record', on: true })
    pending = setTimeout(() => {
      stopRecording()
      send({ op: 'record', on: false })
      note(t('مهلت تأیید ضبط تمام شد', 'Recording consent timed out'))
    }, 60000)
  }
  function updateRecording() {
    ui.host = !!mine()?.host
    const members = Object.values(roster())
    const wasOwner = ui.owner
    ui.requested = members.some((m) => m.recording)
    ui.owner = !!mine()?.recording
    ui.consent = !!mine()?.consent
    ui.announced = ui.requested && members.every((m) => m.consent)
    if (!ui.owner) {
      if (wasOwner) stopRecording()
      return
    }
    ui.busy = false
    if (!ui.announced) return
    if (!pending || !ui.online) return
    clearTimeout(pending)
    pending = null
    ui.busy = false
    try {
      recorder = captureMeeting(tiles, local, (failed) => {
        recorder = null
        ui.recording = false
        if (mine()?.recording) send({ op: 'record', on: false })
        note(
          failed
            ? t('ضبط کامل نشد', 'Incomplete recording')
            : t('پایان ضبط', 'Recording finished'),
        )
      })
      ui.recording = true
    } catch {
      send({ op: 'record', on: false })
      note(t('ضبط در این مرورگر در دسترس نیست', 'Recording unavailable'))
    }
  }

  return {
    record,
    stopRecording,
    updateRecording,
    isCapturing: () => !!recorder,
  }
}
