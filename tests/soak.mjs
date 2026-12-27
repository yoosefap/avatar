import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { writeFile } from 'node:fs/promises'
import { b, base, join, metrics, stats, wait } from './browser.mjs'

function option(key, fallback, min, max) {
  const n = Number(
    process.argv
      .find((arg) => arg.startsWith('--' + key + '='))
      ?.split('=')[1] ?? fallback,
  )
  assert(Number.isInteger(n) && n >= min && n <= max, key)
  return n
}
function sampler(pid) {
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
        'members',
        'sfu_links',
        'write_errors_total',
        'ingress_packets_total',
        'subscriber_lag_drops_total',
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
function summary(rows) {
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
    const seats = option('seats', 6, 2, 10),
      seconds = option('seconds', 300, 15, 3600),
      cycles = option('cycles', 3, 1, 12)
    const label =
      process.argv.find((a) => a.startsWith('--label='))?.slice(8) || 'local'
    assert(/^[a-zA-Z0-9_-]{1,48}$/.test(label))
    probe = sampler(pid)
    const result = {
      seats,
      seconds,
      cycles,
      browser: b.version(),
      idle: await probe.read(),
      runs: [],
    }
    console.log('Initial server', result.idle)
    for (let cycle = 1; cycle <= cycles; cycle++) {
      const pages = [await join('Host', base)]
      for (let i = 1; i < seats; i++)
        pages.push(await join('Viewer ' + i, pages[0].url()))
      const read = () => Promise.all(pages.map(stats))
      let prior = await read()
      const moving = async () => {
        const rows = await read()
        const ok = rows.every(
          (r, i) =>
            r.length === seats &&
            r.every((v) => v.state === 'connected') &&
            r.filter((v, j) => v.packets > prior[i][j]?.packets).length ===
              seats - 1 &&
            r.filter((v, j) => v.v > prior[i][j]?.v).length >=
              Math.min(3, seats - 1),
        )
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
        assert.equal(row.members, seats)
        assert.equal(row.sfu_links, seats * seats)
        assert.equal(row.write_errors_total, 0)
        if (k % 3 === 0 || k === windows) {
          row.moving = await moving()
          assert(row.moving, 'Audio or video stalled')
        }
        rows.push(row)
        if (k % 12 === 0) console.log('Active', cycle, summary(rows))
      }
      await Promise.all(
        pages.map((p) =>
          p.evaluate(() => signal.send(JSON.stringify({ op: 'leave' }))),
        ),
      )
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
  } finally {
    probe?.close()
    await b.close()
  }
}
