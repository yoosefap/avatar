import { ui, t } from './ui.js'
const $ = (id) => document.getElementById(id)
export function setupLobby({ room, created, prepare, stopped, note, join }) {
  let classroom = false
  const pressed = (id, b) => $(id).setAttribute('aria-pressed', String(b))
  function mode(on) {
    classroom = on
    pressed('classroom', on)
    pressed('meeting', !on)
    $('topology').hidden = on || !!room
    $('protection').hidden = on || !!room || $('topology').value === 'sfu'
    $('mediaTrust').textContent =
      !room && !on && $('topology').value === 'p2p'
        ? t(
            'فقط دو نفر، بدون انتقال رسانه به سرور SFU.',
            'Two people only. Media cannot switch to the SFU.',
          )
        : t(
            'در مسیر سرور، صدا و تصویر برای سرور قابل دسترسی است و رمزنگاری سرتاسری ندارد.',
            'On the SFU path the server can access media. There is no end-to-end encryption on that path.',
          )
    $('hint').textContent = room
      ? t(
          'در تماس مستقیم ممکن است IP شما برای طرف مقابل نمایان شود.',
          'Direct calls may expose your IP address to the other person.',
        )
      : on
        ? t(
            'کلاس تا ۴۸ نفر. در کلاس کامل، مدرس و دو نفر دیگر می‌توانند هم‌زمان صحبت کنند.',
            'Up to 48 participants. In a full class, the teacher and two guests can publish at once.',
          )
        : $('topology').value !== 'sfu'
          ? t(
              'تماس مستقیم ممکن است IP شما را به طرف مقابل نشان دهد. برای نظارت، گزینهٔ سرور را انتخاب کنید.',
              'Direct calls may expose your IP to the other person. Use SFU for media moderation.',
            )
          : t(
              'جلسه تا ۱۲ نفر. همه می‌توانند صدا و تصویر بفرستند.',
              'Up to 12 participants. Everyone can share audio and video.',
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

  $('start').onsubmit = async (e) => {
    e.preventDefault()
    if (stopped()) {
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
        $('key').value = ''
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
        if (res.status === 429) {
          note(t('ظرفیت اتاق‌های سرور تکمیل است', 'Room capacity reached'))
          ui.joining = false
          $('enter').disabled = false
          return
        }
        if (!res.ok) throw Error()
        let owner
        ;({ room, owner } = await res.json())
        created(room, owner)
        sessionStorage.setItem('host-' + room, owner)
        history.replaceState(null, '', '#' + room)
      }
      await prepare()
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
}
