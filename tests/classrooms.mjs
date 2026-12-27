import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { b, base, join, wait } from './browser.mjs'
import { option, sampler, summary } from './soak.mjs'

// Executed in Chrome. Every seat owns its socket and a distinct peer per source.
// Share the renderer only, keeping room capabilities and SDP inside the browser.
async function listeners({ room, first, count }) {
  document.body.replaceChildren()
  window.clients = []
  for (let i = 0; i < count; i++) {
    await new Promise((resolve, reject) => {
      const socket = new WebSocket('ws://' + location.host + '/ws/v1/signaling')
      const send = (msg) => socket.send(JSON.stringify(msg))
      let serial = 0
      const client = { socket, links: [], members: [], error: false }
      clients.push(client)
      const fail = () => {
        client.error = true
        reject(Error('Listener negotiation failed'))
      }
      const timer = setTimeout(fail, 30000)
      socket.onclose = fail
      socket.onopen = () =>
        send({ v: 1, room, name: 'Listener ' + (first + i) })
      socket.onmessage = async ({ data }) => {
        try {
          const m = JSON.parse(data)
          if (m.op === 'ping') send({ op: 'pong' })
          if (m.op === 'error') return fail()
          if (m.op === 'joined') {
            client.id = m.id
            client.ice = m.ice
          }
          if (m.op === 'state') {
            client.members = Object.keys(m.members)
            if (client.links.length) return
            const speakers = client.members.filter(
              (id) => m.members[id].allowed,
            )
            if (
              speakers.length !== 3 ||
              !m.classroom ||
              m.members[client.id]?.allowed
            )
              return fail()
            for (const target of speakers) {
              const pc = new RTCPeerConnection(client.ice)
              const stream = new MediaStream()
              const video = document.createElement('video')
              video.width = 160
              video.height = 90
              video.autoplay = true
              video.playsInline = true
              document.body.append(video)
              video.srcObject = stream
              const link = { pc, video, target, request: ++serial, restarts: 0 }
              const slot = ((first + i - 3) * 3 + client.links.length) * 35
              const disconnected = () =>
                ['failed', 'disconnected'].includes(pc.connectionState)
              // Spread restart offers across seats instead of renegotiating
              // every receiver in one scheduler turn after a shared outage.
              link.schedule = (force = false) => {
                if (
                  link.timer ||
                  link.pending ||
                  !link.ready ||
                  (!force && !disconnected())
                )
                  return
                link.timer = setTimeout(
                  async () => {
                    link.timer = null
                    if (!force && !disconnected()) return
                    if (pc.signalingState !== 'stable' || link.restarts >= 12)
                      return fail()
                    link.pending = true
                    link.request = ++serial
                    link.deadline = setTimeout(fail, 20000)
                    try {
                      await pc.setLocalDescription(
                        await pc.createOffer({ iceRestart: true }),
                      )
                      send({
                        op: 'restart',
                        request: link.request,
                        target,
                        sdp: pc.localDescription.sdp,
                      })
                    } catch {
                      fail()
                    }
                  },
                  slot + (force ? 0 : 1500),
                )
              }
              pc.onconnectionstatechange = () => link.schedule()
              client.links.push(link)
              pc.ontrack = ({ track }) => stream.addTrack(track)
              for (const kind of ['audio', 'video'])
                pc.addTransceiver(kind, { direction: 'recvonly' })
              await pc.setLocalDescription(await pc.createOffer())
              send({
                op: 'offer',
                request: link.request,
                target,
                video: true,
                sdp: pc.localDescription.sdp,
              })
            }
          }
          if (m.op === 'answer') {
            const l = client.links.find((l) => l.request === m.request)
            if (l.target !== m.target) return fail()
            await l.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp })
            if (l.pending) {
              clearTimeout(l.deadline)
              l.restarts++
              l.pending = false
              l.schedule()
              return
            }
            l.ready = true
            l.schedule()
            if (
              client.links.length === 3 &&
              client.links.every((l) => l.ready)
            ) {
              clearTimeout(timer)
              resolve()
            }
          }
        } catch {
          fail()
        }
      }
    })
  }
}

// Only counters leave this function. Compare the same inbound peer over time.
async function sample({ expected, publisher }) {
  const sources = publisher
    ? [
        {
          members: window.roster,
          links: peers
            .filter((pc) =>
              pc.getTransceivers().some((t) => t.direction === 'recvonly'),
            )
            .map((pc) => ({ pc })),
        },
      ]
    : clients
  const result = {
    paths: 0,
    restarts: 0,
    restartedPaths: 0,
    audio: 0,
    video: 0,
    pausedWithoutFrames: 0,
    packetsWithoutFrames: 0,
    quietVideo: 0,
    playing: 0,
    concealed: 0,
    samples: 0,
    frames: 0,
    received: 0,
    lost: 0,
    delay: 0,
    emitted: 0,
    freezes: 0,
    frozen: 0,
    freezeReports: 0,
    videoLost: 0,
    videoReceived: 0,
  }
  for (const client of sources) {
    if (
      client.error ||
      client.members.length !== expected.length ||
      !client.members.every((id) => expected.includes(id))
    )
      throw Error('Class membership mismatch')
    for (const { pc, video, restarts = 0 } of client.links) {
      result.restarts += restarts
      if (restarts) result.restartedPaths++
      const now = {
        a: 0,
        v: 0,
        c: 0,
        s: 0,
        p: 0,
        l: 0,
        d: 0,
        f: 0,
        t: 0,
        x: 0,
        y: 0,
      }
      for (const row of (await pc.getStats()).values()) {
        if (row.type !== 'inbound-rtp') continue
        if (row.kind === 'audio') {
          now.a += row.jitterBufferEmittedCount || 0
          now.d += row.jitterBufferDelay || 0
          now.c += row.concealedSamples || 0
          now.s += row.totalSamplesReceived || 0
          now.p += row.packetsReceived || 0
          now.l += row.packetsLost || 0
        } else if (row.kind === 'video') {
          now.v += row.framesDecoded || 0
          now.x += row.packetsLost || 0
          now.y += row.packetsReceived || 0
          if (typeof row.totalFreezesDuration === 'number') {
            result.freezeReports++
            now.f += row.freezeCount || 0
            now.t += row.totalFreezesDuration
          }
        }
      }
      const prev = pc.previousClassSample
      pc.previousClassSample = now
      if (!prev || pc.connectionState !== 'connected') continue
      result.paths++
      if (now.a > prev.a) result.audio++
      if (now.v > prev.v) result.video++
      else if (publisher && window.pausedPeer(pc)) result.pausedWithoutFrames++
      else if (now.y > prev.y) result.packetsWithoutFrames++
      else result.quietVideo++
      if (
        video &&
        !video.paused &&
        video.readyState >= 2 &&
        video.currentTime > pc.lastPlay
      )
        result.playing++
      if (video) pc.lastPlay = video.currentTime
      for (const [key, field] of Object.entries({
        concealed: 'c',
        samples: 's',
        frames: 'v',
        received: 'p',
        lost: 'l',
        delay: 'd',
        emitted: 'a',
        freezes: 'f',
        frozen: 't',
        videoLost: 'x',
        videoReceived: 'y',
      }))
        result[key] += Math.max(0, now[field] - prev[field])
    }
  }
  return result
}

async function classroom(n, seats) {
  const host = await join('Teacher ' + n, base, true)
  const speakers = [host]
  for (let i = 1; i <= 2; i++) {
    const p = await join('Speaker ' + i, host.url())
    speakers.push(p)
    await host
      .locator('#members .row')
      .filter({ has: host.getByText('Speaker ' + i, { exact: true }) })
      .getByText('Allow', { exact: true })
      .click()
    await p.click('#audio')
    await p.click('#video')
  }
  const pages = []
  for (let first = 3; first < seats; first += 8) {
    const page = await b.newPage()
    pages.push(page)
    await page.goto(base)
    await page.evaluate(listeners, {
      room: new URL(host.url()).hash.slice(1),
      first,
      count: Math.min(8, seats - first),
    })
    console.log('Room', n, 'members', Math.min(seats, first + 8))
  }
  const expected = await Promise.all(
    speakers.map((p) => p.evaluate(() => member)),
  )
  for (const p of pages)
    expected.push(...(await p.evaluate(() => clients.map((c) => c.id))))
  assert.equal(new Set(expected).size, seats)
  return {
    async read() {
      const counts = await Promise.all(
        [...speakers, ...pages].map((p) =>
          p.evaluate(sample, { expected, publisher: speakers.includes(p) }),
        ),
      )
      return counts.reduce((a, r) => {
        for (const k in r) a[k] = (a[k] || 0) + r[k]
        return a
      }, {})
    },
    async restart() {
      await Promise.all(
        pages.map((p) =>
          p.evaluate(() => {
            for (const c of clients) for (const l of c.links) l.schedule(true)
          }),
        ),
      )
    },
    async leave() {
      await Promise.all(
        pages.map((p) =>
          p.evaluate(() => {
            for (const c of clients) {
              c.socket.onclose = null
              c.socket.send(JSON.stringify({ op: 'leave' }))
              for (const link of c.links) {
                const { pc, video } = link
                pc.onconnectionstatechange = null
                clearTimeout(link.timer)
                clearTimeout(link.deadline)
                video.srcObject = null
                pc.close()
              }
              c.socket.close()
            }
          }),
        ),
      )
      await Promise.all(speakers.map((p) => p.click('#leave')))
      await Promise.all([...speakers, ...pages].map((p) => p.close()))
    },
  }
}

export async function run(pid) {
  let probe
  try {
    const rooms = option('rooms', 2, 1, 2),
      seats = option('seats', 40, 4, 48),
      seconds = option('seconds', 60, 15, 14400)
    const label =
      process.argv.find((a) => a.startsWith('--label='))?.slice(8) || 'classes'
    assert(/^[a-zA-Z0-9_-]{1,48}$/.test(label))
    probe = sampler(pid)
    const report = {
      rooms,
      seats,
      seconds,
      browser: b.version(),
      restart: process.argv.includes('--restart'),
      initial: await probe.read(),
      rows: [],
    }
    const save = () =>
      writeFile('.lab/classes-' + label + '.json', JSON.stringify(report))
    const classes = []
    for (let i = 1; i <= rooms; i++) classes.push(await classroom(i, seats))
    const measure = () => Promise.all(classes.map((c) => c.read()))
    const healthy = (counts) =>
      counts.every(
        (c) =>
          c.paths === 3 * (seats - 1) &&
          c.audio === c.paths &&
          c.video === c.paths &&
          c.playing === 3 * (seats - 3),
      )
    let ready = false
    for (let i = 0; i < 15 && !ready; i++) {
      await wait(3000)
      const counts = await measure()
      ready = healthy(counts)
      if (i % 3 === 0 || ready) console.log('Warmup', JSON.stringify(counts))
    }
    assert(ready, 'Classrooms did not stabilize')
    const rows = report.rows
    rows.push(await probe.read())
    const start = performance.now()
    if (report.restart) await Promise.all(classes.map((c) => c.restart()))
    const windows = Math.floor(seconds / 15)
    for (let k = 1; k <= windows; k++) {
      await wait(
        Math.max(
          0,
          start + (k === windows ? seconds : k * 15) * 1000 - performance.now(),
        ),
      )
      const row = await probe.read()
      row.media = await measure()
      row.ok =
        healthy(row.media) &&
        (!report.restart ||
          k !== windows ||
          row.media.every((c) => c.restartedPaths === 3 * (seats - 3))) &&
        row.rooms === rooms &&
        row.sfu_links === rooms * seats * 3 &&
        row.members === rooms * seats &&
        row.write_errors_total === 0
      rows.push(row)
      if (!row.ok) console.log('Shortfall', k, JSON.stringify(row.media))
      if (k % 4 === 0 || k === windows) {
        await save()
        console.log('Active', JSON.stringify(summary(rows)))
      }
    }
    for (const c of classes) await c.leave()
    await wait(10000)
    report.idle = await probe.read()
    await save()
    assert.equal(
      report.idle.sfu_links +
        report.idle.members +
        report.idle.write_errors_total,
      0,
    )
    assert(
      rows.slice(1).every((row) => row.ok),
      'Classroom check failed',
    )
  } finally {
    probe?.close()
    await b.close()
  }
}
