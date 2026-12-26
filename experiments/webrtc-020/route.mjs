import assert from 'node:assert/strict'
import { createSocket } from 'node:dgram'
import { randomInt } from 'node:crypto'
import { once } from 'node:events'

const local = '127.0.0.1'
const mapped = '192.0.2.24'

async function bind(port = 0) {
  const s = createSocket('udp4')
  s.bind(port, local)
  try {
    await once(s, 'listening')
  } catch (error) {
    s.close()
    throw error
  }
  return s
}

// Avoid ephemeral ports, excluded ranges and collisions with other local suites.
async function range() {
  for (let i = 0; i < 16; i++) {
    const lo = randomInt(20000, 45000)
    const sockets = []
    try {
      for (let k = 0; k < 3; k++) sockets.push(await bind(lo + k))
      return sockets.shift()
    } catch (error) {
      if (!['EADDRINUSE', 'EACCES'].includes(error.code)) throw error
    } finally {
      for (const s of sockets) s.close()
    }
  }
  throw Error('No local test range')
}

// Exercise the signaled address without ever sending a packet off-machine.
export async function fixture() {
  const occupied = await range()
  const lo = occupied.address().port
  const hi = lo + 7
  const relay = await bind()
  const ports = new Map()
  let client,
    server,
    video,
    missing,
    repaired = false,
    armed = false
  let upstream = false,
    lost,
    recovered = false
  relay.on('message', (pkt, from) => {
    if (from.address !== local || !server) return
    if (from.port !== server) {
      if (!client && pkt.length >= 20 && pkt.readUInt32BE(4) === 0x2112a442)
        client = from.port
      if (from.port !== client) return
      if (
        upstream &&
        pkt.length >= 12 &&
        pkt[0] >> 6 === 2 &&
        (pkt[1] & 127) === video
      ) {
        const id = pkt.subarray(2, 12)
        if (!lost) {
          lost = Buffer.from(id)
          return
        }
        if (lost.equals(id)) recovered = true
      }
      relay.send(pkt, server, local)
      return
    }
    if (!client) return
    if (
      armed &&
      pkt.length >= 12 &&
      pkt[0] >> 6 === 2 &&
      (pkt[1] & 127) === video
    ) {
      const id = pkt.subarray(2, 12)
      if (!missing) {
        missing = Buffer.from(id)
        return
      }
      if (missing.equals(id)) repaired = true
    }
    relay.send(pkt, client, local)
  })
  return {
    env: {
      PROBE_BIND: local,
      PROBE_PUBLIC: mapped,
      PROBE_PORTS: lo + '-' + hi,
    },
    route(answer, second) {
      const lines = answer.sdp.split(/\r?\n/)
      const codec = lines.find((l) => /^a=rtpmap:\d+ VP8\/90000/i.test(l))
      assert(!!codec)
      const pt = Number(codec.split(/[ :]/)[1])
      assert(lines.includes('a=rtcp-fb:' + pt + ' nack'))
      answer.sdp = lines
        .map((line) => {
          if (!line.startsWith('a=candidate:')) return line
          const parts = line.split(' ')
          const port = Number(parts[5])
          assert(parts[4] === mapped && port > lo && port <= hi)
          if (ports.has(second)) assert.equal(ports.get(second), port)
          ports.set(second, port)
          parts[4] = local
          if (second) {
            assert.notEqual(ports.get(false), port)
            server = port
            video = pt
            parts[5] = String(relay.address().port)
          }
          return parts.join(' ')
        })
        .join('\r\n')
    },
    dropUpload() {
      upstream = true
    },
    recovered() {
      return recovered
    },
    drop() {
      armed = true
    },
    repaired() {
      return repaired
    },
    close() {
      relay.close()
      occupied.close()
    },
  }
}
