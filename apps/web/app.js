import { frameGate } from './frames.js'
import { continuity, stalled, needsKeyframe } from './continuity.js'
import { selectedVideos, speakerTracker } from './subscriptions.js'
import { ui, t, english } from './ui.js'
import { captureMeeting } from './recorder.js'
import { directLink } from './direct.js'
import { fieldLog } from './field.js'
let direct, transitionTimer, readyEpoch
let resumeToken,
  reconnectTimer,
  lastSignal = 0
import {
  measure,
  tunePlayout,
  directAudioProbe,
  applySender,
  applyDirectBudget,
  nextLevel,
} from './quality.js'
const $ = (id) => document.getElementById(id)
export function startSession() {
  if (english) {
    document.documentElement.lang = 'en'
    document.documentElement.dir = 'ltr'
    document
      .querySelectorAll('[data-en]')
      .forEach((el) => (el.textContent = el.dataset.en))
  }
  const note = (text) => ($('status').textContent = text)
  const field = fieldLog()
  $('diagnose').onclick = () => $('field').showModal()
  $('closeTest').onclick = () => $('field').close()
  $('beginTest').onclick = () => {
    field.start($('network').value)
    $('beginTest').disabled = $('network').disabled = true
    $('progress').textContent = t('در حال نمونه‌گیری…', 'Sampling…')
    $('diagnose').classList.add('sampling')
    $('diagnose').title = t('گزارش آزمون', 'Test report')
    $('field').close()
  }
  $('saveTest').onclick = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(field.report())], { type: 'application/json' }),
    )
    const a = el('a')
    a.href = url
    a.download = 'avatar-field-' + Date.now() + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  const el = (tag, text = '') => {
    const e = document.createElement(tag)
    e.textContent = text
    return e
  }
  let ice = {}
  let room = location.hash.slice(1),
    classroom = false,
    ws,
    uid,
    state,
    serial = 0,
    display,
    stopped = false,
    focus = '',
    retry = 0
  let owner = sessionStorage.getItem('host-' + room) || ''
  const local = new MediaStream(),
    links = new Map(),
    audioOnly = new Set(),
    tiles = new Map()
  const kinds = ['audio', 'video']
  const buttons = (k) => $(k === 'audio' ? 'mic' : 'camera')
  const track = (k) =>
    local.getTracks().find((x) => x.kind === k && x.readyState === 'live')
  const mine = () => state?.members[uid]
  const send = (data) => {
    if (ws?.readyState === 1) ws.send(JSON.stringify(data))
  }
  const pressed = (id, b) => $(id).setAttribute('aria-pressed', String(b))
  const issue = () =>
    note(t('دسترسی دستگاه را بررسی کنید', 'Check device access'))
  function mode(on) {
    classroom = on
    pressed('classroom', on)
    pressed('meeting', !on)
    $('topology').hidden = on || !!room
    $('protection').hidden = on || !!room || $('topology').value === 'sfu'
    $('hint').textContent = room
      ? t(
          'در تماس مستقیم ممکن است IP شما برای طرف مقابل نمایان شود.',
          'Direct calls may expose your IP address to the other person.',
        )
      : on
        ? t(
            'کلاس تا ۱۶ نفر. در کلاس کامل، مدرس و دو نفر دیگر می‌توانند هم‌زمان صحبت کنند.',
            'Up to 16 participants. In a full class, the teacher and two guests can publish at once.',
          )
        : $('topology').value !== 'sfu'
          ? t(
              'تماس مستقیم ممکن است IP شما را به طرف مقابل نشان دهد. برای نظارت، گزینهٔ سرور را انتخاب کنید.',
              'Direct calls may expose your IP to the other person. Use SFU for media moderation.',
            )
          : t(
              'همه می‌توانند صدا و تصویر بفرستند.',
              'Everyone can share audio and video.',
            )
  }
  $('mode').hidden = !!room
  $('auth').hidden = !!room || location.protocol !== 'https:'
  $('classroom').onclick = () => mode(true)
  $('meeting').onclick = () => mode(false)
  mode(false)
  $('topology').onchange = () => mode(false)
  $('enter').textContent = room
    ? t('ورود به اتاق', 'Join room')
    : t('ساخت اتاق', 'Create room')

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
    const members = Object.values(state.members)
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
  let lastCamera, sharedStream
  const preview = frameGate($('preview').parentElement, $('preview'))
  function controls() {
    Object.assign(ui, {
      audio: !!track('audio')?.enabled,
      video: !!track('video')?.enabled,
      sharing: !!display,
      canPublish: !uid || !!mine()?.allowed,
      hand: !!mine()?.hand,
    })
    $('bar').hidden = !uid && !local.getTracks().length
    if (!mine()?.allowed) lastCamera = undefined
    else if (ui.online && lastCamera !== ui.video) {
      lastCamera = ui.video
      send({ op: 'camera', on: ui.video })
    }
    preview.show(uid ? null : local, !uid && ui.video)
    if (!display) sharedStream = null
    else if (sharedStream?.getVideoTracks()[0] !== display)
      sharedStream = new MediaStream([display])
    tiles
      .get(uid)
      ?.frames.show(
        sharedStream || local,
        !!display || ui.video,
        t('دوربین خاموش است', 'Camera off'),
      )
  }
  async function updateDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices()
    for (const k of kinds) {
      const s = buttons(k)
      s.replaceChildren()
      for (const d of devices.filter((d) => d.kind === k + 'input'))
        s.add(new Option(d.label || k, d.deviceId))
      s.hidden = !s.length || (!!uid && !mine()?.allowed)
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
    if (stopped || (uid && !mine()?.allowed)) {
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
    if (k !== 'video' || !display) await replaceLocal(k, fresh)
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
  async function stopShare() {
    display?.stop()
    display = null
    await replaceLocal('video', track('video') || null)
    send({ op: 'share', on: false })
    controls()
  }
  $('share').onclick = async () => {
    if (display) return stopShare()
    ui.picking = true
    try {
      display = (
        await navigator.mediaDevices.getDisplayMedia({ video: true })
      ).getVideoTracks()[0]
      if (!mine()?.allowed || stopped) {
        display.stop()
        display = null
        return
      }
      display.onended = stopShare
      await replaceLocal('video', display)
      send({ op: 'share', on: true })
      controls()
    } catch {
      await stopShare()
      issue()
    } finally {
      ui.picking = false
    }
  }
  function tileFor(id) {
    if (tiles.has(id)) return tiles.get(id)
    const box = el('div'),
      label = el('b'),
      video = el('video'),
      letter = el('span')
    box.className = 'tile'
    box.tabIndex = 0
    box.setAttribute('role', 'button')
    video.autoplay = true
    video.playsInline = true
    video.muted = id === uid
    video.hidden = true
    box.append(letter, video, label)
    $('grid').append(box)
    box.onclick = () => {
      focus = focus === id ? '' : id
      layout()
      updateVideos()
    }
    box.onkeydown = (e) => {
      if (e.key === 'Enter') box.click()
    }
    const tile = { box, label, video, letter, frames: frameGate(box, video) }
    tiles.set(id, tile)
    return tile
  }
  function layout() {
    for (const [id, tile] of tiles)
      tile.box.classList.toggle('focus', id === focus)
    if (tiles.has(focus)) $('grid').prepend(tiles.get(focus).box)
  }
  let speaker,
    trackSpeaker = speakerTracker()
  function updateVideos() {
    if (!ui.online || state?.route !== 'sfu' || ws?.readyState !== 1) return
    const rows = []
    for (const [id, link] of links) {
      const m = state.members[id]
      if (
        !m?.allowed ||
        id === 'self' ||
        link.pc.connectionState !== 'connected'
      )
        continue
      rows.push({
        id,
        sharing: m.sharing,
        level: link.level || 0,
        audioOnly: audioOnly.has(id) || (!m.sharing && m.camera === false),
      })
    }
    const selected = selectedVideos(
      rows,
      focus,
      speaker,
      Number($('budget').value),
    )
    for (const { id } of rows) {
      const link = links.get(id)
      const pause = !selected.has(id)
      if (pause === link.requestedPause) continue
      send({ op: 'video', target: id, on: !pause })
      link.requestedPause = pause
    }
  }
  function applyFeedback() {
    const current = direct
    if (current?.pc.connectionState === 'connected' && state?.route === 'p2p') {
      applyDirectBudget(current, Number($('budget').value), !!display).catch(
        () => {
          if (direct === current)
            note(t('تغییر کیفیت پشتیبانی نشد', 'Adaptation unavailable'))
        },
      )
    }
    updateVideos()
  }
  $('budget').onchange = applyFeedback
  function source(k) {
    return k === 'video' && display ? display : track(k) || null
  }
  async function replaceLocal(k, value) {
    await Promise.all(
      [direct, links.get('self')].map((l) =>
        l?.senders[k]?.replaceTrack(value),
      ),
    )
  }
  function showRemote(id, stream) {
    const tile = tiles.get(id),
      m = state?.members[id]
    if (!tile || !m) return
    const audio =
      audioOnly.has(id) ||
      (links.get(id)?.paused && (m.sharing || m.camera !== false))
    const visible = !!m.allowed && !audio && (m.sharing || m.camera !== false)
    tile.frames.show(
      stream,
      visible,
      audio ? t('فقط صدا', 'Audio only') : t('دوربین خاموش است', 'Camera off'),
    )
  }
  function attach(target, stream) {
    if (!state?.members[target] || !stream.getTracks().length) return
    const video = tileFor(target).video
    const playing = video.srcObject === stream && !video.paused
    showRemote(target, stream)
    if (playing) return
    video.play().catch((e) => {
      if (e.name === 'NotAllowedError') {
        // Mobile autoplay policy can block the whole element when it contains audio.
        video.muted = true
        video.play().catch(() => {})
        $('listen').hidden = false
      }
    })
  }
  function closeDirect() {
    direct?.close()
    direct = null
  }
  function directFailed(link) {
    if (direct !== link || state?.route !== 'p2p') return
    if (ws?.readyState !== WebSocket.OPEN) return
    tiles.get(link.target)?.frames.stalled()
    if (state.mode === 'auto') send({ op: 'fallback', target: link.target })
    else if (link.quota)
      note(t('سهمیهٔ رله پر است (۴۸۶)', 'TURN allocation quota reached (486)'))
    else if (ice.iceTransportPolicy === 'relay')
      note(t('مسیر رسانه از رله برقرار نشد', 'TURN media path unavailable'))
    else note(t('ارتباط مستقیم برقرار نشد', 'Direct connection failed'))
  }
  async function checkStage(epoch) {
    if (state?.epoch !== epoch || readyEpoch === epoch) return
    if (
      links.size !== Object.keys(state.members).length ||
      [...links.values()].some((l) => l.pc.connectionState !== 'connected')
    )
      return
    // Keep playing the old stream until its active media is arriving on the replacement.
    if (direct?.pc.connectionState === 'connected') {
      const replacement = links.get(direct.target)
      if (!replacement) return
      const stats = await replacement.pc.getStats()
      for (const tr of direct.stream.getTracks()) {
        if (
          tr.muted ||
          tr.readyState !== 'live' ||
          (tr.kind === 'video' && Number($('budget').value) === 3)
        )
          continue
        if (
          ![...stats.values()].some(
            (s) =>
              s.type === 'inbound-rtp' &&
              s.kind === tr.kind &&
              s.packetsReceived > 0,
          )
        )
          return
      }
    }
    if (state?.epoch !== epoch || readyEpoch === epoch) return
    readyEpoch = epoch
    send({ op: 'ready', epoch })
  }
  function syncRoute() {
    const { route, epoch, members } = state
    const previous = $('route').textContent
    const ids = Object.keys(members).filter((id) => id !== uid)
    $('route').textContent =
      route === 'switching'
        ? t('انتقال به سرور…', 'Switching to SFU…')
        : route.toUpperCase()
    if (direct && !members[direct.target]) closeDirect()
    if (route !== 'switching') {
      clearInterval(transitionTimer)
      transitionTimer = null
      readyEpoch = null
    }
    if (route === 'p2p') {
      if (links.size)
        note(
          t(
            'انتقال لغو شد، تماس مستقیم ادامه دارد',
            'Switch cancelled, direct call retained',
          ),
        )
      for (const key of links.keys()) drop(key)
      if (ids.length === 1 && !direct) {
        const target = ids[0]
        const link = directLink({
          protectAudio: state.protectedAudio,
          ice,
          uid,
          target,
          source,
          send,
          deliver: (stream) => attach(target, stream),
          interrupted: () => tiles.get(target)?.frames.stalled(),
          connected: () => {
            retry = 0
            note(t('متصل', 'Connected'))
          },
          failed: () => directFailed(link),
        })
        direct = link
      }
      return
    }
    for (const target of ['self', ...ids]) {
      if (state.classroom && target !== 'self' && !members[target].allowed) {
        drop(target)
        const tile = tiles.get(target)
        if (tile) tile.frames.show(null, false)
        continue
      }
      if (!links.has(target))
        connect(target).catch(() => {
          if (state?.epoch === epoch && epoch) send({ op: 'abort', epoch })
          else if (state?.route === 'sfu') note(errors.negotiation)
        })
    }
    if (route === 'switching') {
      if (!transitionTimer)
        transitionTimer = setInterval(
          () => checkStage(epoch).catch(() => {}),
          200,
        )
    } else {
      for (const id of ids) if (links.has(id)) attach(id, links.get(id).stream)
      if (direct || previous === 'P2P')
        note(t('ادامهٔ تماس از طریق سرور', 'Call now on SFU'))
      closeDirect()
      updateVideos()
    }
  }

  function drop(target) {
    const l = links.get(target)
    if (!l) return
    links.delete(target)
    clearTimeout(l.timer)
    l.pc.close()
  }
  async function connect(target) {
    const up = target === 'self',
      pc = new RTCPeerConnection(ice),
      request = ++serial
    const link = {
      pc,
      request,
      senders: {},
      stream: new MediaStream(),
      requestedPause: false,
    }
    links.set(target, link)
    for (const k of kinds) {
      const tr = pc.addTransceiver(k, {
        direction: up ? 'sendonly' : 'recvonly',
      })
      link.senders[k] = tr.sender
    }
    if (up)
      for (const k of kinds)
        await link.senders[k].replaceTrack(
          k === 'video' && display ? display : track(k) || null,
        )
    pc.ontrack = ({ track: remote }) => {
      if (links.get(target) !== link) return
      link.stream.addTrack(remote)
      if (state?.route === 'sfu') attach(target, link.stream)
    }
    pc.onconnectionstatechange = () => {
      if (links.get(target) !== link) return
      if (state?.route === 'switching') {
        if (pc.connectionState === 'failed')
          send({ op: 'abort', epoch: state.epoch })
        return
      }
      if (
        !link.restarting &&
        ['disconnected', 'failed'].includes(pc.connectionState)
      ) {
        tiles.get(target)?.frames.stalled()
        if (!link.timer)
          link.timer = setTimeout(
            () => recover(target, link),
            pc.connectionState === 'failed' ? 0 : 4000,
          )
      } else if (pc.connectionState === 'connected' && !link.restarting) {
        clearTimeout(link.timer)
        link.timer = null
        if (!up) updateVideos()
      }
      if (up && pc.connectionState === 'connected') {
        retry = 0
        note(t('متصل', 'Connected'))
      }
    }
    await pc.setLocalDescription(await pc.createOffer())
    if (links.get(target) !== link) return
    send({
      op: 'offer',
      request,
      target,
      sdp: pc.localDescription.sdp,
      video: true,
    })
  }
  $('listen').onclick = () => {
    $('listen').hidden = true
    for (const [id, { video }] of tiles)
      if (video.srcObject && id !== uid) {
        video.muted = false
        video.play().catch(() => {
          $('listen').hidden = false
          video.muted = true
          video.play().catch(() => {})
        })
      }
  }
  function render() {
    const me = mine()
    if (!me) return
    $('roomTitle').textContent = state.classroom
      ? t('کلاس درس', 'Classroom')
      : t('جلسه', 'Meeting')
    $('lock').hidden = $('end').hidden = !me.host
    $('lock').textContent = state.locked
      ? t('باز کردن', 'Unlock')
      : t('قفل اتاق', 'Lock room')
    $('members').replaceChildren()
    $('total').textContent = Object.keys(state.members).length
    const publishing = Object.values(state.members).filter(
      (m) => m.allowed,
    ).length
    $('publishers').hidden = !state.classroom
    $('publishers').textContent =
      t('اجازهٔ ارسال', 'Publishing') +
      ' · ' +
      publishing +
      ' / ' +
      state.publisherLimit
    for (const [id, tile] of tiles)
      if (!state.members[id]) {
        drop(id)
        tile.frames.dispose()
        tile.box.remove()
        tiles.delete(id)
        audioOnly.delete(id)
      }
    for (const [id, m] of Object.entries(state.members)) {
      const tile = tileFor(id),
        row = el('div')
      row.className = 'row'
      const label =
        (m.hand ? '✋ ' : m.sharing ? '▣ ' : '') +
        m.name +
        (m.host ? t(' · میزبان', ' · Host') : '')
      tile.letter.textContent = Array.from(m.name)[0]
      tile.label.textContent = label
      tile.box.hidden = state.classroom && !m.allowed && publishing > 0
      const badge = el('i', Array.from(m.name)[0])
      badge.setAttribute('aria-hidden', 'true')
      row.append(badge, el('span', label))
      const action = (title, fn) => {
        const b = el('button', title)
        b.onclick = fn
        row.append(b)
      }
      if (id !== uid) {
        if (state.route === 'sfu' && links.has(id))
          attach(id, links.get(id).stream)
        showRemote(id, tile.video.srcObject)
        if (state.route === 'sfu' && m.allowed)
          action(
            audioOnly.has(id)
              ? t('تصویر', 'Video')
              : t('فقط صدا', 'Audio only'),
            () => {
              if (!audioOnly.delete(id)) audioOnly.add(id)
              updateVideos()
              render()
            },
          )
        if (me.host && !m.host) {
          if (state.route === 'sfu')
            action(m.allowed ? t('قطع', 'Block') : t('اجازه', 'Allow'), () =>
              send({ op: 'permit', target: id, on: !m.allowed }),
            )
          action(t('اخراج', 'Remove'), () => send({ op: 'kick', target: id }))
        }
      }
      $('members').append(row)
    }
    layout()
    controls()
  }
  const errors = {
    switching: t(
      'انتقال در جریان است، دوباره تلاش کنید',
      'Switch in progress, retry shortly',
    ),
    locked: t('اتاق قفل است', 'Room locked'),
    expired: t('دعوت معتبر نیست', 'Invite expired'),
    full: t('اتاق پر است', 'Room full'),
    publisher_limit: t(
      'برای اجازه به نفر بعد، ارسال یکی از افراد را قطع کنید',
      'Revoke one publishing grant first',
    ),
    denied: t('اجازه ندارید', 'Access denied'),
    negotiation: t('خطای اتصال رسانه', 'Media negotiation failed'),
  }
  async function receive(m) {
    switch (m.op) {
      case 'reice':
        if (state?.route === 'p2p' && direct?.target === m.from)
          await direct.restart(false, true)
        break
      case 'receive_limit':
        if (direct?.target === m.from && state?.route === 'p2p') {
          direct.remoteLevel = m.level
          direct.remoteUntil = performance.now() + 15000
          applyFeedback()
        }
        break
      case 'direct':
        if (direct?.target === m.from) {
          const current = direct
          await current.receive(m).catch(() => directFailed(current))
        }
        break
      case 'ping':
        send({ op: 'pong' })
        break
      case 'resumed':
      case 'ice':
        ice = m.ice
        direct?.pc.setConfiguration({ ...ice, bundlePolicy: 'max-bundle' })
        for (const { pc } of links.values()) pc.setConfiguration(ice)
        if (m.op === 'resumed') {
          if (m.id !== uid) return finish(errors.denied)
          retry = 0
          lastCamera = undefined
          ui.online = true
          for (const link of links.values()) link.requestedPause = undefined
          if (direct) direct.limit = undefined
          if (mine()?.recording && !recorder) send({ op: 'record', on: false })
          field.resumed()
          note(t('ارتباط با اتاق بازیابی شد', 'Session resumed'))
          repairPaths(true)
        }
        break
      case 'joined':
        resumeToken = m.resume
        ice = m.ice || {}
        uid = m.id
        ui.joining = false
        ui.since = Date.now()
        ui.online = true
        $('lobby').hidden = true
        $('call').hidden = false
        $('lang').hidden = true
        $('bar').prepend(document.querySelector('.devices'))
        tileFor(uid)

        break
      case 'state': {
        const old = mine()
        state = m
        updateRecording()
        if (!mine()?.allowed) {
          for (const k of kinds) buttons(k).hidden = true
          if (display) await stopShare()
          for (const tr of local.getTracks()) {
            tr.stop()
            local.removeTrack(tr)
          }
          if (!old || old.allowed)
            note(t('برای صحبت دست بلند کنید', 'Raise your hand to speak'))
        } else if (!old?.allowed && old) {
          note(t('اکنون می‌توانید میکروفون را وصل کنید', 'You may now unmute'))
        }
        if (!m.members[focus]?.allowed) focus = ''
        if (!focus)
          focus = Object.keys(m.members).find((k) => m.members[k].sharing) || ''
        syncRoute()
        render()
        break
      }
      case 'video': {
        const l = links.get(m.target)
        if (l) {
          if (l.paused && m.on) l.videoGap = true
          l.paused = !m.on
          l.decode = undefined
          l.flow = undefined
        }
        const tile = tiles.get(m.target)
        if (tile) showRemote(m.target, tile.video.srcObject)
        break
      }
      case 'answer': {
        const link = links.get(m.target)
        if (link?.request === m.request) {
          await link.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp })
          if (link.restarting) link.answered = true
        }
        break
      }
      case 'chat': {
        const log = $('messages')
        const p = el('p', m.text)
        p.dir = 'auto'
        log.append(el('b', m.name), p)
        log.scrollTop = log.scrollHeight
        while (log.childElementCount > 200) log.firstChild.remove()
        break
      }
      case 'removed':
        finish(t('حضور شما پایان یافت', 'Session ended'))
        break
      case 'error':
        if (m.code === 'resume_expired') {
          resumeToken = null
          reset()
          display?.stop()
          display = null
          ws.close()
          return
        }
        if (state?.route === 'switching' && m.code === 'negotiation') {
          send({ op: 'abort', epoch: state.epoch })
          break
        }
        note(errors[m.code] || t('درخواست رد شد', 'Request refused'))
        if (!uid) finish($('status').textContent)
        break
    }
  }
  function reset() {
    stopRecording()
    Object.assign(ui, {
      online: false,
      host: false,
      since: 0,
      announced: false,
      requested: false,
      owner: false,
    })
    clearInterval(transitionTimer)
    readyEpoch = null
    closeDirect()
    audioOnly.clear()
    speaker = undefined
    trackSpeaker = speakerTracker()
    for (const key of links.keys()) drop(key)
    for (const tile of tiles.values()) tile.frames.dispose()
    tiles.clear()
    $('grid').replaceChildren()
    state = null
    uid = null
    focus = ''
  }
  function finish(msg) {
    clearTimeout(reconnectTimer)
    path.reset()
    resumeToken = null
    if ($('field').open) $('field').close()
    field.stop()
    preview.dispose()
    stopped = true
    ws?.close()
    display?.stop()
    for (const tr of local.getTracks()) tr.stop()
    reset()
    $('call').hidden = true
    $('bar').hidden = true
    $('lobby').hidden = false
    ui.joining = false
    $('enter').disabled = false
    $('lang').hidden = false
    $('enter').textContent = t('بازگشت به خانه', 'Back to home')
    note(msg)
  }
  function repairPaths(resumed = false) {
    if (state?.route === 'p2p') direct?.restart(resumed)
    if (state?.route === 'sfu') {
      for (const [id, link] of links) {
        if (resumed && link.restarting) {
          clearTimeout(link.timer)
          link.restarting = link.answered = false
          if (link.pc.signalingState === 'have-local-offer') {
            link.pc
              .setLocalDescription({ type: 'rollback' })
              .then(() => recover(id, link, true))
              .catch(() => {
                if (links.get(id) === link) ws.close()
              })
            continue
          }
        }
        if (!link.restarting && link.pc.signalingState === 'stable')
          recover(id, link, true)
      }
    }
  }
  const path = continuity({
    socket: () => ws,
    active: () => !stopped && !!uid && !!resumeToken,
    rejoin: join,
    restart: () => repairPaths(),
  })
  const checkPath = path.hint
  let offline = false
  window.addEventListener('offline', () => {
    offline = true
    if (uid) note(t('در انتظار شبکه…', 'Waiting for network…'))
  })
  let networkType = navigator.connection?.type
  window.addEventListener('online', () => {
    offline = false
    checkPath(true)
  })
  navigator.connection?.addEventListener('change', () => {
    const type = navigator.connection.type
    checkPath(!!type && type !== networkType)
    networkType = type
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      checkPath(offline && navigator.onLine)
      for (const { video } of tiles.values())
        if (video.srcObject && video.paused)
          video.play().catch(() => {
            $('listen').hidden = false
          })
    }
  })
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) send({ op: 'leave' })
  })
  function join() {
    if (stopped) return
    clearTimeout(reconnectTimer)
    path.reset()
    ui.online = false
    stopRecording()
    const previous = ws
    if (previous) previous.onclose = null
    note(t('در حال اتصال…', 'Connecting…'))
    const sock = (ws = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') +
        location.host +
        '/ws/v1/signaling',
    ))
    previous?.close()
    const deadline = setTimeout(() => {
      if (ws === sock) {
        sock.close()
        lost()
      }
    }, 8000)
    sock.onopen = () => {
      if (sock !== ws || stopped) return sock.close()
      send(
        resumeToken
          ? { v: 1, room, resume: resumeToken }
          : {
              v: 1,
              room,
              owner,
              name: $('name').value.trim(),
              resumable: true,
            },
      )
    }
    let chain = Promise.resolve()
    sock.onmessage = (e) => {
      clearTimeout(deadline)
      if (ws !== sock || stopped) return
      lastSignal = performance.now()
      let message
      try {
        message = JSON.parse(e.data)
      } catch {
        return sock.close()
      }
      // ICE gathering can take longer than the signaling probe deadline.
      if (message?.op === 'alive') return path.alive()
      chain = chain
        .then(() => {
          if (sock === ws && !stopped) return receive(message)
        })
        .catch(() => sock.close())
    }
    function lost() {
      clearTimeout(deadline)
      if (stopped || ws !== sock) return
      ui.online = false
      stopRecording()
      sock.onclose = null
      path.reset()
      if (!resumeToken) {
        reset()
        display?.stop()
        display = null
      }
      if (retry++ >= 8) return finish(t('اتصال قطع شد', 'Disconnected'))
      note(t('اتصال مجدد…', 'Reconnecting…'))
      reconnectTimer = setTimeout(
        () => {
          if (!stopped) join()
        },
        Math.min(500 * 2 ** (retry - 1), 5000),
      )
    }
    sock.onclose = lost
  }
  $('start').onsubmit = async (e) => {
    e.preventDefault()
    if (stopped) {
      location.replace('/')
      return
    }
    if (!$('name').value.trim()) return
    $('enter').disabled = true
    ui.joining = true
    note(t('در حال آماده‌سازی جلسه…', 'Preparing meeting…'))
    sessionStorage.displayName = $('name').value.trim()
    try {
      if (!room) {
        const headers = { 'Content-Type': 'application/json' }
        if ($('key').value) headers.Authorization = 'Bearer ' + $('key').value
        const res = await fetch('/api/v1/rooms', {
          signal: AbortSignal.timeout(15000),
          method: 'POST',
          headers,
          body: JSON.stringify({
            classroom,
            mode: classroom ? 'sfu' : $('topology').value,
            protectedAudio:
              !$('protection').hidden && $('protectedAudio').checked,
          }),
        })
        $('key').value = ''
        if (res.status === 401) {
          $('auth').hidden = false
          note(t('کلید ساخت اتاق را بررسی کنید', 'Check room creation key'))
          ui.joining = false
          $('enter').disabled = false
          return
        }
        if (res.status === 400) {
          note(
            t(
              'تماس مستقیم در این سرور غیرفعال است',
              'Direct calls disabled on this server',
            ),
          )
          ui.joining = false
          $('enter').disabled = false
          return
        }
        if (!res.ok) throw Error()
        ;({ room, owner } = await res.json())
        sessionStorage.setItem('host-' + room, owner)
        history.replaceState(null, '', '#' + room)
      }
      if (preparation || !local.getTracks().length) await prepareOnce()
      join()
    } catch {
      note(t('ساخت اتاق ناموفق بود', 'Room creation failed'))
      ui.joining = false
      $('enter').disabled = false
    }
  }
  $('invite').onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      note(t('لینک کپی شد', 'Link copied'))
    } catch {
      prompt(t('لینک دعوت', 'Invitation'), location.href)
    }
  }
  $('leave').onclick = async () => {
    await stopRecording()
    send({ op: 'leave' })
    finish('')
    location.replace('/')
  }
  $('end').onclick = () => {
    if (confirm(t('جلسه برای همه پایان یابد؟', 'End for everyone?')))
      send({ op: 'end' })
  }
  $('hand').onclick = () => send({ op: 'hand', on: !mine()?.hand })
  $('lock').onclick = () => send({ op: 'lock', on: !state.locked })
  $('chat').onsubmit = (e) => {
    e.preventDefault()
    send({ op: 'chat', text: $('text').value })
    $('text').value = ''
  }
  async function recover(target, link, force = false) {
    const { pc } = link
    if (links.get(target) !== link) return
    clearTimeout(link.timer)
    link.timer = null
    if (pc.connectionState === 'connected' && !force) return
    if (link.restarting || pc.signalingState !== 'stable') return ws.close()
    link.restarting = true
    note(t('تلاش برای بازیابی رسانه…', 'Restarting ICE…'))
    try {
      const offer = await pc.createOffer({ iceRestart: true })
      await pc.setLocalDescription(offer)
      if (links.get(target) !== link) return
      link.request = ++serial
      send({
        op: 'restart',
        request: link.request,
        target,
        sdp: pc.localDescription.sdp,
      })
      link.timer = setTimeout(() => {
        if (links.get(target) !== link) return
        link.timer = null
        if (!link.answered || pc.connectionState !== 'connected') ws.close()
        else {
          link.restarting = false
          link.answered = false
          note(t('متصل', 'Connected'))
        }
      }, 12000)
    } catch {
      if (links.get(target) === link) ws.close()
    }
  }

  async function monitor() {
    const reports = []
    const session = uid
    const roster = state
    let rtt = 0,
      loss = 0,
      worst = 0,
      peak = 0.04,
      active,
      relay = false
    if (direct?.pc.connectionState === 'connected') {
      const current = direct,
        stats = await current.pc.getStats()
      if (current !== direct) return
      reports.push([current.pc, stats])
      if (
        ui.online &&
        state?.route === 'p2p' &&
        stalled(current, stats, performance.now())
      ) {
        tiles.get(current.target)?.frames.stalled()
        checkPath(true)
      }
      const down = measure((current.down ??= {}), stats, false)
      tunePlayout(current, down)
      const up = measure(current, stats, true)
      directAudioProbe(current, up, performance.now())
      rtt = up.rtt
      relay = up.relay
      loss = Math.max(up.loss, down.loss)
      const manual = Number($('budget').value)
      const receive = Math.max(manual, nextLevel(current.down, down))
      const now = performance.now()
      if (
        state?.route === 'p2p' &&
        (current.limit !== receive || (receive && now >= current.refresh))
      ) {
        send({ op: 'receive_limit', target: current.target, level: receive })
        current.limit = receive
        current.refresh = now + 6000
      }
      current.localLevel = nextLevel(current, up)
      const outbound = await applyDirectBudget(current, manual, !!display)
      worst = Math.max(receive, outbound)
      if (down.volume > peak) active = current.target
    }
    for (const [id, link] of links) {
      if (link.pc.connectionState !== 'connected') continue
      const up = id === 'self'
      const stats = await link.pc.getStats()
      if (links.get(id) !== link) continue
      reports.push([link.pc, stats])
      if (
        !up &&
        !link.paused &&
        ui.online &&
        state?.route === 'sfu' &&
        state.members[id]?.allowed &&
        stalled(link, stats, performance.now())
      ) {
        tiles.get(id)?.frames.stalled()
        checkPath(true)
      }
      const sample = measure(link, stats, up)
      if (!up) tunePlayout(link, sample)
      relay ||= sample.relay
      rtt = Math.max(rtt, sample.rtt)
      loss = Math.max(loss, sample.loss)
      const level = Math.max(Number($('budget').value), nextLevel(link, sample))
      worst = Math.max(worst, level)
      if (up) {
        await applySender(link, level, !!display).catch(() =>
          note(t('تغییر کیفیت پشتیبانی نشد', 'Adaptation unavailable')),
        )
      } else {
        if (sample.volume > peak) {
          peak = sample.volume
          active = id
        }
        const member = state?.members[id]
        if (
          ui.online &&
          state?.route === 'sfu' &&
          member?.allowed &&
          (member.sharing || member.camera !== false) &&
          !link.paused &&
          !link.requestedPause &&
          level !== 3 &&
          !document.hidden
        ) {
          if (needsKeyframe(link, stats, performance.now()))
            send({ op: 'keyframe', target: id })
        } else link.decode = undefined
      }
    }
    if (session !== uid || roster !== state) return
    speaker = trackSpeaker(active, performance.now())
    updateVideos()
    const count = field.record(uid, state, reports, worst, rtt, loss)
    if (count) {
      $('saveTest').disabled = false
      $('progress').textContent =
        t('نمونه‌های ثبت‌شده', 'Samples collected') + ' ' + count + ' / 450'
    }
    for (const [id, tile] of tiles)
      tile.box.classList.toggle('speaking', id === active)
    const label = t(
      ['عادی', 'کاهش کیفیت', 'کم‌مصرف', 'اولویت صدا'],
      ['Normal', 'Reduced', 'Low data', 'Audio first'],
    )[worst]
    $('quality').dataset.level = String(worst)
    const delay = Math.round(rtt * 1000)
    const percent = (loss * 100).toFixed(1)
    $('quality').textContent = reports.length
      ? [
          label,
          relay ? 'TURN' : '',
          t(delay + ' میلی‌ثانیه', delay + ' ms'),
          t('افت ' + percent + '٪', percent + '% loss'),
        ]
          .filter(Boolean)
          .join(' · ')
      : ''
  }
  async function schedule() {
    try {
      if (
        uid &&
        ws?.readyState === WebSocket.OPEN &&
        performance.now() - lastSignal > 16000
      )
        checkPath(false)
      if (uid) await monitor()
    } catch {
      if (uid) note(t('آمار شبکه در دسترس نیست', 'Network stats unavailable'))
    } finally {
      const recovering = [direct?.down, direct, ...links.values()].some(
        (link) => link?.level === 3 || link?.urgent,
      )
      setTimeout(schedule, recovering ? 1000 : 2000)
    }
  }
  schedule()

  $('retryMedia').onclick = () => {
    note(t('تلاش برای بازیابی رسانه…', 'Restarting ICE…'))
    repairPaths(true)
  }
  return { record, consent: (on) => send({ op: 'consent', on }) }
}
