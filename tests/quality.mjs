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
