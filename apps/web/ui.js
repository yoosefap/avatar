import { reactive } from 'vue'
export const english = localStorage.lang === 'en'
export const t = (fa, en) => (english ? en : fa)
export const ui = reactive({
  host: false,
  online: false,
  recording: false,
  announced: false,
  busy: false,
  since: 0,
})
