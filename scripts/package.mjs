// Build an archive from this checkout, then exercise the packaged binary.
import { spawn, execFileSync } from 'node:child_process'
import {
  readFileSync,
  copyFileSync,
  mkdirSync,
  readdirSync,
  cpSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { createServer } from 'node:net'
import { once } from 'node:events'
import assert from 'node:assert/strict'

const { version } = JSON.parse(readFileSync('package.json'))
const platform = { win32: 'windows', linux: 'linux', darwin: 'macos' }[
  process.platform
]
const web = process.argv.includes('--web')
const label = web ? 'web' : platform + '-' + process.arch
assert.match(version, /^\d+\.\d+\.\d+$/)
assert.match(label, /^(web|(windows|linux|macos)-(arm64|x64))$/)
if (process.env.GITHUB_REF_TYPE === 'tag')
  assert.equal(process.env.GITHUB_REF_NAME, 'v' + version)
const name = 'avatar-' + version + '-' + label
const bin = process.platform === 'win32' ? '.exe' : ''
mkdirSync('dist/archives', { recursive: true })
const cwd = mkdtempSync(resolve('dist', 'staging-'))
const dir = resolve(cwd, name)
try {
  mkdirSync(dir)
  for (const file of [
    'LICENSE',
    'THIRD_PARTY_NOTICES.md',
    'docs/web-licenses.txt',
    'docs/deployment/release.md',
  ])
    copyFileSync(file, dir + '/' + file.split('/').pop())
  const assets = 'apps/web/dist'
  const manifest = JSON.parse(readFileSync(assets + '/manifest.webmanifest'))
  assert.equal(manifest.start_url, '/')
  const files = [
    'index.html',
    'app.js',
    'app.css',
    'avatar.svg',
    'arabic.woff2',
    'latin.woff2',
    'manifest.webmanifest',
    ...manifest.icons.map((icon) => icon.src.slice(1)),
  ]
  assert.deepEqual(readdirSync(assets).sort(), [...files].sort())
  if (web) cpSync(assets, dir + '/web', { recursive: true })
  else {
    for (const file of ['LICENSE-APACHE', 'LICENSE-MIT', 'README.md'])
      copyFileSync('compat/webrtc-020/' + file, dir + '/webrtc-' + file)
    const host = execFileSync('rustc', ['-vV'], { encoding: 'utf8' }).match(
      /^host: ([^-]+)/m,
    )?.[1]
    assert.equal(host, process.arch === 'arm64' ? 'aarch64' : 'x86_64')
    for (const [src, dest] of [
      ['avatar-server', 'avatar-server'],
      ['examples/compare', 'compare'],
    ])
      copyFileSync('target/release/' + src + bin, dir + '/' + dest + bin)
    const reservation = createServer().listen(0, '127.0.0.1')
    await once(reservation, 'listening')
    const port = reservation.address().port
    reservation.close()
    await once(reservation, 'close')
    const server = spawn(dir + '/avatar-server' + bin, [], {
      env: { RTC_PORT: String(port), SystemRoot: process.env.SystemRoot },
      stdio: 'ignore',
      windowsHide: true,
    })
    const origin = 'http://127.0.0.1:' + port
    try {
      for (let i = 0; i < 60; i++) {
        assert.equal(server.exitCode, null)
        if (
          await fetch(origin + '/ready')
            .then((r) => r.ok)
            .catch(() => false)
        )
          break
        await wait(100)
      }
      assert.equal(await (await fetch(origin + '/version')).text(), version)
      for (const file of files) {
        const res = await fetch(
          origin + '/' + (file === 'index.html' ? '' : file),
        )
        assert(
          res.ok &&
            readFileSync(assets + '/' + file).equals(
              Buffer.from(await res.arrayBuffer()),
            ),
          file,
        )
      }
    } finally {
      server.kill()
    }
  }
  const archive = name + (platform === 'windows' || web ? '.zip' : '.tar.gz')
  if (platform === 'windows')
    execFileSync(
      'pwsh',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "Compress-Archive -LiteralPath '" +
          name +
          "' -DestinationPath '" +
          archive +
          "' -ErrorAction Stop",
      ],
      { cwd },
    )
  else if (web) execFileSync('zip', ['-qr', archive, name], { cwd })
  else execFileSync('tar', ['-czf', archive, name], { cwd })
  renameSync(resolve(cwd, archive), resolve('dist', 'archives', archive))
  console.log('Packaged ' + name)
} finally {
  rmSync(cwd, { recursive: true, maxRetries: 3 })
}
