import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const files = process.argv.slice(2)
assert(files.length, 'Pass one or more soak JSON paths')
const mib = (bytes) => +(bytes / 1048576).toFixed(2)
const peak = (rows, key) => Math.max(...rows.map((r) => r[key]))
for (const file of files) {
  const { browser, seats, seconds, cycles, runs, idle } = JSON.parse(
    await readFile(file, 'utf8'),
  )
  assert.equal(runs.length, cycles, 'Incomplete trial')
  let cpu = 0,
    wall = 0,
    packets = 0
  const cores = []
  for (const { rows, idle: end } of runs) {
    assert.equal(end.members + end.sfu_links + end.write_errors_total, 0)
    assert.equal(rows.length, Math.ceil(seconds / 5) + 1)
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i],
        prev = rows[i - 1]
      const dt = row.ms - prev.ms
      const dc = row.cpu - prev.cpu
      assert(dt > 0 && dc >= 0)
      assert.equal(row.members, seats)
      assert.equal(row.sfu_links, seats * seats)
      if (i % 3 === 0 || i === rows.length - 1) assert(row.moving)
      wall += dt
      cpu += dc
      cores.push(dc / dt)
      packets += row.ingress_packets_total - prev.ingress_packets_total
    }
  }
  cores.sort((a, b) => a - b)
  const rows = runs.flatMap((r) => r.rows)
  console.log(file, {
    browser,
    seats,
    activeSeconds: Math.round(wall / 1000),
    meanCores: +(cpu / wall).toFixed(4),
    p95Cores: +cores[Math.ceil(cores.length * 0.95) - 1].toFixed(4),
    peakPrivateMiB: mib(peak(rows, 'private')),
    peakWorkingSetMiB: mib(peak(rows, 'rss')),
    idlePrivateMiB: [idle, ...runs.map((r) => r.idle)].map((s) =>
      mib(s.private),
    ),
    idleHandles: [idle, ...runs.map((r) => r.idle)].map((s) => s.handles),
    packets,
    lagDropsIncludingChurn:
      runs.at(-1).idle.subscriber_lag_drops_total -
      idle.subscriber_lag_drops_total,
  })
}
