// Run from the repository root with a local, unkeyed Avatar server and Chrome.
// The host and room capabilities stay in the temporary browser context.
import { chromium } from 'playwright-core'

const port = Number(process.argv[2] ?? 8080)
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('Expected a local TCP port')

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  const origin = 'http://127.0.0.1:' + port
  const response = await page.goto(origin + '/ready')
  if (!response.ok() || page.url() !== origin + '/ready')
    throw new Error('Expected the local Avatar readiness endpoint')

  const events = await page.evaluate(async () => {
    const created = await fetch('/api/v1/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ classroom: false, mode: 'auto' }),
      signal: AbortSignal.timeout(5000),
    })
    if (!created.ok) throw new Error('Room creation HTTP ' + created.status)
    const { room, owner } = await created.json()

    return new Promise((resolve, reject) => {
      const ws = new WebSocket('ws://' + location.host + '/ws/v1/signaling')
      const events = []
      let id
      function finish(error) {
        clearTimeout(timeout)
        ws.onclose = ws.onerror = ws.onmessage = null
        ws.close()
        if (error) reject(new Error(error))
        else resolve(events)
      }
      const timeout = setTimeout(() => finish('Room timed out'), 10000)
      const send = (frame) => ws.send(JSON.stringify(frame))
      ws.onopen = () => send({ v: 1, name: 'Tutorial host', room, owner })
      ws.onclose = () => finish('Socket closed before removal')
      ws.onerror = () => finish('Socket error')
      ws.onmessage = ({ data }) => {
        const message = JSON.parse(data)
        if (message.op === 'ping') return send({ op: 'pong' })
        if (message.op === 'joined') {
          id = message.id
          events.push('Joined')
        } else if (message.op === 'state') {
          if (!message.members[id]?.host) return finish('Expected a host')
          if (!message.locked) {
            events.push('Host confirmed')
            send({ op: 'lock', on: true })
          } else {
            events.push('Lock confirmed')
            send({ op: 'end' })
          }
        } else if (
          message.op === 'removed' &&
          events.includes('Lock confirmed')
        ) {
          events.push('Room ended')
          finish()
        } else if (message.op === 'error') finish('Server rejected a command')
      }
    })
  })
  console.log(events.join(' -> '))
} finally {
  await browser.close()
}
