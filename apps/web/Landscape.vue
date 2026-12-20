<template>
  <svg
    class="horizon"
    viewBox="0 0 720 510"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stop-color="#17234b" />
        <stop offset=".48" stop-color="#4664ae" />
        <stop offset=".75" stop-color="#eca993" />
        <stop offset="1" stop-color="#ffc589" />
      </linearGradient>
      <linearGradient id="lake" x2="0" y2="1">
        <stop stop-color="#f8b49f" />
        <stop offset=".36" stop-color="#6387b4" />
        <stop offset="1" stop-color="#183962" />
      </linearGradient>
      <radialGradient id="glow">
        <stop stop-color="#ffd4bc" stop-opacity=".85" />
        <stop offset="1" stop-color="#ffc6b4" stop-opacity="0" />
      </radialGradient>
    </defs>
    <path fill="url(#sky)" d="M0 0H720V510H0Z" />
    <circle
      v-for="i in 85"
      :key="i"
      :cx="(i * 247.7) % 720"
      :cy="(i * i * 37.2) % 246"
      :r="0.4 + (i % 4) * 0.24"
      fill="#fff"
      :opacity="0.25 + (i % 5) * 0.12"
    />
    <circle cx="542" cy="266" r="152" fill="url(#glow)" />
    <circle cx="542" cy="266" r="42" fill="#ffead2" />
    <path
      fill="#626399"
      d="M0 212L87 254 192 221 247 277 295 263 407 315 488 279 512 291 625 241 720 277V380H0Z"
    />
    <path
      fill="#384f85"
      d="M0 186L67 242 120 258 174 303 256 289 342 331 388 329 482 347 583 298 627 301 720 249V378H0Z"
    />
    <path fill="url(#lake)" d="M0 348H720V510H0Z" />
    <path
      d="M388 353h220m-132 7h94m-121 9h109m-36 11h49m-277-15h89m-93 15h53m-81 19h198"
      stroke="#ffe0bf"
      stroke-width="2"
      opacity=".45"
    />
    <path
      fill="#193461"
      d="M0 256Q78 293 153 353L310 373 0 401ZM720 286L629 336 561 351 714 360Z"
    />
    <path fill="#101f41" d="M0 332L181 398 265 411 336 474 720 364V510H0Z" />
    <g fill="#0c1937">
      <path
        v-for="i in 54"
        :key="i"
        :transform="
          'translate(' +
          (i * 14 - 18) +
          ' ' +
          (405 + 110 * Math.sin((i / 54) * Math.PI)) +
          ') scale(' +
          (0.32 + ((i * 7) % 13) / 16) +
          ')'
        "
        d="M-4 30V0H-30L-14-31H-23L-10-60H-17L0-108 17-60H10L23-31H14L30 0H4V30Z"
      />
      <path d="M0 420Q410 564 720 395V510H0Z" />
    </g>
  </svg>
</template>
