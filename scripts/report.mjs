import fs from 'node:fs'
const notes = {
  huddle:
    'Rust room owns media address, simulcast settings and recorder sink. Separate recording hooks from packet handling. Requires validating disk backpressure.',
  webrtc:
    'HEAD wraps a Sans-I/O RTC core with async adapters. Evaluate the older Tokio API separately because callbacks and transport ownership differ. Avoid assuming upgrade compatibility.',
  sfu: 'SSRC bindings and per-key subscribers in Rust. Adapt route isolation tests. Reusing the router would compromise independent design.',
  str0m:
    'Rust WebRTC with caller-driven inputs and deadlines. Attractive for shared UDP and deterministic testing. The application must schedule timers and bound socket work.',
  apprtc:
    'Rust async gRPC adapter drives a Sans-I/O SFU. Study command dispatch. Separate RPC infrastructure adds deployment work.',
  'videocall-rs':
    'Cargo workspace splits Dioxus UI, client, mic encoder and transport. Isolate UI from transport. Browser codec and WASM build burden need separate tests.',
  'atm0s-media-server':
    'Cluster room composes metadata and publisher/subscriber channels. Defer distributed membership until measured single-node limits.',
  alviorelay:
    'Rust SFU separates feedback, NACK and bandwidth estimation modules. Study impairment cases before implementing custom control loops.',
  livekit:
    'Go forwarder models pause reasons and video allocation transitions. Useful policy reference. A second runtime is outside the core.',
  'jitsi-videobridge':
    'Java conference coordinates event export and synthetic sources. Borrow test concepts. JVM deployment is outside scope.',
  'Signal-Calling-Service':
    'Rust shared SFU state indexes call and demultiplexing identifiers. Study bounded lifetimes independently. Strong copyleft requires legal review.',
  coturn:
    'C allocation implementation exposes relay session failures. Test as an optional external ICE relay. Allocation abuse requires quotas and authentication.',
}
const read = (p) => {
  try {
    return JSON.parse(fs.readFileSync('.lab/' + p + '.json'))
  } catch {
    return {}
  }
}
let table =
  '# Source snapshot · 2026-12-15\n\nProject | HEAD | GitHub license detection | Latest release observed | Test paths¹ | Routing / lesson and cost\n---|---|---|---|---|---\n'
for (const [n, note] of Object.entries(notes)) {
  const c = read(n + '-commits'),
    m = read(n + '-'),
    r = read(n + '-releases'),
    t = read(n + '-git').tree || []
  const path = fs
    .readFileSync('scripts/sample.ps1', 'utf8')
    .match(new RegExp("[' ]?" + n + "'?='([^']+)'"))?.[1]
  const l = m.license?.spdx_id || 'unknown',
    tag = r.tag_name || 'unknown',
    tests = t.filter((x) => /test/i.test(x.path)).length
  const link = c.html_url.replace('/commit/', '/blob/') + '/' + path
  table +=
    '[' +
    n +
    '](projects/' +
    n +
    '.md) | ' +
    c.sha.slice(0, 9) +
    ' | ' +
    l +
    ' | ' +
    tag +
    ' | ' +
    tests +
    ' | ' +
    note +
    '\n'
  fs.writeFileSync(
    'docs/research/projects/' + n + '.md',
    '# ' +
      m.full_name +
      '\n\nSnapshot 2026-12-15 · [' +
      c.sha +
      '](' +
      c.html_url +
      ') · committed ' +
      c.commit.committer.date +
      ' · release ' +
      tag +
      ' · detected license ' +
      l +
      '\n\n[Sampled source](' +
      link +
      ') · [tree](' +
      c.html_url.replace('/commit/', '/tree/') +
      ')\n\n' +
      note +
      '\n\nTree entries matching test = ' +
      tests +
      '. Open issues including PRs at sampling = ' +
      m.open_issues_count +
      '. These are activity indicators only. See [review limits](../README.md) for unverified properties.\n',
  )
}
fs.writeFileSync(
  'docs/research/feature-matrix.md',
  table +
    '\n¹ Tree names containing test, including directories. Zero may indicate missing metadata. Unknown release includes API failures. NOASSERTION requires manual review.\n',
)
