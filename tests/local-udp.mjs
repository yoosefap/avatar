import test from 'node:test'
import assert from 'node:assert/strict'
import { createSocket } from 'node:dgram'
import { once } from 'node:events'
import { localUdp } from '../scripts/local-udp.mjs'

test(
  'private UDP forwarding separates clients, rejects foreign replies and drops mappings',
  { timeout: 8000 },
  async (t) => {
    async function bind(ip) {
      const s = createSocket('udp4')
      s.bind(0, ip)
      await once(s, 'listening')
      t.after(() => s.close())
      return s
    }
    const loop = '127.0.0.1'
    const relay = await bind(loop)
    const stranger = await bind(loop)
    const forwarder = await localUdp(relay.address().port)
    t.after(() => forwarder.close())
    const [, ip, port] = forwarder.url.match(
      /^turn:([\d.]+):(\d+)\?transport=udp$/,
    )
    const a = await bind(ip),
      b = await bind(ip)
    async function exchange(socket, id) {
      const request = once(relay, 'message')
      socket.send(id, Number(port), ip)
      const [packet, src] = await request
      assert.equal(packet.toString(), id)
      return src.port
    }
    const first = await exchange(a, 'a')
    const second = await exchange(b, 'b')
    assert.notEqual(first, second)
    const toA = once(a, 'message'),
      toB = once(b, 'message')
    stranger.send('discard', first, loop)
    relay.send('B', second, loop)
    relay.send('A', first, loop)
    assert.equal((await toA)[0].toString(), 'A')
    assert.equal((await toB)[0].toString(), 'B')
    assert.equal(forwarder.reset(), 2)
    assert.equal(forwarder.reset(), 0)
    const fresh = await exchange(a, 'new')
    const reply = once(a, 'message')
    relay.send('ok', fresh, loop)
    assert.equal((await reply)[0].toString(), 'ok')
    assert.equal(forwarder.reset(), 1)
  },
)
