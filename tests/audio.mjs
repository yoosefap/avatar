import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'

// Inspect the clear RTP header inside TURN ChannelData. Never inspect media.
export function audioFilter() {
  const routes = new Map()
  let mode, types
  return {
    start(phase, payloads) {
      mode = phase
      types = new Set(payloads)
      routes.clear()
    },
    stop() {
      mode = null
      return [...routes.values()].map(
        ({ count, dropped, bytes, payload, delayed }) => ({
          count,
          dropped,
          bytes,
          payload,
          delayed,
        }),
      )
    },
    intercept(msg, port, defer) {
      if (!mode || msg.length < 16 || (msg[4] & 0xc0) !== 0x80) return false
      if (msg[5] >= 192 && msg[5] <= 223) return false
      const payload = msg[5] & 127
      if (!types.has(payload)) return false
      const now = performance.now()
      if (!routes.has(port))
        routes.set(port, {
          count: 0,
          dropped: 0,
          bytes: 0,
          at: now,
          tokens: 750,
          payload,
          delayed: 0,
        })
      const path = routes.get(port)
      const size = msg.length + 28 // IPv4 and UDP
      path.count++
      path.bytes += size
      if (mode === 'late') {
        if (path.count % 5 !== 0) return false
        path.delayed++
        defer(75)
        return true
      }
      if (mode === 'limited') {
        // 40 kbit/s per receiving path, with room for a short burst.
        path.tokens = Math.min(750, path.tokens + (now - path.at) * 5)
        path.at = now
        if (path.tokens >= size) {
          path.tokens -= size
          return false
        }
      } else if (
        mode === 'burst'
          ? path.count % 8 >= 2
          : path.count % (mode === 'heavy' ? 4 : 8) !== 0
      )
        return false
      path.dropped++
      return true
    },
  }
}

async function counters(page) {
  return page.evaluate(async () => {
    for (const pc of peers) {
      const stats = await pc.getStats()
      for (const s of stats.values()) {
        if (s.type !== 'inbound-rtp' || s.kind !== 'audio') continue
        const receiver = pc.getReceivers().find((r) => r.track.kind === 'audio')
        const payloads = receiver
          .getParameters()
          .codecs.filter((c) => /^audio\/(opus|red)$/i.test(c.mimeType))
          .map((c) => c.payloadType)
        return {
          payloads,
          red: receiver
            .getParameters()
            .codecs.find((c) => c.mimeType.toLowerCase() === 'audio/red')
            ?.payloadType,
          received: s.packetsReceived,
          lost: s.packetsLost,
          emitted: s.jitterBufferEmittedCount,
          delay: s.jitterBufferDelay,
          samples: s.totalSamplesReceived,
          concealed: s.concealedSamples,
          fec: s.fecPacketsReceived || 0,
          discarded: s.packetsDiscarded || 0,
          target: receiver.jitterBufferTarget,
          codec: stats.get(s.codecId)?.mimeType,
        }
      }
    }
  })
}

export async function audioExperiment(open, base, filter, sample) {
  // The local relay expires after 180 s. Keep the longer RTCP observation
  // focused on the direct sender, with the same warm-up and drain windows.
  const sustained = process.argv.includes('--sustained')
  const severe = process.argv.includes('--severe')
  const phases = severe
    ? ['isolated', 'heavy', 'burst']
    : sustained
      ? ['limited', 'isolated']
      : ['limited', 'isolated', 'late']
  const duration = severe ? 25000 : sustained ? 45000 : 12000
  for (const mode of sustained || severe ? ['p2p'] : ['p2p', 'sfu']) {
    const first = await open(base, 'A', mode)
    const pair = [first, await open(first.url(), 'B')]
    for (const p of pair) await p.selectOption('#budget', '3')
    const read = () => Promise.all(pair.map(counters))
    for (let i = 0; i < 32; i++) {
      await wait(500)
      if ((await read()).every((r) => r?.received > 100)) break
    }
    for (const phase of phases) {
      await wait(7000)
      for (const p of pair)
        assert.equal(
          (await sample(p, mode === 'p2p')).paths,
          mode === 'p2p' ? 1 : 2,
        )
      const start = await read()
      filter.start(
        phase,
        start.flatMap((s) => s.payloads),
      )
      await wait(duration)
      const paths = filter.stop()
      await wait(150)
      const end = await read()
      const results = end.map((s, i) => {
        const d = (key) => s[key] - start[i][key]
        assert(d('received') > 100 && d('emitted') > 0 && d('samples') > 0)
        return {
          codec: s.codec,
          target: s.target,
          received: d('received'),
          lost: d('lost'),
          discarded: d('discarded'),
          fec: d('fec'),
          concealedPercent: +((100 * d('concealed')) / d('samples')).toFixed(2),
          bufferMs: Math.round((1000 * d('delay')) / d('emitted')),
        }
      })
      console.log(mode, phase, JSON.stringify({ duration, paths, results }))
      assert.equal(paths.length, 2)
      for (const path of paths) {
        assert(path.count > duration / 48)
        if (phase === 'isolated')
          assert.equal(path.dropped, Math.floor(path.count / 8))
        if (phase === 'heavy')
          assert.equal(path.dropped, Math.floor(path.count / 4))
        if (phase === 'burst')
          assert.equal(
            path.dropped,
            Math.floor(path.count / 8) * 2 + Number(path.count % 8 > 0),
          )
        if (severe && !process.argv.includes('--baseline'))
          assert(
            start.every((s) => s.red === path.payload),
            'expected negotiated RED on the wire',
          )
        if (phase === 'limited' && !process.env.AVATAR_TEST_SERVER)
          assert(path.dropped / path.count < 0.08, 'excessive bottleneck drops')
        if (phase === 'late')
          assert.equal(path.delayed, Math.floor(path.count / 5))
      }
      if (
        phase === 'isolated' &&
        !process.env.AVATAR_TEST_SERVER &&
        !process.argv.includes('--baseline')
      )
        assert(
          results.every(
            (r) =>
              r.lost > 0 &&
              (severe ? [0, 32, 80] : [32, 80]).includes(r.target),
          ),
        )
    }
    await Promise.all(pair.map((p) => p.close()))
  }
}
