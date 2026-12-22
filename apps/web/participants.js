import { t } from './ui.js'

export function participantRow({
  id,
  member,
  host,
  self,
  sfu,
  hidden,
  toggle,
  send,
}) {
  const row = document.createElement('div')
  row.className = 'row'
  const badge = document.createElement('i')
  badge.textContent = Array.from(member.name)[0]
  badge.setAttribute('aria-hidden', 'true')
  const name = document.createElement('span')
  name.textContent =
    (member.hand ? '✋ ' : member.sharing ? '▣ ' : '') +
    member.name +
    (member.host ? t(' · میزبان', ' · Host') : '')
  name.title = name.textContent
  row.append(badge, name)
  const group = document.createElement('div')
  group.className = 'memberActions'
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', member.name)
  function action(title, fn) {
    const button = document.createElement('button')
    button.textContent = title
    button.onclick = fn
    group.append(button)
  }
  if (!self) {
    if (sfu && member.allowed)
      action(hidden ? t('تصویر', 'Video') : t('فقط صدا', 'Audio only'), toggle)
    if (host && !member.host) {
      if (sfu)
        action(member.allowed ? t('قطع', 'Block') : t('اجازه', 'Allow'), () =>
          send({ op: 'permit', target: id, on: !member.allowed }),
        )
      action(t('اخراج', 'Remove'), () => send({ op: 'kick', target: id }))
      group.lastElementChild.className = 'removeMember'
    }
  }
  if (group.childElementCount) row.append(group)
  return { row, label: name.textContent }
}
