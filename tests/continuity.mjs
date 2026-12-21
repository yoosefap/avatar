import test from 'node:test'
import assert from 'node:assert/strict'
import { continuity, stalled } from '../apps/web/continuity.js'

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
  t.mock.timers.tick(410)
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
