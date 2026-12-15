import test from 'node:test'
import assert from 'node:assert/strict'
import { classify, measure, nextLevel } from '../apps/web/quality.js'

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
