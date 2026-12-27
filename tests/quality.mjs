import test from 'node:test'
import assert from 'node:assert/strict'
import { promotionDelay } from '../apps/web/subscriptions.js'
import { preferRed } from '../apps/web/direct.js'
import {
  classify,
  directAudioProbe,
  applySender,
  measure,
  nextLevel,
  tunePlayout,
} from '../apps/web/quality.js'

test('direct repair preserves Opus and refuses asymmetric or unsupported RED', () => {
  const opus = { mimeType: 'audio/opus', clockRate: 48000 }
  const red = { mimeType: 'audio/red', clockRate: 48000 }
  const api = (codecs) => ({ getCapabilities: () => ({ codecs }) })
  const both = api([opus, red])
  let order
  const tr = {
    setCodecPreferences: (codecs) => {
      order = codecs
    },
  }
  assert.equal(
    preferRed(tr, { RTCRtpReceiver: both, RTCRtpSender: api([opus]) }),
    false,
  )
  assert.equal(order, undefined)
  assert.equal(
    preferRed({}, { RTCRtpReceiver: both, RTCRtpSender: both }),
    false,
  )
  assert.equal(
    preferRed(tr, { RTCRtpReceiver: both, RTCRtpSender: both }),
    true,
  )
  assert.deepEqual(order, [red, opus])
})

test('redundant copies do not trigger late-packet buffering', () => {
  const receiver = {
    track: { kind: 'audio' },
    jitterBufferTarget: null,
    getParameters: () => ({ codecs: [{ mimeType: 'audio/red' }] }),
  }
  const link = { preferRed: true, pc: { getReceivers: () => [receiver] } }
  const sample = { freshAudio: true, discarded: 0.9, audioLoss: 0.25 }
  tunePlayout(link, sample)
  assert.equal(receiver.jitterBufferTarget, 0)
  tunePlayout(link, { ...sample, concealed: 0.08 })
  assert.equal(receiver.jitterBufferTarget, 32)
  tunePlayout(link, { ...sample, audioJitter: 0.08 })
  assert.equal(receiver.jitterBufferTarget, 80)
  tunePlayout(link, { moved: true })
  assert.equal(receiver.jitterBufferTarget, null)
})

test('simulcast shares a fixed video budget and pauses both encodings', async () => {
  let encodings = [{ rid: 'q' }, { rid: 'f' }]
  const video = {
    track: { readyState: 'live' },
    getParameters: () => ({ encodings }),
    setParameters: async (params) => {
      encodings = params.encodings
    },
  }
  const link = { senders: { video } }
  await applySender(link, 0, false)
  assert.deepEqual(
    encodings.map((e) => e.maxBitrate),
    [150000, 750000],
  )
  assert.deepEqual(
    encodings.map((e) => e.scaleResolutionDownBy),
    [2, 1],
  )
  await applySender(link, 2, false)
  assert.equal(
    encodings.reduce((n, e) => n + e.maxBitrate, 0),
    165000,
  )
  await applySender(link, 3, false)
  assert(encodings.every((e) => !e.active))
  await applySender(link, 0, true)
  assert(encodings.every((e) => e.active))
  assert.equal(
    encodings.reduce((n, e) => n + e.maxBitrate, 0),
    1800000,
  )
})

test('a direct audio probe keeps the same sender and restores the cap on expiry', async () => {
  const caps = []
  const audio = {
    track: {},
    getParameters: () => ({ encodings: [{}] }),
    setParameters: async (p) => caps.push(p.encodings[0].maxBitrate),
  }
  const link = { senders: { audio, video: {} } }
  await applySender(link, 3, false)
  const now = performance.now()
  link.audioCapSince = now - 3000
  directAudioProbe(
    link,
    {
      audioHeadroom: true,
      freshAudio: true,
      reportMs: 2500,
      audioLoss: 0.11,
      audioJitter: 0.01,
    },
    now,
  )
  await applySender(link, 3, false)
  directAudioProbe(link, { audioHeadroom: true }, now + 9000)
  await applySender(link, 3, false)
  assert.deepEqual(caps, [16000, 24000, 16000])
})

test('direct speech headroom needs a fresh, sustained audio report and expires', () => {
  const link = { audioCap: 16000, audioCapSince: 0, applied: 3 }
  function report(timestamp, now, loss, bitrate = 500000, pair = 'p') {
    const stats = new Map([
      ['t', { type: 'transport', selectedCandidatePairId: pair }],
      [pair, { currentRoundTripTime: 0.06, availableOutgoingBitrate: bitrate }],
      [
        'a',
        {
          type: 'remote-inbound-rtp',
          kind: 'audio',
          id: 'a',
          timestamp,
          fractionLost: loss,
          jitter: 0.004,
        },
      ],
    ])
    directAudioProbe(link, measure(link, stats, true), now)
  }
  report(1000, 1000, 0.12)
  report(1800, 1800, 0.12)
  report(4000, 4000, 0.12, 60000)
  assert(!link.repairUntil)
  report(7000, 7000, 0.12)
  assert.equal(link.repairUntil, 15500)
  report(7000, 9000, 0.12)
  assert.equal(link.repairUntil, 15500)
  report(7000, 15500, 0.12)
  assert.equal(link.repairUntil, 0)
  report(17000, 17000, 0.12)
  assert.equal(link.repairUntil, 0)
  report(48000, 48000, 0.12)
  report(50000, 50000, 0.12)
  assert(link.repairUntil > 50000)
  report(52000, 52000, 0.12, 500000, 'new')
  assert.equal(link.repairUntil, 0)
})

test('direct probes back off on rising loss, jitter and capacity pressure', () => {
  const good = {
    audioHeadroom: true,
    freshAudio: true,
    reportMs: 2500,
    audioLoss: 0.12,
    audioJitter: 0.002,
  }
  for (const stop of [
    { audioLoss: 0.16 },
    { audioJitter: 0.05 },
    { audioLoss: 0.05 },
    { audioHeadroom: false },
  ]) {
    const link = { audioCap: 16000, audioCapSince: 0 }
    directAudioProbe(link, good, 5000)
    assert(link.repairUntil > 5000)
    directAudioProbe(link, { ...good, ...stop }, 7500)
    assert.equal(link.repairUntil, 0)
    directAudioProbe(link, good, 10000)
    assert.equal(link.repairUntil, 0)
  }
})

test('audio playout isolates late packets, loss, resets and path changes', () => {
  const changes = []
  const audio = {
    track: { kind: 'audio' },
    set jitterBufferTarget(v) {
      changes.push(v)
    },
  }
  const link = {
    pc: { getReceivers: () => [{ track: { kind: 'video' } }, audio] },
  }
  function read(received, lost, discarded, pair = 'a') {
    const stats = new Map([
      ['t', { type: 'transport', selectedCandidatePairId: pair }],
      [
        'a1',
        {
          type: 'inbound-rtp',
          id: 'a1',
          kind: 'audio',
          packetsReceived: received,
          packetsLost: lost,
          packetsDiscarded: discarded,
          jitter: 0,
        },
      ],
      [
        'v1',
        {
          type: 'inbound-rtp',
          id: 'v1',
          kind: 'video',
          packetsReceived: received,
          packetsLost: received,
          jitter: 0.2,
        },
      ],
    ])
    tunePlayout(link, measure(link, stats, false))
  }
  read(0, 0, 0)
  read(100, 0, 0)
  read(110, 40, 9)
  assert.deepEqual(changes, [])
  read(200, 50, 9)
  read(300, 50, 11)
  read(400, 60, 11)
  read(500, 60, 11)
  read(600, 60, 11)
  read(0, 0, 0)
  read(100, 0, 0)
  read(200, 0, 0)
  assert.deepEqual(changes, [32, 80, 32])
  read(300, 0, 0)
  read(400, 0, 5)
  read(500, 50, 10, 'b')
  assert.deepEqual(changes, [32, 80, 32, null, 80, null])
})

test('playout hints are optional and avoid stale pressure during outages', () => {
  const jitter = { freshAudio: true, audioJitter: 0.04 }
  const receiver = { track: { kind: 'audio' } }
  const link = { pc: { getReceivers: () => [receiver] } }
  tunePlayout(link, jitter)
  assert(!('jitterBufferTarget' in receiver))
  Object.defineProperty(receiver, 'jitterBufferTarget', {
    configurable: true,
    set() {
      throw Error('unsupported')
    },
  })
  tunePlayout(link, jitter)
  assert.equal(link.playout, undefined)
  Object.defineProperty(receiver, 'jitterBufferTarget', {
    value: null,
    writable: true,
  })
  tunePlayout(link, { ...jitter, starved: true })
  assert.equal(receiver.jitterBufferTarget, null)
  tunePlayout(link, jitter)
  assert.equal(receiver.jitterBufferTarget, 80)
  for (let i = 0; i < 5; i++)
    tunePlayout(link, { freshAudio: true, audioJitter: 0.025 })
  assert.equal(receiver.jitterBufferTarget, 80)
})

test('loss uses intervals and handles resets', () => {
  const link = {}
  const read = (n, l) =>
    measure(
      link,
      new Map([
        [
          'a',
          { type: 'inbound-rtp', id: 'a', packetsReceived: n, packetsLost: l },
        ],
      ]),
      false,
    )
  assert.equal(read(900, 100).loss, 0)
  assert.equal(read(998, 102).loss, 0.02)
  assert.equal(read(10, 0).loss, 0)
})
test('a spike cannot switch video off and recovery is gradual', () => {
  const link = {}
  const bad = { loss: 0.14 }
  assert.equal(nextLevel(link, bad), 0)
  assert.equal(nextLevel(link, {}), 0)
  assert.equal(nextLevel(link, bad), 0)
  assert.equal(nextLevel(link, bad), 3)
  for (let i = 1; i <= 12; i++)
    assert.equal(nextLevel(link, {}), 3 - Math.floor(i / 4))
})
test('bandwidth, latency, jitter and stale reports', () => {
  assert.equal(classify({ available: 200000 }), 2)
  assert.equal(classify({ rtt: 0.3 }), 1)
  assert.equal(classify({ jitter: 0.2 }), 3)
  const stale = new Map([
    ['x', { kind: 'video', type: 'remote-inbound-rtp', fractionLost: 0.5 }],
  ])
  assert.equal(measure({ applied: 3 }, stale, true).loss, 0)
})

test('paused and application-limited encoders do not pin video to a low rate', () => {
  const sample = (applied, reason) =>
    measure(
      { applied },
      new Map([
        ['t', { type: 'transport', selectedCandidatePairId: 'p' }],
        ['p', { availableOutgoingBitrate: 98000, currentRoundTripTime: 0.02 }],
        [
          'v',
          {
            type: 'outbound-rtp',
            kind: 'video',
            qualityLimitationReason: reason,
          },
        ],
      ]),
      true,
    )
  assert.equal(classify(sample(3, 'bandwidth')), 0)
  assert.equal(classify(sample(1, 'none')), 0)
  assert.equal(classify(sample(0, 'bandwidth')), 3)
  assert.equal(classify(sample(0, undefined)), 3)
})

test('a constrained sender probes gradually and backs off on renewed loss', () => {
  const link = { level: 2 }
  for (let i = 0; i < 3; i++)
    assert.equal(nextLevel(link, { available: 170000 }), 2)
  assert.equal(nextLevel(link, { available: 170000 }), 1)
  assert.equal(nextLevel(link, { available: 170000, loss: 0.12 }), 1)
  assert.equal(nextLevel(link, { available: 170000, loss: 0.12 }), 3)
  for (let i = 0; i < 10; i++) assert.equal(nextLevel(link, { rtt: 1 }), 3)
})

test('a path switch isolates loss windows and stages video recovery', () => {
  const link = {}
  function read(pair, received, lost) {
    const stats = new Map([
      ['t', { type: 'transport', selectedCandidatePairId: pair }],
      [
        'a',
        {
          type: 'inbound-rtp',
          id: 'a',
          packetsReceived: received,
          packetsLost: lost,
        },
      ],
    ])
    return nextLevel(link, measure(link, stats, false))
  }
  assert.equal(read('wifi', 20, 0), 0)
  assert.equal(read('wifi', 40, 20), 0)
  assert.equal(read('cell', 60, 40), 1)
  assert.equal(read('cell', 80, 40), 1)
  assert.equal(read('cell', 100, 40), 0)
  assert.equal(read('wifi', 120, 40), 1)
  assert.equal(read('wifi', 140, 50), 1)
  assert.equal(read('wifi', 160, 60), 3)
  assert.equal(read('cell', 180, 60), 3)
})

test('one RTCP report cannot trigger two consecutive loss windows', () => {
  const link = {}
  function read(timestamp) {
    const report = {
      id: 'v',
      type: 'remote-inbound-rtp',
      timestamp,
      fractionLost: 0.3,
    }
    return nextLevel(link, measure(link, new Map([['v', report]]), true))
  }
  assert.equal(read(100), 0)
  assert.equal(read(100), 0)
  assert.equal(read(200), 0)
  assert.equal(read(300), 3)
})

test('two fresh healthy audio windows restore low video but never jump to full quality', () => {
  for (const up of [false, true]) {
    const link = { level: 3, applied: 3 }
    function read(timestamp) {
      const row = {
        id: 'a',
        kind: 'audio',
        type: up ? 'remote-inbound-rtp' : 'inbound-rtp',
        timestamp,
        packetsReceived: timestamp * 90,
        packetsLost: 0,
        fractionLost: 0,
      }
      return measure(link, new Map([['a', row]]), up)
    }
    read(1)
    assert.equal(nextLevel(link, read(2)), 3)
    assert.equal(nextLevel(link, { ...read(3), loss: 0.11 }), 3)
    assert.equal(nextLevel(link, read(4)), 3)
    assert.equal(nextLevel(link, read(4)), 3)
    assert.equal(nextLevel(link, read(5)), 3)
    // The usual four-window fallback still applies without consecutive fresh reports.
    assert.equal(nextLevel(link, read(6)), 2)
    const clean = { level: 3 }
    assert.equal(nextLevel(clean, read(7)), 3)
    assert.equal(nextLevel(clean, read(8)), 2)
    assert.equal(nextLevel(clean, read(9)), 2)
  }
})

test('severe sustained audio loss acts within a window, unlike a small sample or isolated video loss', () => {
  function step(kind, packets, lost) {
    const link = {}
    const read = (n) =>
      measure(
        link,
        new Map([
          [
            'track',
            {
              id: 'track',
              type: 'inbound-rtp',
              kind,
              packetsReceived: n * packets,
              packetsLost: n * lost,
            },
          ],
        ]),
        false,
      )
    read(0)
    return nextLevel(link, read(1))
  }
  assert.equal(step('audio', 35, 15), 2)
  assert.equal(step('audio', 12, 4), 0)
  assert.equal(step('video', 35, 15), 0)
  const bad = { severeAudio: true, loss: 0.25 }
  const link = {}
  assert.equal(nextLevel(link, bad), 2)
  assert.equal(link.urgent, true)
  assert.equal(nextLevel(link, { freshAudio: true }), 2)
  assert.equal(link.urgent, false)
  assert.equal(nextLevel(link, bad), 2)
  assert.equal(nextLevel(link, bad), 3)
})

test('one blackout split across windows does not pause recovering video', () => {
  const link = {}
  function sample(
    timestamp,
    last,
    packetsReceived,
    packetsLost,
    concealedSamples,
  ) {
    const report = {
      id: 'a',
      kind: 'audio',
      type: 'inbound-rtp',
      timestamp,
      lastPacketReceivedTimestamp: last,
      packetsReceived,
      packetsLost,
      totalSamplesReceived: timestamp * 48,
      concealedSamples,
    }
    return nextLevel(link, measure(link, new Map([['a', report]]), false))
  }
  assert.equal(sample(1000, 995, 50, 0, 0), 0)
  assert.equal(sample(3000, 2100, 105, 0, 43200), 2)
  assert.equal(sample(4000, 2100, 105, 0, 91200), 2)
  assert.equal(sample(5000, 4990, 125, 125, 120000), 2)
  assert.equal(sample(6000, 5990, 175, 125, 120000), 2)
})

test('resuming a muted video does not mistake the sequence gap for loss', () => {
  const link = { paused: true }
  function read(received, lost, audioLost) {
    return measure(
      link,
      new Map(
        ['audio', 'video'].map((kind) => [
          kind,
          {
            id: kind,
            kind,
            type: 'inbound-rtp',
            packetsReceived: received,
            packetsLost: kind === 'video' ? lost : audioLost,
          },
        ]),
      ),
      false,
    )
  }
  read(40, 0, 0)
  link.paused = false
  link.videoGap = true
  assert.equal(read(80, 400, 10).loss, 0.2)
  assert.equal(read(120, 440, 10).loss, 0.5)
})

test('video budget follows pin, presentation and sustained voice, respecting opt-outs', async () => {
  const { selectedVideos, speakerTracker } =
    await import('../apps/web/subscriptions.js')
  const rows = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, level: 0 }))
  const speaker = speakerTracker()
  assert.equal(speaker('d', 0), undefined)
  assert.equal(speaker('d', 1000), undefined)
  assert.equal(speaker('d', 2000), 'd')
  assert.equal(speaker('b', 3000), 'd')
  rows[2].sharing = true
  assert.deepEqual([...selectedVideos(rows, 'e', 'd', 0)], ['e', 'c', 'd'])
  assert.deepEqual([...selectedVideos(rows, 'e', 'd', 2)], ['e'])
  rows[4].audioOnly = true
  rows[3].level = 3
  assert.deepEqual([...selectedVideos(rows, 'e', 'd', 0)], ['c', 'a', 'b'])
  assert.equal(selectedVideos(rows, 'e', 'd', 3).size, 0)
})

test('P2P feedback coalesces overlapping encoder changes and keeps stricter local limits', async () => {
  const { applyDirectBudget } = await import('../apps/web/quality.js')
  const history = []
  let resume
  const blocked = new Promise((resolve) => {
    resume = resolve
  })
  const video = {
    track: { readyState: 'live' },
    getParameters: () => ({ encodings: [{}] }),
    async setParameters(params) {
      const enc = params.encodings[0]
      history.push(enc.active ? enc.maxBitrate : 0)
      if (history.length === 1) await blocked
    },
  }
  const link = {
    senders: { video },
    pc: { connectionState: 'connected' },
    localLevel: 1,
    remoteLevel: 3,
    remoteUntil: Infinity,
  }
  const first = applyDirectBudget(link, 0, false)
  link.remoteLevel = 0
  await applyDirectBudget(link, 0, false)
  await applyDirectBudget(link, 2, false)
  assert.deepEqual(history, [0])
  resume()
  await first
  assert.deepEqual(history, [0, 165000])
  link.remoteLevel = 3
  link.remoteUntil = -1
  await applyDirectBudget(link, 0, false)
  assert.deepEqual(history, [0, 165000, 420000])
})

test('large class cap follows the roster and preserves screen and loss budgets', async () => {
  let encodings = [{ rid: 'q' }, { rid: 'f' }]
  const video = {
    track: { readyState: 'live' },
    getParameters: () => ({ encodings }),
    setParameters: async (params) => {
      encodings = params.encodings
    },
  }
  const link = { senders: { video } }
  for (const [seats, level, display, cap, fps] of [
    [16, 0, false, 900000, 24],
    [17, 0, false, 540000, 15],
    [16, 0, false, 900000, 24],
    [32, 2, false, 165000, 10],
    [30, 0, false, 540000, 15],
    [31, 0, false, 360000, 12],
    [36, 0, false, 360000, 12],
    [37, 0, false, 280000, 8],
    [48, 2, false, 165000, 8],
    [48, 0, true, 1800000, 15],
  ]) {
    await applySender(link, level, display, seats)
    assert.equal(
      encodings.reduce((sum, e) => sum + e.maxBitrate, 0),
      cap,
    )
    assert.equal(encodings[1].maxFramerate, fps)
  }
})

test('only existing classroom viewers stagger a fresh grant in groups of four', () => {
  const members = Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => [String(i), { allowed: i === 0 }]),
  )
  const previous = { ...members, 0: { allowed: false } }
  const delays = Object.keys(members)
    .slice(1)
    .map((id) => promotionDelay(members, previous, id, '0'))
  assert.equal(Math.max(...delays), 1350)
  assert.equal(new Set(delays).size, 10)
  for (const ms of new Set(delays))
    assert(delays.filter((d) => d === ms).length <= 4)
  assert.equal(promotionDelay(members, previous, '0', 'self'), 0)
  assert.equal(promotionDelay(members, members, '9', '0'), 0)
  assert.equal(promotionDelay(members, null, '9', '0'), 0)
  assert.equal(promotionDelay({ 0: {}, 9: {} }, previous, '9', '0'), 0)
})

test('large class uses a smaller single camera and restores display resolution', async () => {
  let encodings = [{}]
  const video = {
    track: { readyState: 'live' },
    getParameters: () => ({ encodings }),
    setParameters: async (params) => {
      encodings = params.encodings
    },
  }
  const link = { senders: { video } }
  for (const [size, level, display, scale] of [
    [40, 0, false, 2],
    [32, 2, false, 2],
    [32, 0, true, 1],
    [32, 0, false, 2],
    [30, 0, false, 1.5],
    [16, 0, false, 1],
  ]) {
    await applySender(link, level, display, size)
    assert.equal(encodings[0].scaleResolutionDownBy, scale)
  }
})
