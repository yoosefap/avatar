import { ui } from './ui.js'
const $ = (id) => document.getElementById(id)
export function setupDevices({
  kinds,
  buttons,
  issue,
  track,
  allowed,
  sharing,
  controls,
  local,
  replaceLocal,
}) {
  async function updateDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices()
    for (const k of kinds) {
      const s = buttons(k)
      s.replaceChildren()
      for (const d of devices.filter((d) => d.kind === k + 'input'))
        s.add(new Option(d.label || k, d.deviceId))
      s.hidden = !s.length || !allowed()
      s.value = track(k)?.getSettings().deviceId || ''
      s.onchange = () => capture(k, s.value).catch(issue)
    }
  }
  async function capture(k, id) {
    const stream = await navigator.mediaDevices.getUserMedia({
      [k]: {
        ...(k === 'video'
          ? {
              width: { ideal: 640 },
              height: { ideal: 360 },
              frameRate: { ideal: 24 },
            }
          : {
              channelCount: { ideal: 1 },
              echoCancellation: { ideal: true },
              noiseSuppression: { ideal: true },
              autoGainControl: { ideal: true },
            }),
        ...(id ? { deviceId: { exact: id } } : {}),
      },
    })
    const fresh = stream.getTracks()[0]
    if (!allowed()) {
      fresh.stop()
      return
    }
    const old = local.getTracks().find((x) => x.kind === k)
    if (old) {
      fresh.enabled = old.enabled
      local.removeTrack(old)
      old.stop()
    }
    local.addTrack(fresh)
    fresh.onended = controls
    if (k !== 'video' || !sharing()) await replaceLocal(k, fresh)
    controls()
    await updateDevices()
  }
  async function prepare() {
    if (!navigator.mediaDevices) {
      issue()
      return
    }
    ui.preparing = true
    const results = await Promise.allSettled(
      kinds.filter((k) => !track(k)).map((k) => capture(k)),
    )
    ui.preparing = false
    if (results.some((r) => r.status === 'rejected')) issue()
    $('check').hidden = !!track('video')
  }
  let preparation
  const prepareOnce = () =>
    (preparation ??= prepare().finally(() => {
      preparation = null
      ui.preparing = false
    }))
  $('check').onclick = prepareOnce
  for (const k of kinds)
    $(k).onclick = async () => {
      const tr = track(k)
      if (tr) {
        tr.enabled = !tr.enabled
        controls()
      } else await capture(k).catch(issue)
    }

  return async () => {
    if (preparation || !local.getTracks().length) await prepareOnce()
  }
}
