import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldLog } from '../apps/web/field.js'
import { applySender, measure, nextLevel } from '../apps/web/quality.js'

test('local report keeps late corrections and counts ICE changes without exposing pair IDs', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 })
  const log = fieldLog(),
    pc = {}
  log.start('lab')
  function step(n, lost, id) {
    t.mock.timers.tick(1000)
    const stats = new Map([
      ['t', { type: 'transport', selectedCandidatePairId: id }],
      [id, { type: 'candidate-pair' }],
      [
        'a',
        {
          type: 'inbound-rtp',
          kind: 'audio',
          id: 'a',
          packetsReceived: n * 50,
          packetsLost: lost,
          packetsDiscarded: n,
          jitterBufferEmittedCount: n * 48000,
          jitterBufferDelay: n * 2400,
        },
      ],
    ])
    log.record(
      'a',
      { route: 'p2p', members: { a: {}, b: {} } },
      [[pc, stats]],
      0,
      0,
      0,
    )
  }
  step(0, 0, 'PRIVATE1')
  step(1, 4, 'PRIVATE1')
  step(2, 2, 'PRIVATE2')
  step(0, 0, 'PRIVATE2')
  const { rows } = log.report()
  assert.deepEqual(
    rows.map((r) => r.audioLost),
    [null, 4, -2, null],
  )
  assert.deepEqual(
    rows.map((r) => r.pathChanges),
    [0, 0, 1, 0],
  )
  assert.equal(rows[2].discarded, 1)
  assert.equal(rows[2].bufferDelayMs / rows[2].emitted, 50)
  assert.equal(rows[3].baseline, true)
  assert(!JSON.stringify(rows).includes('PRIVATE'))
})

test('concealment triggers protection only across sustained audio windows', () => {
  const link = {}
  const sample = (n, c) =>
    measure(
      link,
      new Map([
        [
          'a',
          {
            type: 'inbound-rtp',
            kind: 'audio',
            id: 'a',
            totalSamplesReceived: n,
            concealedSamples: c,
          },
        ],
      ]),
      false,
    )
  sample(0, 0)
  assert.equal(nextLevel(link, sample(48000, 6000)), 0)
  assert.equal(nextLevel(link, sample(96000, 12000)), 3)
  assert.equal(sample(100, 0).concealed, undefined)
  assert.equal(sample(150, 10).concealed, undefined)
})

test('prioritize speech even without a camera', async () => {
  let params
  const audio = {
    track: {},
    getParameters: () => ({ encodings: [{}] }),
    setParameters: async (p) => {
      params = p
    },
  }
  const link = { senders: { audio, video: { track: null } } }
  await applySender(link, 3, false)
  assert.equal(params.encodings[0].priority, 'high')
  assert.equal(params.encodings[0].maxBitrate, 16000)
  await applySender(link, 2, false)
  assert.equal(params.encodings[0].maxBitrate, 24000)
  await applySender(link, 0, false)
  assert.equal(params.encodings[0].maxBitrate, 48000)
})

test('bounded opt-in report omits private fields and handles counter resets', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 })
  const log = fieldLog()
  const pc = {}
  const state = { route: 'p2p', members: { a: { name: 'PRIVATE' }, b: {} } }
  function step(n) {
    t.mock.timers.tick(2000)
    const stats = new Map([
      [
        'a',
        {
          type: 'inbound-rtp',
          id: 'PRIVATE',
          kind: 'audio',
          packetsReceived: n,
        },
      ],
      [
        'b',
        { type: 'outbound-rtp', id: 'b', kind: 'video', bytesSent: n * 1000 },
      ],
      [
        'c',
        { type: 'local-candidate', address: 'PRIVATE', candidateType: 'relay' },
      ],
      ['p', { type: 'candidate-pair', localCandidateId: 'c' }],
      ['t', { type: 'transport', selectedCandidatePairId: 'p' }],
    ])
    log.record('a', state, [[pc, stats]], 0, 0.12, 0.01)
  }
  step(1)
  assert.equal(log.report().rows.length, 0)
  log.start('lab')
  step(2)
  log.resumed()
  step(5)
  step(0)
  const { rows } = log.report()
  assert.equal(rows[0].baseline, true)
  assert.equal(rows[1].upKbps, 12)
  assert.equal(rows[1].audio, 3)
  assert.equal(rows[1].relay, 1)
  assert.equal(rows[1].localRelay, 1)
  assert.equal(rows[1].remoteRelay, 0)
  assert.equal(rows[0].resumes, 0)
  assert.equal(rows[1].resumes, 1)
  assert.equal(rows[2].baseline, true)
  assert(!JSON.stringify(rows).includes('PRIVATE'))
  for (let i = 0; i < 500; i++) step(i)
  assert.equal(log.report().rows.length, 450)
})
