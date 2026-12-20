<script setup>
import { onMounted, ref, computed, onUnmounted } from 'vue'
import { Moon, Sun, AudioLines, Languages } from '@lucide/vue'
import Lobby from './Lobby.vue'
import Meeting from './Meeting.vue'
import { ui, t, english } from './ui.js'
import { startSession } from './app.js'
const dark = ref(localStorage.theme === 'dark')
function toggleTheme() {
  dark.value = !dark.value
  document.body.classList.toggle('dark', dark.value)
  localStorage.theme = dark.value ? 'dark' : 'light'
}
function switchLanguage() {
  localStorage.lang = english ? 'fa' : 'en'
  location.reload()
}
const now = ref(Date.now())
const clock = computed(() =>
  new Date(Math.max(0, now.value - ui.since)).toISOString().slice(11, 19),
)
let session, timer
onMounted(() => {
  document.body.classList.toggle('dark', dark.value)
  session = startSession()
  timer = setInterval(() => (now.value = Date.now()), 1000)
})
onUnmounted(() => clearInterval(timer))
</script>
<template>
  <header>
    <strong
      ><span class="mark"><AudioLines :size="27" /></span
      >{{ t('آواتار', 'Avatar') }}</strong
    >
    <div class="row indicators">
      <span v-if="ui.announced" class="live" role="status"
        >● {{ t('در حال ضبط', 'Recording') }}</span
      >
      <time v-if="ui.since" dir="ltr">{{ clock }}</time>
      <output id="status" role="status"></output>
      <button
        id="theme"
        @click="toggleTheme"
        :aria-label="t('تغییر پوسته', 'Change theme')"
      >
        <Sun v-if="dark" /><Moon v-else />
      </button>
      <button id="lang" @click="switchLanguage">
        <Languages />{{ english ? 'فا' : 'EN' }}
      </button>
    </div>
  </header>
  <Lobby />
  <Meeting @record="session.record()" @consent="session.consent($event)" />
</template>
