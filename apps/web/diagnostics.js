import { fieldLog } from './field.js'
import { t } from './ui.js'
const $ = (id) => document.getElementById(id)
export function diagnostics() {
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
    const a = document.createElement('a')
    a.href = url
    a.download = 'avatar-field-' + Date.now() + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }

  return field
}
