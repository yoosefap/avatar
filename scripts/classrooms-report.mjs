import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const { rooms, seats, seconds, rows, idle, browser } = JSON.parse(
  await readFile(process.argv[2], 'utf8'),
)
assert(
  idle && rows.length === Math.floor(seconds / 15) + 1,
  'Incomplete classroom trial',
)
const start = rows[0],
  end = rows.at(-1),
  elapsed = end.ms - start.ms
assert(elapsed >= seconds * 1000 - 1000, 'Truncated trial')
const paths = (seats - 1) * 3
const loads = [],
  gaps = [],
  failed = []
const totals = Array.from({ length: rooms }, () => ({}))
for (const [i, row] of rows.entries()) {
  assert.equal(row.members, rooms * seats)
  assert.equal(row.rooms, rooms)
  assert.equal(row.sfu_links, rooms * seats * 3)
  assert.equal(row.write_errors_total, 0)
  if (i === 0) continue
  const gap = row.ms - rows[i - 1].ms
  assert(gap > 0 && row.cpu >= rows[i - 1].cpu)
  gaps.push(gap)
  loads.push((row.cpu - rows[i - 1].cpu) / gap)
  assert.equal(row.media.length, rooms)
  if (
    !row.ok ||
    row.media.some(
      (c) =>
        c.paths !== paths ||
        c.video !== paths ||
        c.audio !== paths ||
        c.playing !== 3 * (seats - 3),
    )
  )
    failed.push(i)
  for (const [j, c] of row.media.entries()) {
    for (const [k, v] of Object.entries(c)) {
      assert(Number.isFinite(v) && v >= 0, k)
      totals[j][k] =
        k === 'restarts' || k === 'restartedPaths' ? v : (totals[j][k] ?? 0) + v
    }
  }
}
loads.sort((a, b) => a - b)
const drops = (r, base) =>
  [
    'audio_backlog_drops_total',
    'video_backlog_drops_total',
    'subscriber_send_timeouts_total',
  ].map((k) => r[k] - (base?.[k] ?? 0))
const mib = (n) => +(n / 1048576).toFixed(2)
console.log(
  JSON.stringify(
    {
      browser,
      rooms,
      seats,
      elapsed,
      checks: loads.length,
      failed,
      maxGap: Math.max(...gaps),
      cores: (end.cpu - start.cpu) / elapsed,
      p95: loads[Math.ceil(loads.length * 0.95) - 1],
      privateMiB: [
        start.private,
        Math.max(...rows.map((r) => r.private)),
        end.private,
        idle.private,
      ].map(mib),
      peakRssMiB: mib(Math.max(...rows.map((r) => r.rss))),
      handles: [start.handles, end.handles, idle.handles],
      ingress: end.ingress_packets_total - start.ingress_packets_total,
      joinDrops: drops(start),
      activeDrops: drops(end, start),
      leaveDrops: drops(idle, end),
      media: totals.map((t) => ({
        ...t,
        meanBufferMs: (1000 * t.delay) / t.emitted,
        concealedPercent: (100 * t.concealed) / t.samples,
        meanFps: (1000 * t.frames) / (elapsed * paths),
        freezeCoverage: t.freezeReports / (paths * loads.length),
      })),
    },
    null,
    2,
  ),
)
assert.equal(idle.members + idle.sfu_links + idle.write_errors_total, 0)
assert.equal(failed.length, 0, 'Media shortfalls')
