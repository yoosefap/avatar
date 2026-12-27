import { setupLobby } from './lobby.js'
import { setupDevices } from './devices.js'
import { frameGate } from './frames.js'
import {
  continuity,
  stalled,
  needsKeyframe,
  reconnectPolicy,
} from './continuity.js'
import {
  selectedVideos,
  speakerTracker,
  promotionDelay,
} from './subscriptions.js'
import { ui, t, english } from './ui.js'
import { recordingSession } from './recording-session.js'
import { connectSfu, selectLayer } from './sfu.js'
import { directLink } from './direct.js'
import { diagnostics } from './diagnostics.js'
import { participantRow } from './participants.js'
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
  const field = diagnostics()
  const el = (tag, text = '') => {
    const e = document.createElement(tag)
    e.textContent = text
    return e
  }
  let ice = {},
    simulcast = false
  let room = location.hash.slice(1),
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
  const issue = () =>
    note(t('دسترسی دستگاه را بررسی کنید', 'Check device access'))
  const { record, stopRecording, updateRecording, isCapturing } =
    recordingSession({
      mine,
      roster: () => state.members,
      send,
      tiles,
      local,
      note,
    })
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
  const prepare = setupDevices({
    kinds,
    buttons,
    issue,
    track,
    allowed: () => !stopped && (!uid || mine()?.allowed),
    sharing: () => !!display,
    controls,
    local,
    replaceLocal,
  })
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
      const low =
        !!link.videoTracks &&
        !pause &&
        (Number($('budget').value) === 2 || link.level >= 1)
      if (low && !link.requestedPause && performance.now() < link.retryLayer)
        continue
      if (pause === link.requestedPause && low === !!link.requestedLow) continue
      link.requestedLow = low
      send({
        op: 'video',
        target: id,
        on: !pause,
        ...(low ? { low: true } : {}),
      })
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
  const pending = new Map()
  function syncRoute(previousMembers) {
    const { route, epoch, members } = state
    const previous = $('route').textContent
    const ids = Object.keys(members).filter((id) => id !== uid)
    $('route').textContent =
      route === 'switching'
        ? t('انتقال به سرور…', 'Switching to SFU…')
        : route.toUpperCase()
    $('route').title =
      route === 'p2p'
        ? t('مسیر رسانه بین دو مرورگر است.', 'Browser-to-browser media path.')
        : t('سرور به رسانه دسترسی دارد.', 'The SFU can access media.')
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
    for (const id of pending.keys()) if (!members[id]?.allowed) drop(id)
    for (const target of ['self', ...ids]) {
      if (
        state.classroom &&
        !members[target === 'self' ? uid : target].allowed
      ) {
        drop(target)
        const tile = tiles.get(target)
        if (tile) tile.frames.show(null, false)
        continue
      }
      if (links.has(target) || pending.has(target)) continue
      const start = () => {
        pending.delete(target)
        if (!state || stopped || !ui.online || links.has(target)) return
        if (
          state.classroom &&
          target !== 'self' &&
          !state.members[target]?.allowed
        )
          return
        connect(target).catch(() => {
          if (state?.epoch === epoch && epoch) send({ op: 'abort', epoch })
          else if (state?.route === 'sfu') note(errors.negotiation)
        })
      }
      const delay = state.classroom
        ? promotionDelay(members, previousMembers, uid, target)
        : 0
      if (delay) pending.set(target, setTimeout(start, delay))
      else start()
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
    clearTimeout(pending.get(target))
    pending.delete(target)
    const l = links.get(target)
    if (!l) return
    links.delete(target)
    clearTimeout(l.timer)
    l.pc.close()
  }
  function connect(target) {
    return connectSfu(target, {
      links,
      ice,
      request: ++serial,
      largeClass: state.classroom && Object.keys(state.members).length > 16,
      simulcast,
      source,
      route: () => state?.route,
      epoch: () => state?.epoch,
      attach,
      send,
      tiles,
      recover,
      updateVideos,
      note,
      connected: () => {
        retry = 0
      },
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
      if (
        !state.members[id] ||
        (state.classroom && publishing && !state.members[id].allowed)
      ) {
        drop(id)
        tile.frames.dispose()
        tile.box.remove()
        tiles.delete(id)
        audioOnly.delete(id)
      }
    for (const [id, m] of Object.entries(state.members)) {
      const { row, label } = participantRow({
        id,
        member: m,
        host: me.host,
        self: id === uid,
        sfu: state.route === 'sfu',
        hidden: audioOnly.has(id),
        send,
        toggle: () => {
          if (!audioOnly.delete(id)) audioOnly.add(id)
          updateVideos()
          render()
        },
      })
      $('members').append(row)
      if (state.classroom && publishing && !m.allowed) continue
      const tile = tileFor(id)
      tile.letter.textContent = Array.from(m.name)[0]
      tile.label.textContent = label
      if (id !== uid) {
        if (state.route === 'sfu' && links.has(id))
          attach(id, links.get(id).stream)
        showRemote(id, tile.video.srcObject)
      }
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
    capacity: t('ظرفیت اتصال تکمیل است', 'Connection limit reached'),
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
          if (mine()?.recording && !isCapturing())
            send({ op: 'record', on: false })
          field.resumed()
          note(t('ارتباط با اتاق بازیابی شد', 'Session resumed'))
          repairPaths(true)
        }
        break
      case 'joined':
        simulcast = m.simulcast === true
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
        const previousMembers = state?.members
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
        syncRoute(previousMembers)
        render()
        break
      }
      case 'video': {
        const l = links.get(m.target)
        if (l) {
          if (l.paused && m.on) l.videoGap = true
          l.paused = !m.on
          if (m.on && l.videoTracks) {
            selectLayer(l, !!m.low)
            if (l.requestedLow && !m.low) {
              l.requestedLow = false
              l.retryLayer = performance.now() + 5000
            }
          }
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
    for (const id of pending.keys()) drop(id)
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
  const retryDelay = reconnectPolicy()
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
      for (const id of pending.keys()) drop(id)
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
        retryDelay(retry, !!resumeToken, performance.now()),
      )
    }
    sock.onclose = lost
  }
  setupLobby({
    room,
    created: (id, key) => {
      room = id
      owner = key
    },
    prepare,
    stopped: () => stopped,
    note,
    join,
  })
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
        await applySender(
          link,
          level,
          !!display,
          state?.classroom ? Object.keys(state.members).length : 0,
        ).catch(() =>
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
