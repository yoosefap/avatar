import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { writeFile } from 'node:fs/promises'
import { b, base, join, metrics, stats, wait } from './browser.mjs'

export function option(key, fallback, min, max) {
  const n = Number(
    process.argv
      .find((arg) => arg.startsWith('--' + key + '='))
      ?.split('=')[1] ?? fallback,
  )
  assert(Number.isInteger(n) && n >= min && n <= max, key)
  return n
}
export function sampler(pid) {
  assert(process.platform === 'win32' && Number.isInteger(pid))
  const child = spawn(
    'pwsh',
    [
      '-NoProfile',
      '-NonInteractive',
      '-File',
      'tests/soak-sample.ps1',
      '-ServerId',
      String(pid),
    ],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] },
  )
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  return {
    async read() {
      child.stdin.write('sample\n')
      const { value, done } = await lines.next()
      assert(!done, 'Server sampler exited')
      const counters = await metrics()
      const sample = JSON.parse(value)
      for (const name of [
        'rooms',
        'members',
        'sfu_links',
        'write_errors_total',
        'ingress_packets_total',
        'subscriber_lag_drops_total',
        'audio_backlog_drops_total',
        'video_backlog_drops_total',
        'subscriber_send_timeouts_total',
      ]) {
        const raw = new RegExp('^rtc_' + name + ' (\\d+)$', 'm').exec(counters)
        assert(raw, name)
        sample[name] = Number(raw[1])
      }
      return sample
    },
    close() {
      child.stdin.end()
    },
  }
}
export function summary(rows) {
  const first = rows[0],
    last = rows.at(-1)
  const mib = (value) => +(value / 1048576).toFixed(2)
  return {
    seconds: Math.round((last.ms - first.ms) / 1000),
    cpuCores: +((last.cpu - first.cpu) / (last.ms - first.ms)).toFixed(3),
    privateMiB: [mib(first.private), mib(last.private)],
    peakPrivateMiB: mib(Math.max(...rows.map((s) => s.private))),
    peakRssMiB: mib(Math.max(...rows.map((s) => s.rss))),
    packets: last.ingress_packets_total - first.ingress_packets_total,
    drops: last.subscriber_lag_drops_total - first.subscriber_lag_drops_total,
    handles: [first.handles, last.handles],
    threads: [first.threads, last.threads],
  }
}
export async function soak(pid) {
  let probe
  try {
    const seats = option('seats', 6, 2, 12),
      rooms = option('rooms', 1, 1, 8),
      seconds = option('seconds', 300, 15, 14400),
      cycles = option('cycles', 3, 1, 12)
    assert(rooms * seats <= 32, 'At most 32 browser contexts on one host')
    const label =
      process.argv.find((a) => a.startsWith('--label='))?.slice(8) || 'local'
    assert(/^[a-zA-Z0-9_-]{1,48}$/.test(label))
    probe = sampler(pid)
    const result = {
      seats,
      rooms,
      seconds,
      cycles,
      browser: b.version(),
      idle: await probe.read(),
      runs: [],
    }
    console.log('Initial server', result.idle)
    for (let cycle = 1; cycle <= cycles; cycle++) {
      const pages = []
      const invites = new Set()
      for (let room = 0; room < rooms; room++) {
        const host = await join('Host ' + room, base)
        pages.push(host)
        invites.add(host.url())
        for (let i = 1; i < seats; i++)
          pages.push(await join('Viewer ' + i, host.url()))
      }
      assert.equal(invites.size, rooms)
      const membership = await Promise.all(
        pages.map((p) => p.evaluate(() => member)),
      )
      const rosters = pages.map((_, i) => {
        const offset = Math.floor(i / seats) * seats
        return membership.slice(offset, offset + seats).sort()
      })
      const read = () => Promise.all(pages.map(stats))
      let prior = await read()
      const moving = async (sample) => {
        const rows = await read()
        const isolated = await Promise.all(
          pages.map((p, i) =>
            p.evaluate(
              (expected) =>
                JSON.stringify(window.roster) === JSON.stringify(expected),
              rosters[i],
            ),
          ),
        )
        const health = rows.map((r, i) => ({
          connected: r.filter((v) => v.state === 'connected').length,
          audio: r.filter(
            (v, j) => v.packets > prior[i][j]?.packets && v.a > prior[i][j]?.a,
          ).length,
          video: r.filter((v, j) => v.v > prior[i][j]?.v).length,
        }))
        const ok =
          isolated.every(Boolean) &&
          health.every(
            ({ connected, audio, video }, i) =>
              rows[i].length === seats &&
              connected === seats &&
              audio === seats - 1 &&
              video >= Math.min(3, seats - 1),
          )
        if (sample) {
          sample.rostersOk = isolated.every(Boolean)
          sample.paths = Array.from({ length: rooms }, (_, room) => {
            const group = health.slice(room * seats, (room + 1) * seats)
            const total = (key) => group.reduce((sum, r) => sum + r[key], 0)
            return [total('connected'), total('audio'), total('video')]
          })
        }
        prior = rows
        return ok
      }
      let ready = false
      for (let k = 0; k < 30 && !ready; k++) {
        await wait(1500)
        ready = await moving()
      }
      assert(ready, 'Meeting did not stabilize')
      const rows = [await probe.read()]
      console.log('Stable cycle', cycle, rows[0])
      const start = performance.now()
      const windows = Math.ceil(seconds / 5)
      for (let k = 1; k <= windows; k++) {
        await wait(
          Math.max(
            0,
            start + Math.min(seconds, k * 5) * 1000 - performance.now(),
          ),
        )
        const row = await probe.read()
        assert(row.rooms >= rooms)
        assert.equal(row.members, rooms * seats)
        assert.equal(row.sfu_links, rooms * seats * seats)
        assert.equal(row.write_errors_total, 0)
        if (k % 3 === 0 || k === windows) {
          row.moving = await moving(row)
          if (!row.moving)
            console.warn('Media or roster check failed', cycle, k)
        }
        rows.push(row)
        if (k % 12 === 0) {
          console.log('Active', cycle, summary(rows))
          await writeFile(
            '.lab/soak-' + label + '.json',
            JSON.stringify({ ...result, active: rows }),
          )
        }
      }
      await Promise.all(pages.map((p) => p.click('#leave')))
      await Promise.all(pages.map((p) => p.close()))
      await wait(10000)
      const idle = await probe.read()
      assert.equal(idle.sfu_links, 0)
      assert.equal(idle.members, 0)
      assert.equal(idle.write_errors_total, 0)
      result.runs.push({ rows, summary: summary(rows), idle })
      await writeFile(
        '.lab/soak-' + label + '.json',
        JSON.stringify(result, null, 2),
      )
      console.log('Completed', cycle, summary(rows), 'After teardown', idle)
    }
    assert(
      result.runs.every((run) => run.rows.every((r) => r.moving !== false)),
      'Media or roster check failed',
    )
  } finally {
    probe?.close()
    await b.close()
  }
}
