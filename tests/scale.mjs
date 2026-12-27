import assert from 'node:assert/strict'
import { b, base, join, metrics, stats, wait } from './browser.mjs'

const baseline = process.argv.includes('--baseline')
const seats = Number(
  process.argv.find((arg) => arg.startsWith('--seats='))?.split('=')[1] || 5,
)
assert(Number.isInteger(seats) && seats >= 2 && seats <= (baseline ? 8 : 40))

async function until(read, message) {
  for (let i = 0; i < 60; i++) {
    if (await read()) return
    await wait(500)
  }
  throw Error(message)
}

async function run(count, classroom) {
  const started = performance.now()
  let previousDrops = baseline
    ? 0
    : Number(
        /^rtc_subscriber_lag_drops_total (\d+)$/m.exec(await metrics())?.[1],
      )
  const host = await join('Teacher', base, classroom)
  const pages = [host]
  for (let i = 1; i < count; i++)
    pages.push(await join('Guest ' + i, host.url()))
  const perPage = classroom && !baseline ? 1 : count
  async function pressure(stage) {
    const counters = await metrics()
    assert.match(counters, /^rtc_write_errors_total 0$/m)
    const drops = Number(
      /^rtc_subscriber_lag_drops_total (\d+)$/m.exec(counters)?.[1],
    )
    assert(Number.isSafeInteger(drops))
    console.log(
      stage,
      'subscriber lag drops',
      drops - previousDrops,
      'total',
      drops,
    )
    if (drops !== previousDrops)
      console.log(
        counters.match(
          /^rtc_(?:audio_backlog_drops|video_backlog_drops|subscriber_send_timeouts)_total \d+$/gm,
        ),
      )
    previousDrops = drops
    return counters
  }
  const read = () => Promise.all(pages.map(stats))
  const media = async () => {
    const before = await read()
    await wait(750)
    const after = await read()
    return after.map((rows, i) => {
      let paused = 0,
        audio = 0,
        video = 0
      rows.forEach((s, j) => {
        const prev = before[i][j]
        if (s.packets > prev?.packets) audio++
        if (s.v > prev?.v) video++
        else if (s.paused && prev?.paused && s.packets > prev.packets) paused++
      })
      return {
        audio,
        video,
        paused,
        links: rows.filter((s) => s.state === 'connected').length,
      }
    })
  }
  let samples,
    attempt = 0
  await until(async () => {
    samples = await media()
    if (++attempt % 10 === 0) console.log('waiting', samples)
    return samples.every(({ audio, video, links }, i) => {
      const expected = classroom ? Number(i !== 0) : count - 1
      return (
        links === perPage &&
        audio === expected &&
        video === Math.min(expected, baseline ? count : 3)
      )
    })
  }, 'media did not stabilize')
  const sum = (key) => samples.reduce((n, r) => n + r[key], 0)
  console.log({
    classroom,
    count,
    connections: sum('links'),
    audio: sum('audio'),
    video: sum('video'),
    elapsedMs: Math.round(performance.now() - started),
  })
  if (!baseline) {
    assert.match(
      await pressure('Joined'),
      new RegExp('rtc_sfu_links ' + sum('links') + '\\b'),
    )
    if (classroom) {
      assert.equal(await host.locator('.tile:visible').count(), 1)
      const controls = (n) =>
        host
          .locator('#members .row')
          .filter({ has: host.getByText('Guest ' + n, { exact: true }) })
      const promote = count >= 16 ? 2 : 1
      for (let n = 1; n <= promote; n++) {
        await controls(n).getByText('Allow', { exact: true }).click()
        const student = pages[n]
        await student.waitForFunction(
          () => !document.getElementById('audio').disabled,
        )
        await student.click('#audio')
        await student.click('#video')
        await until(
          async () =>
            (await media()).every(
              ({ audio, video }, i) =>
                audio === (i <= n ? n : n + 1) && video === audio,
            ),
          'promotion failed',
        )
        const links = count * (n + 1)
        assert.match(
          await pressure('Promoted guest ' + n),
          new RegExp('rtc_sfu_links ' + links + '\\b'),
        )
        console.log('verified publishers', n + 1, 'links', links)
      }
      if (count >= 32) {
        assert.equal(await host.locator('#grid .tile').count(), promote + 1)
        // Adaptive video can deliberately pause a source to protect audio.
        // Count only pauses acknowledged by the server, require every audio
        // path throughout and verify full video returns before revoking.
        let gaps = 0
        for (let k = 0; k < 6; k++) {
          await wait(1500)
          const moving = await media()
          await pressure('Playback ' + (k + 1))
          for (const [i, row] of moving.entries()) {
            assert.equal(row.links, promote + 1)
            assert.equal(row.audio, i <= promote ? promote : promote + 1)
            if (row.video === row.audio) continue
            console.log('Playback shortfall', { i, ...row })
            if (row.video + row.paused !== row.audio) gaps++
          }
        }
        assert.equal(gaps, 0, 'Unexplained playback gaps')
        await until(
          async () =>
            (await media()).every(
              ({ audio, video, links }, i) =>
                links === promote + 1 &&
                audio === (i <= promote ? promote : promote + 1) &&
                video === audio,
            ),
          'Video did not fully recover',
        )
        await pressure('Steady playback')
        await controls(3).getByText('Allow', { exact: true }).click()
        await host.getByText('Revoke one publishing grant first').waitFor()
        assert(await pages[3].locator('#audio').isDisabled())
      }
      for (let n = 1; n <= promote; n++)
        await controls(n).getByText('Block', { exact: true }).click()
      await until(
        async () => (await read()).every((rows) => rows.length === perPage),
        'revocation leaked links',
      )
      await pressure('Revoked')
      console.log('promotion and revocation OK')
    } else if (count >= 5) {
      const idle = host.locator('.tile[data-frame="off"]').first()
      await idle.waitFor()
      await idle.evaluate((box) => {
        box.dataset.pinned = 'yes'
        box.click()
      })
      await host
        .locator('.tile.focus[data-pinned="yes"][data-frame="ready"]')
        .waitFor()
      await until(
        async () => (await media())[0].video === 3,
        'focus exceeded video budget',
      )
      assert.equal(await host.evaluate(() => peers.length), count)
      console.log('focus without replacement OK')
    }
  }
  // The UI also disables reconnect before the server closes the socket.
  await Promise.all(pages.map((p) => p.click('#leave')))
  await until(async () => {
    const m = await metrics()
    return (
      /rtc_members 0\b/.test(m) && (baseline || /rtc_sfu_links 0\b/.test(m))
    )
  }, 'members leaked')
  if (!baseline) await pressure('Left')
  await Promise.all(pages.map((p) => p.close()))
}
try {
  if (seats <= 11) await run(seats, false)
  await run(seats, true)
} finally {
  await b.close()
}
