import test from 'node:test'
import assert from 'node:assert/strict'
import { continuity, stalled, reconnectPolicy } from '../apps/web/continuity.js'

test('only the first resumable loss gets a fast retry within ten seconds', () => {
  const delay = reconnectPolicy()
  assert.equal(delay(1, false, 0), 500)
  assert.equal(
    delay(1, true, 0, () => 0),
    60,
  )
  assert.equal(delay(2, true, 100), 1000)
  assert.equal(delay(1, true, 9999), 500)
  assert.equal(
    delay(1, true, 10000, () => 0.99),
    159,
  )
  assert.equal(delay(8, true, 25000), 5000)
})

test('coalesces overlapping hints, ignores stale replies and waits for a live socket', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let probes = 0,
    restarts = 0,
    reconnects = 0
  const socket = {
    readyState: WebSocket.OPEN,
    send() {
      probes++
    },
  }
  const path = continuity({
    socket: () => socket,
    active: () => true,
    restart() {
      restarts++
    },
    rejoin() {
      reconnects++
    },
  })
  path.hint(true)
  path.hint(false)
  t.mock.timers.tick(119)
  assert.equal(probes, 0)
  t.mock.timers.tick(1)
  path.hint(false)
  assert.equal(probes, 1)
  assert.equal(restarts, 0)
  path.alive()
  path.alive()
  assert.equal(restarts, 1)
  path.hint(true)
  t.mock.timers.tick(410)
  t.mock.timers.tick(3010)
  path.alive()
  assert.equal(reconnects, 1)
  assert.equal(restarts, 1)
  path.hint(true)
  path.reset()
  t.mock.timers.tick(1000)
  assert.equal(probes, 2)
})
test('stall repair needs prior media, backs off and resets on recovery', () => {
  const link = {}
  const sample = (now, audio, video) =>
    stalled(
      link,
      [audio, video].map((packetsReceived) => ({
        type: 'inbound-rtp',
        packetsReceived,
      })),
      now,
    )
  assert(!sample(0, 0, 0))
  assert(!sample(6000, 0, 0))
  assert(!sample(7000, 30, 4))
  assert(!sample(14000, 35, 4))
  assert(!sample(18000, 35, 4))
  assert(sample(20000, 35, 4))
  assert(!sample(31000, 35, 4))
  assert(sample(33000, 35, 4))
  assert(!sample(60000, 35, 4))
  assert(!sample(61000, 36, 6))
  assert(sample(68000, 36, 6))
})

test('resumed STUN gathering cancels the old offer and leaves TURN time to gather', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { directLink } = await import('../apps/web/direct.js')
  class Peer extends EventTarget {
    signalingState = 'stable'
    iceGatheringState = 'complete'
    addTransceiver() {
      return { sender: { replaceTrack() {} } }
    }
    createOffer() {
      return { type: 'offer', sdp: 'a=candidate:1 typ srflx' }
    }
    setLocalDescription(desc) {
      this.signalingState =
        desc.type === 'rollback' ? 'stable' : 'have-local-offer'
      this.localDescription = desc
    }
    setRemoteDescription(desc) {
      this.remoteDescription = desc
      this.signalingState = 'stable'
    }
    close() {}
  }
  const flush = () => new Promise((resolve) => setImmediate(resolve))
  globalThis.RTCPeerConnection = Peer
  globalThis.MediaStream = class {}
  t.after(() => {
    delete globalThis.RTCPeerConnection
    delete globalThis.MediaStream
  })
  for (const turn of [false, true]) {
    let count = 0
    const link = directLink({
      ice: {
        iceServers: [
          { urls: turn ? 'turn:example.invalid' : 'stun:example.invalid' },
        ],
      },
      uid: 'a',
      target: 'b',
      source: () => null,
      send: () => count++,
      failed: () => assert.fail(),
    })
    await flush()
    assert.equal(count, 1)
    await link.receive({ kind: 'answer', sdp: '' })
    link.pc.iceGatheringState = 'gathering'
    const first = link.restart(true)
    await flush()
    const second = link.restart(true)
    await flush()
    t.mock.timers.tick(399)
    await flush()
    assert.equal(count, 1)
    t.mock.timers.tick(1)
    await flush()
    assert.equal(count, turn ? 1 : 2)
    t.mock.timers.tick(4600)
    await Promise.all([first, second])
    assert.equal(count, 2)
    link.close()
  }
})

test('video-only stalls trigger bounded keyframe requests while audio advances', async () => {
  const { needsKeyframe } = await import('../apps/web/continuity.js')
  const link = {}
  function tick(now, audio, frames = 1) {
    const rows = [
      { type: 'inbound-rtp', kind: 'audio', packetsReceived: audio },
      { type: 'inbound-rtp', kind: 'video', framesDecoded: frames },
    ]
    return needsKeyframe(link, rows, now)
  }
  assert.equal(tick(0, 20), false)
  assert.equal(tick(2000, 100), false)
  assert.equal(tick(4000, 200), true)
  assert.equal(tick(8000, 400), false)
  assert.equal(tick(10000, 500), true)
  assert.equal(tick(20000, 900), false)
  assert.equal(tick(22000, 950, 10), false)
  assert.equal(tick(26000, 950, 10), false)
  assert.equal(tick(30000, 1100, 10), true)
})

test('a live video stream with a stuck decoder gets an earlier bounded refresh', async () => {
  const { needsKeyframe } = await import('../apps/web/continuity.js')
  const link = {}
  const tick = (now, audio, video) =>
    needsKeyframe(
      link,
      [
        { type: 'inbound-rtp', kind: 'audio', packetsReceived: audio },
        {
          type: 'inbound-rtp',
          kind: 'video',
          packetsReceived: video,
          framesDecoded: 10,
        },
      ],
      now,
    )
  assert.equal(tick(0, 10, 20), false)
  assert.equal(tick(1000, 20, 25), false)
  assert.equal(tick(2000, 30, 30), true)
  assert.equal(tick(4000, 40, 35), false)
  assert.equal(tick(7000, 50, 40), true)
  assert.equal(tick(14000, 60, 50), false)
})
