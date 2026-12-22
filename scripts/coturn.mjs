import { localUdp } from './local-udp.mjs'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { relayHandover } from '../tests/relay-handover.mjs'

// A private relay-only lab. Limit both the listener and peer destinations.
const image =
  'coturn/coturn@sha256:ccdbc51e6f072130b0fc9eebda21f8d026d0a25581746c52557e887818011a3f'
const name = 'avatar-turn-' + randomBytes(6).toString('hex')
const secret = randomBytes(32).toString('hex')
const options = { windowsHide: true, stdio: 'ignore' }
const host = '127.0.0.1'
const protocol = process.argv.includes('--tcp') ? 'tcp' : 'udp'
let udp
const base = (process.env.AVATAR_TEST_BASE = 'http://' + host + ':18785')
const config = [
  'realm=avatar.local',
  'use-auth-secret',
  'static-auth-secret=' + secret,
  'fingerprint',
  'no-tls',
  'no-cli',
  'no-multicast-peers',
  'no-tcp-relay',
  'no-stdout-log',
  'log-file=/dev/null',
  'pidfile=/tmp/turn.pid',
  'min-port=52000',
  'max-port=52063',
  'user-quota=12',
  'total-quota=32',
  'max-bps=2000000',
  'denied-peer-ip=0.0.0.0-255.255.255.255',
].join('\n')
const relay = spawn(
  'docker',
  [
    'run',
    '--rm',
    '-i',
    '--name',
    name,
    '--log-driver=none',
    '--read-only',
    '--tmpfs',
    '/var/lib/coturn:rw,size=4m',
    '--tmpfs',
    '/tmp:rw,noexec,nosuid,size=8m',
    '--cap-drop=ALL',
    '--cap-add=NET_BIND_SERVICE',
    '--security-opt=no-new-privileges',
    '--memory=192m',
    '--cpus=1',
    '-p',
    host + '::3478/' + protocol,
    '--entrypoint',
    'sh',
    image,
    '-ec',
    'umask 077; cat >/tmp/turn.conf; ip=$(hostname -i); exec turnserver -c /tmp/turn.conf --listening-ip="$ip" --relay-ip="$ip" --allowed-peer-ip="$ip" --relay-threads=2',
  ],
  { ...options, stdio: ['pipe', 'ignore', 'ignore'] },
)
relay.stdin.on('error', () => {})
relay.stdin.end(config + '\n')
let server,
  browser,
  stopped = false
function shutdown() {
  if (stopped) return
  stopped = true
  udp?.close()
  server?.kill()
  spawnSync('docker', ['rm', '-f', name], { ...options, timeout: 15000 })
  relay.kill()
}
process.on('exit', shutdown)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => process.exit(1))
try {
  for (let n = 0; n < 90; n++) {
    if (relay.exitCode !== null)
      throw Error('Coturn failed to start. Check Docker and the pinned image.')
    await wait(1000)
    if (
      spawnSync(
        'docker',
        ['exec', name, 'test', '-s', '/tmp/turn.pid'],
        options,
      ).status === 0
    )
      break
    if (n === 89) throw Error('Coturn startup timed out')
  }
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('RTC_')),
  )

  // Docker reserves the host port atomically, even with other labs running.
  const mapping = spawnSync('docker', ['port', name, '3478/' + protocol], {
    windowsHide: true,
    timeout: 5000,
    encoding: 'utf8',
  })
  const port = Number(/^127\.0\.0\.1:(\d+)$/.exec(mapping.stdout?.trim())?.[1])
  if (
    mapping.status !== 0 ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw Error('Missing loopback-only Coturn port mapping')
  if (protocol === 'udp') udp = await localUdp(port)
  server = spawn('target/release/avatar-server', [], {
    ...options,
    env: {
      ...env,
      RTC_PORT: '18785',
      RTC_TURN_SECRET: secret,
      RTC_ICE_POLICY: 'relay',
      RTC_TURN_URLS: udp?.url ?? `turn:${host}:${port}?transport=tcp`,
    },
  })
  await wait(900)
  if (server.exitCode !== null || !(await fetch(base + '/ready')).ok)
    throw Error('Avatar did not start')
  const { b, join } = await import('../tests/browser.mjs')
  browser = b
  const a = await join('A', base, false, 'p2p')
  const other = await join('B', a.url())
  await relayHandover(a, other, protocol, udp?.reset)
  await browser.close()
  if (process.argv.includes('--serve')) {
    console.log(
      'Private Coturn (' +
        name +
        ') running with Avatar at ' +
        base +
        ' (select P2P). Ctrl+C stops both.',
    )
    await Promise.race(
      [relay, server].map(
        (child) => new Promise((resolve) => child.once('exit', resolve)),
      ),
    )
  }
} finally {
  await browser?.close()
  shutdown()
}
