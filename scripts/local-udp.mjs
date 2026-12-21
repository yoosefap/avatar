import { createSocket } from 'node:dgram'
import { networkInterfaces } from 'node:os'
import { once } from 'node:events'

// Some browsers send TURN UDP from a non-loopback interface. Keep Docker on
// loopback, and accept only traffic sourced from the chosen local interface.
export async function localUdp(port) {
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter(
      (i) =>
        i.family === 'IPv4' &&
        !i.internal &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address),
    )
  const ip = addresses.find(
    (i) =>
      !process.env.AVATAR_TEST_IP || i.address === process.env.AVATAR_TEST_IP,
  )?.address
  if (!ip) throw Error('A private IPv4 interface is required for UDP')
  const inbound = createSocket('udp4')
  const routes = new Map()
  const loop = '127.0.0.1'
  inbound.bind(0, ip)
  await once(inbound, 'listening')
  let closed = false
  function drop(key) {
    const item = routes.get(key)
    if (item) {
      routes.delete(key)
      item.socket.close()
    }
  }
  function close() {
    if (closed) return
    closed = true
    clearInterval(sweep)
    for (const key of routes.keys()) drop(key)
    inbound.close()
  }
  const sweep = setInterval(() => {
    for (const [key, item] of routes)
      if (Date.now() - item.last > 90000) drop(key)
  }, 15000)
  inbound.on('error', close)
  inbound.on('message', (data, src) => {
    if (
      closed ||
      src.address !== ip ||
      !src.port ||
      src.port === inbound.address().port
    )
      return
    let item = routes.get(src.port)
    if (!item) {
      if (routes.size >= 32) return
      const socket = createSocket('udp4')
      item = { socket }
      routes.set(src.port, item)
      socket.on('error', () => {
        if (routes.get(src.port) === item) drop(src.port)
      })
      socket.on('message', (reply, from) => {
        if (
          !closed &&
          routes.get(src.port) === item &&
          from.address === loop &&
          from.port === port
        )
          inbound.send(reply, src.port, ip)
      })
    }
    item.last = Date.now()
    item.socket.send(data, port, loop)
  })
  return {
    url: 'turn:' + ip + ':' + inbound.address().port + '?transport=udp',
    close,
    reset() {
      const count = routes.size
      for (const key of routes.keys()) drop(key)
      return count
    },
  }
}
