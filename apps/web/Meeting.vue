<script setup>
import { ref } from 'vue'
import {
  SlidersHorizontal,
  Mic,
  MicOff,
  Camera,
  CameraOff,
  ScreenShare,
  ScreenShareOff,
  Hand,
  PhoneOff,
  PanelRight,
  CircleDot,
  Square,
  Users,
  MessageCircle,
  Maximize,
  Link2,
  RefreshCw,
  Activity,
  Settings2,
  Send,
} from '@lucide/vue'
import { ui, t } from './ui.js'
const panel = ref(!matchMedia('(max-width:760px)').matches)
const tools = ref(false)
const expanded = ref(false)
const emit = defineEmits(['record', 'consent'])
function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.getElementById('grid').requestFullscreen()
}
const canShare = !!navigator.mediaDevices?.getDisplayMedia
const canExpand = !!document.fullscreenEnabled
</script>
<template>
  <main id="call" hidden>
    <div v-if="ui.requested" class="consent" role="status">
      <span v-if="!ui.consent">{{
        t(
          'میزبان می‌خواهد صدا و تصویر جلسه را روی دستگاه خود ذخیره کند. موافقید؟',
          'Let the host save meeting audio and video on their device?',
        )
      }}</span>
      <span v-else-if="!ui.announced">{{
        t('در انتظار موافقت همه با ضبط…', 'Waiting for everyone to consent…')
      }}</span>
      <button
        v-if="!ui.consent"
        id="acceptRecord"
        class="primary"
        @click="emit('consent', true)"
      >
        {{ t('موافقم', 'Allow recording') }}
      </button>
      <button v-if="!ui.owner" id="denyRecord" @click="emit('consent', false)">
        {{
          ui.consent
            ? t('لغو رضایت', 'Withdraw consent')
            : t('مخالفم', 'Decline')
        }}
      </button>
    </div>
    <div
      v-if="ui.since && !ui.online"
      role="status"
      class="recoverBanner"
      aria-busy="true"
    >
      {{ t('در حال اتصال مجدد به اتاق…', 'Reconnecting to the room…') }}
    </div>
    <div class="row top" :class="{ tools }">
      <div class="roomInfo">
        <div class="row">
          <b id="roomTitle"></b><output id="route" aria-live="polite"></output>
        </div>
        <span id="quality" dir="auto"></span>
      </div>
      <button
        id="networkTools"
        :aria-expanded="tools"
        @click="tools = !tools"
        :aria-label="t('تنظیمات تماس', 'Call settings')"
      >
        <Settings2 />
      </button>
      <button
        id="panel"
        :aria-pressed="panel"
        :aria-label="t('حاضران و پیام‌ها', 'Participants and chat')"
        @click="panel = !panel"
      >
        <PanelRight />
      </button>
      <button
        v-if="canExpand"
        @click="fullscreen"
        :aria-label="t('تمام صفحه', 'Fullscreen')"
      >
        <Maximize />
      </button>
      <div class="toolGroup">
        <select id="budget" aria-label="مصرف اینترنت / Network preference">
          <option value="0" data-en="Automatic">کیفیت خودکار</option>
          <option value="2" data-en="Save data">مصرف کم</option>
          <option value="3" data-en="Prioritize audio">
            اولویت با صدا
          </option></select
        ><button
          id="retryMedia"
          :title="t('بازیابی رسانه', 'Reconnect media')"
          :aria-label="t('بازیابی رسانه', 'Reconnect media')"
        >
          <RefreshCw />
        </button>
        <button
          id="diagnose"
          :title="t('آزمون تماس', 'Test call')"
          :aria-label="t('آزمون تماس', 'Test call')"
        >
          <Activity />
        </button>
      </div>
      <button id="invite" class="primary">
        <Link2 />{{ t('دعوت', 'Invite') }}
      </button>
      <button id="lock" hidden></button
      ><button id="end" hidden data-en="End for all">پایان برای همه</button>
    </div>
    <dialog id="field">
      <h3 data-en="Two-device test">آزمون دو دستگاه</h3>
      <p
        data-en="Choose your network on each device. Start both tests, speak and move for at least 60 seconds. Save both reports before leaving."
      >
        روی هر دستگاه شبکه را انتخاب و آزمون را شروع کنید. دست‌کم ۶۰ ثانیه صحبت
        و حرکت کنید. پیش از خروج هر دو گزارش را ذخیره کنید.
      </p>
      <p
        data-en="Times, temporary participant IDs and quality metrics stay on this device. No recordings or IP addresses."
      >
        زمان، شناسه‌های موقت شرکت‌کنندگان و آمار کیفیت روی همین دستگاه می‌ماند.
        صدا، تصویر و IP ذخیره نمی‌شوند.
      </p>
      <select id="network" aria-label="شبکه / Network">
        <option value="wifi" data-en="Wi-Fi">وای‌فای</option>
        <option value="mobile" data-en="Mobile data">اینترنت همراه</option>
        <option value="wired" data-en="Ethernet">کابل شبکه</option>
        <option value="lab" data-en="Laboratory">آزمایشگاه</option>
      </select>
      <button id="beginTest" class="primary" data-en="Start test">
        شروع آزمون
      </button>
      <button id="saveTest" disabled data-en="Save JSON">ذخیرهٔ گزارش</button>
      <button id="closeTest" data-en="Back to call">بازگشت به تماس</button>
      <p id="progress" dir="auto"></p>
    </dialog>
    <div class="stage" :class="{ wide: !panel }">
      <section id="grid"></section>
      <aside v-show="panel">
        <h3>
          <Users /> <span data-en="Participants">حاضران</span> ·
          <span id="total"></span>
        </h3>
        <small id="publishers" hidden></small>
        <div id="members"></div>
        <h3><MessageCircle /> {{ t('گفت‌وگو', 'Chat') }}</h3>
        <div id="messages" role="log"></div>
        <div class="emptyChat">
          <MessageCircle :size="30" />{{
            t('اولین پیام را بفرستید', 'Start the conversation')
          }}
        </div>
        <form id="chat" class="row">
          <input
            id="text"
            :placeholder="t('پیام بنویسید…', 'Write a message…')"
            required
            maxlength="500"
            dir="auto"
            aria-label="پیام / Message"
          /><button class="primary" :aria-label="t('ارسال', 'Send')">
            <Send />
          </button>
        </form>
      </aside>
    </div>
  </main>
  <footer id="bar" hidden :class="{ expanded }">
    <button
      id="devicesToggle"
      :aria-pressed="expanded"
      @click="expanded = !expanded"
      :aria-label="t('تنظیمات دستگاه', 'Device settings')"
    >
      <SlidersHorizontal />
    </button>
    <button id="audio" :aria-pressed="ui.audio" :disabled="!ui.canPublish">
      <Mic v-if="ui.audio" /><MicOff v-else />{{
        ui.audio ? t('قطع صدا', 'Mute') : t('وصل صدا', 'Unmute')
      }}
    </button>
    <button
      id="video"
      :aria-pressed="ui.video"
      :disabled="!ui.canPublish || ui.sharing"
    >
      <Camera v-if="ui.video" /><CameraOff v-else />{{
        ui.video ? t('قطع تصویر', 'Camera off') : t('وصل تصویر', 'Camera on')
      }}
    </button>
    <button
      id="share"
      v-show="ui.since && canShare"
      :aria-pressed="ui.sharing"
      :disabled="!ui.canPublish || ui.picking"
      :aria-busy="ui.picking"
    >
      <ScreenShareOff v-if="ui.sharing" /><ScreenShare v-else />{{
        ui.sharing
          ? t('توقف اشتراک', 'Stop sharing')
          : t('اشتراک صفحه', 'Share screen')
      }}
    </button>
    <button id="hand" v-show="ui.since" :aria-pressed="ui.hand">
      <Hand />{{
        ui.hand
          ? t('پایین آوردن دست', 'Lower hand')
          : t('بالا بردن دست', 'Raise hand')
      }}
    </button>
    <button id="listen" data-en="Enable sound" hidden>پخش صدا</button>
    <button
      v-show="ui.host && (!ui.requested || ui.owner)"
      id="record"
      :class="{ live: ui.recording }"
      @click="emit('record')"
      :aria-busy="ui.busy"
      :disabled="ui.busy || !ui.online"
    >
      <Square v-if="ui.recording" /><CircleDot v-else />{{
        ui.recording
          ? t('توقف ضبط', 'Stop recording')
          : ui.owner
            ? t('لغو درخواست', 'Cancel request')
            : t('ضبط جلسه', 'Record')
      }}
    </button>
    <button id="leave" v-show="ui.since">
      <PhoneOff />{{ t('خروج', 'Leave') }}
    </button>
  </footer>
</template>
