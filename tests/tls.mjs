import https from 'node:https'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
const [cert, pem] = process.argv.slice(2)
const key = randomBytes(32).toString('hex')
const origin = 'https://127.0.0.1:8096'
const server = spawn('target/debug/avatar-server', [], {
  windowsHide: true,
  stdio: 'inherit',
  env: {
    ...process.env,
    RTC_BIND: '127.0.0.1',
    RTC_ORIGIN: origin,
    RTC_CREATE_KEY: key,
    RTC_PORT: '8096',
    RTC_MAX_ROOMS: '4',
    RTC_PENDING_PER_IP: '1',
    RTC_KEY: pem,
    RTC_CERT: cert,
  },
})
const post = (o, token, body = {}) =>
  new Promise((resolve, reject) => {
    const req = https.request(
      origin + '/api/v1/rooms',
      {
        ca: fs.readFileSync(cert),
        method: 'POST',
        headers: {
          Origin: o,
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
      },
      (res) => {
        let text = ''
        res.on('data', (chunk) => {
          text += chunk
        })
        res.on('end', () =>
          resolve(
            res.statusCode === 200
              ? JSON.parse(text).protectedAudio
              : res.statusCode,
          ),
        )
      },
    )
    req.on('error', reject)
    req.end(JSON.stringify(body))
  })
// The disposable loopback instance has exactly one handshake slot per IP.
const upgrade = (forwarded = {}) =>
  new Promise((resolve, reject) => {
    const req = https.get(origin + '/ws/v1/signaling', {
      ca: fs.readFileSync(cert),
      headers: {
        ...forwarded,
        Origin: origin,
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': randomBytes(16).toString('base64'),
        'Sec-WebSocket-Version': '13',
      },
    })
    req.setTimeout(3000, () => req.destroy(new Error('Upgrade timeout')))
    req.on('upgrade', (res, socket) =>
      resolve({ status: res.statusCode, socket }),
    )
    req.on('response', (res) => {
      res.resume()
      resolve({ status: res.statusCode })
    })
    req.on('error', reject)
  })
try {
  await wait(1200)
  assert.equal(await post('https://invalid.example', key), 403)
  assert.equal(await post(origin, 'bad'), 401)
  assert.equal(await post(origin, key), false)
  assert.equal(
    await post(origin, key, { mode: 'p2p', protectedAudio: true }),
    true,
  )
  assert.equal(
    await post(origin, key, { mode: 'auto', protectedAudio: true }),
    true,
  )
  assert.equal(
    await post(origin, key, { classroom: true, protectedAudio: true }),
    false,
  )
  assert.equal(await post(origin, key), 429)
  const first = await upgrade()
  assert.equal(first.status, 101)
  try {
    // Untrusted HTTP headers must never change the address charged by the server.
    const second = await upgrade({
      'X-Forwarded-For': '192.0.2.1',
      Forwarded: 'for=192.0.2.1',
    })
    second.socket?.destroy()
    assert.equal(second.status, 429)
  } finally {
    first.socket.destroy()
  }
  let next
  for (let attempt = 0; attempt < 20; attempt++) {
    await wait(100)
    next = await upgrade()
    if (next.status !== 429) break
  }
  assert.equal(next.status, 101)
  next.socket.destroy()
  console.log('TLS, origin, room cap, IP admission, release and creator key OK')
} finally {
  server.kill()
}
