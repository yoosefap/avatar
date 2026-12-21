import assert from 'node:assert/strict'
import { b, base, join, metrics, stats, wait } from './browser.mjs'

const baseline = process.argv.includes('--baseline')
const seats = Number(
  process.argv.find((arg) => arg.startsWith('--seats='))?.split('=')[1] || 5,
)
assert(Number.isInteger(seats) && seats >= 2 && seats <= (baseline ? 8 : 16))

async function until(read, message) {
  for (let i = 0; i < 60; i++) {
    if (await read()) return
    await wait(500)
  }
  throw Error(message)
}

async function run(count, classroom) {
  const started = performance.now()
  const host = await join('Teacher', base, classroom)
  const pages = [host]
  for (let i = 1; i < count; i++)
    pages.push(await join('Guest ' + i, host.url()))
  const perPage = (i) => (classroom && !baseline ? (i === 0 ? 1 : 2) : count)
  const read = () => Promise.all(pages.map(stats))
  const media = async () => {
    const before = await read()
    await wait(750)
    const after = await read()
    return after.map((rows, i) => {
      let audio = 0,
        video = 0
      rows.forEach((s, j) => {
        const prev = before[i][j]
        if (s.packets > prev?.packets) audio++
        if (s.v > prev?.v) video++
      })
      return {
        audio,
        video,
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
        links === perPage(i) &&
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
      await metrics(),
      new RegExp('rtc_sfu_links ' + sum('links') + '\\b'),
    )
    if (classroom) {
      assert.equal(await host.locator('.tile:visible').count(), 1)
      const controls = (n) =>
        host
          .locator('#members .row')
          .filter({ has: host.getByText('Guest ' + n, { exact: true }) })
      const promote = count === 16 ? 2 : 1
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
        const links = count + (count - 1) * (n + 1)
        assert.match(
          await metrics(),
          new RegExp('rtc_sfu_links ' + links + '\\b'),
        )
        console.log('verified publishers', n + 1, 'links', links)
      }
      if (count === 16) {
        await controls(3).getByText('Allow', { exact: true }).click()
        await host.getByText('Revoke one publishing grant first').waitFor()
        assert(await pages[3].locator('#audio').isDisabled())
      }
      for (let n = 1; n <= promote; n++)
        await controls(n).getByText('Block', { exact: true }).click()
      await until(
        async () =>
          (await read()).every((rows, i) => rows.length === perPage(i)),
        'revocation leaked links',
      )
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
  await Promise.all(
    pages.map((p) =>
      p.evaluate(() => signal.send(JSON.stringify({ op: 'leave' }))),
    ),
  )
  await until(async () => {
    const m = await metrics()
    return (
      /rtc_members 0\b/.test(m) && (baseline || /rtc_sfu_links 0\b/.test(m))
    )
  }, 'members leaked')
  await Promise.all(pages.map((p) => p.close()))
}
try {
  if (seats <= 8) await run(seats, false)
  await run(seats, true)
} finally {
  await b.close()
}
