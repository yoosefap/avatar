<script setup>
import { ref } from 'vue'
import {
  ShieldCheck,
  Video,
  GraduationCap,
  Camera,
  UserRound,
} from '@lucide/vue'
import { t, ui } from './ui.js'
import Landscape from './Landscape.vue'
const name = ref(sessionStorage.displayName || '')
const invited = !!location.hash.slice(1)
</script>
<template>
  <main id="lobby">
    <section class="setup">
      <h1>
        {{
          invited
            ? t('ورود به جلسه', 'Join the meeting')
            : t('آمادهٔ گفت‌وگو؟', 'Ready to meet?')
        }}
      </h1>
      <p>
        {{
          t(
            'نامتان را وارد کنید و صدا و تصویر را بررسی کنید.',
            'Enter your name and check your camera and microphone.',
          )
        }}
      </p>
      <form id="start">
        <label for="name" data-en="Display name">نام نمایشی</label>
        <input
          id="name"
          dir="auto"
          required
          maxlength="40"
          autocomplete="given-name"
          v-model="name"
          :placeholder="t('نام شما', 'Your name')"
        />
        <div id="mode" class="row">
          <button type="button" id="meeting" aria-pressed="true">
            <Video />{{ t('جلسه', 'Meeting') }}</button
          ><button type="button" id="classroom" aria-pressed="false">
            <GraduationCap />{{ t('کلاس درس', 'Classroom') }}
          </button>
        </div>
        <select id="topology" aria-label="مسیر تماس / Call mode">
          <option value="sfu" data-en="Server (SFU)">از طریق سرور (SFU)</option>
          <option
            selected
            value="auto"
            data-en="Automatic · direct until a third joins"
          >
            خودکار · مستقیم تا ورود نفر سوم
          </option>
          <option value="p2p" data-en="Direct · two people only">
            مستقیم · فقط دو نفر (P2P)
          </option>
        </select>
        <label id="protection" for="protectedAudio">
          <input type="checkbox" id="protectedAudio" />
          <span>
            {{
              t(
                'جبران افت صدای تماس مستقیم',
                'Protect direct audio from packet loss',
              )
            }}
            <small>{{
              t(
                'برای شبکهٔ ناپایدار با پهنای باند کافی، مصرف داده بیشتر می‌شود.',
                'Uses more data. Choose this for lossy links with spare bandwidth.',
              )
            }}</small>
          </span>
        </label>
        <p id="hint"></p>
        <small id="mediaTrust"></small>
        <div id="auth" hidden>
          <label for="key" data-en="Room creation key">کلید ساخت اتاق</label
          ><input id="key" type="password" dir="ltr" autocomplete="off" />
        </div>
        <button
          class="primary"
          id="enter"
          :aria-busy="ui.joining"
          :disabled="ui.joining || ui.preparing"
        ></button>
      </form>
    </section>
    <section>
      <div class="preview">
        <Landscape />
        <div class="portrait">
          {{ Array.from(name.trim())[0] || ''
          }}<UserRound v-if="!name.trim()" :size="52" />
        </div>
        <small class="previewTag"
          ><Camera />{{ t('پیش‌نمایش شما', 'Your preview') }}</small
        >
        <video id="preview" muted autoplay playsinline hidden></video>
        <button id="check" :disabled="ui.preparing" :aria-busy="ui.preparing">
          {{
            ui.preparing
              ? t('در حال بررسی دسترسی…', 'Checking access…')
              : t('بررسی دوربین و میکروفون', 'Check camera and mic')
          }}
        </button>
      </div>
      <div class="devices">
        <select id="camera" aria-label="دوربین / Camera" hidden></select
        ><select id="mic" aria-label="میکروفون / Mic" hidden></select>
      </div>
      <p class="privacy">
        <ShieldCheck />
        {{
          t(
            'تا پیش از ورود، فقط خودتان این تصویر را می‌بینید.',
            'Only you can see this preview before joining.',
          )
        }}
      </p>
    </section>
  </main>
</template>
