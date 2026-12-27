# Controlled Internet deployment

This guide assumes a host you control, routable media ports and a trusted HTTPS origin. The repository supplies no public host or relay. Replace the reserved example names and addresses. Use the [LAN guide](lan.md) for a private subnet and the [local Coturn trial](../../README.md#run-a-private-coturn-trial) for two browsers on one computer.

## Plan the paths

| Endpoint | Example inbound ports | Purpose |
| --- | --- | --- |
| Avatar | TCP 8443 | HTTPS page, room API and secure WebSocket |
| Avatar | UDP 50000–50511 | ICE, DTLS-SRTP and RTCP on the SFU |
| Separate Coturn host | UDP and TCP 3478, TCP 5349 | TURN client connections, including TLS on 5349 |
| Separate Coturn host | UDP 52000–52511 | Allocated relay ports to authorized peers |

Use an active local IPv4 interface. On a directly attached public address, the local and advertised IPs can be equal. With one-to-one NAT, forward the advertised UDP range to the local interface preserving port numbers. A signaling tunnel cannot make an unreachable SFU address routable. Browser TURN still needs a UDP path from the relay to the SFU. An ISP's carrier-grade NAT without inbound routing may prevent this.

Each SFU peer uses a media socket. A full meeting with N publishers targets N² peers. Classes with P permitted publishers target N + (N − 1) × P. Size the host port range across rooms, including pending and retained sessions.

## Configure a restricted relay

Use the [sample Coturn configuration](../../configs/coturn.conf.example) for an SFU-only deployment. Replace addresses, realm, certificate chain and key paths. Provision the shared secret privately on both servers. Keep allocation quotas, bandwidth limits, destination controls and an independent firewall. Synchronize clocks. The relay certificate must cover the relay hostname.

The sample only permits the SFU destination. Set `RTC_ALLOW_P2P=false` for this arrangement. Relaying both ends of a Direct call requires a separate policy allowing those two allocations to communicate. Use a dedicated test relay restricted to the intended peers. Never open unrestricted relay egress to make a test pass.

## Start the server

After the [release build](../../README.md#build-from-source), run from the project root in PowerShell 7. Use independent random secrets of at least 32 visible ASCII characters with no spaces. Enter the Coturn signing secret only on the servers.

```powershell
$env:RTC_BIND='10.0.0.8'
$env:RTC_PORT='8443'
$env:RTC_ORIGIN='https://meet.example.org:8443'
$env:RTC_CERT='C:\certs\fullchain.pem'
$env:RTC_KEY='C:\certs\privkey.pem'
$env:RTC_CREATE_KEY=Read-Host 'Room creation key' -MaskInput
$env:RTC_MEDIA_IP='10.0.0.8'
$env:RTC_PUBLIC_IP='203.0.113.8'
$env:RTC_UDP_RANGE='50000-50511'
$env:RTC_ALLOW_P2P='false'
$env:RTC_STUN_URLS='stun:turn.example.org:3478'
$env:RTC_TURN_URLS='turn:turn.example.org:3478?transport=udp,turn:turn.example.org:3478?transport=tcp,turns:turn.example.org:5349?transport=tcp'
$env:RTC_TURN_SECRET=Read-Host 'TURN shared secret' -MaskInput
$env:RTC_ICE_POLICY='all'
.\target\release\avatar-server.exe
```

Avatar reads process environment variables at startup. It does not load a .env file. Restarting invalidates existing rooms. Close the shell and start in a clean environment to restore local defaults.

| Setting | Default and validation |
| --- | --- |
| `RTC_WORKERS` | Tokio worker threads, 1–64. Defaults to available parallelism capped at four. Benchmark larger pools against your load. |
| `RTC_BIND`, `RTC_PORT` | 127.0.0.1 and 8080. Bind a specific IPv4 interface. |
| `RTC_ORIGIN`, `RTC_CERT`, `RTC_KEY` | HTTPS origin without a trailing slash, full chain and key in PEM. Port must match the listener. Required off loopback. |
| `RTC_CREATE_KEY` | Required with HTTPS. Protects creation and metrics. Guests receive only an invite. |
| `RTC_MEDIA_IP`, `RTC_PUBLIC_IP` | Pin local SFU address and optionally advertise a public IPv4. Advertising requires TLS and a pinned media IP. |
| `RTC_UDP_RANGE` | Inclusive range with at least 16 ports above 1023. Defaults to 50000–50511 with an advertised address, otherwise dynamic. |
| `RTC_ALLOW_P2P` | Defaults to true. False forces server routing. |
| `RTC_STUN_URLS`, `RTC_TURN_URLS` | Optional comma-separated lists, at most eight entries each. Keep credentials out of URLs. |
| `RTC_TURN_SECRET` | Signing secret for time-limited browser credentials. For an isolated trial, the [temporary account](../testing/handover.md) is a separate authentication option. |
| `RTC_ICE_POLICY` | Defaults to all. Relay requires TURN URLs and credentials. |
| `RTC_SIMULCAST` | Defaults to false. Set true for the [two-layer SFU trial](../adr/0031-two-video-layers.md). Direct calls are unchanged. |

## Admission limits

These settings apply to source builds from 0.12.0. Use positive integers within the ranges below. Invalid values stop startup. Changes require a restart.

| Variable | Default | Maximum | Resource |
| --- | ---: | ---: | --- |
| `RTC_MAX_ROOMS` | 64 | 1024 | Rooms including unused invitations until expiry |
| `RTC_MAX_SESSIONS` | 256 | 4096 | Admitted and resumable sessions |
| `RTC_SESSIONS_PER_IP` | 32 | 4096 | Sessions per socket peer address |
| `RTC_MAX_PENDING` | 64 | 1024 | WebSockets awaiting admission |
| `RTC_PENDING_PER_IP` | 6 | 1024 | Pending sockets per peer address |
| `RTC_WS_ATTEMPTS_PER_IP` | 48 | 4096 | Accepted upgrades per peer address in a fixed ten-second window |

The first frame must arrive within eight seconds. An idle socket reserves only pending capacity. The server returns HTTP 429 for per-address upgrade limits and 503 for global pending or source table exhaustion. A rejected new session receives `capacity` after upgrade. A full room registry returns HTTP 429 on creation. A retained session occupies its seat for up to 25 seconds after disconnect. A successful resume transfers that charge to the new address. See [admission design](../adr/0030-signaling-admission.md).

For a classroom on a shared network, start with staggered joins. Check `rtc_pending_ws`, `rtc_members`, reconnects and refusal counts at the edge before tuning. A school, mobile carrier NAT or reverse proxy can present one address for many participants. The server ignores forwarded IP headers. Enforce separate client limits and request timeouts at a trusted proxy before raising its shared quota. Keep the per-IP pending ceiling below the global one.

The per-room budget is 121 SFU peer connections. An eleven-person meeting can use all 121. A 40-person class uses 40 with the teacher alone publishing and 120 with two more speakers. The default 32 sessions per IP can limit a school behind one NAT. When appropriate set `RTC_SESSIONS_PER_IP` to 40 or higher while preserving a bounded global quota and rate limit. Plan one UDP port per live link plus headroom for reconnects and other rooms. A range of 16 ports will run out before a full class connects. See [capacity testing](../testing/soak.md). Size CPU, bandwidth, UDP ports and TURN allocations separately. The configured session limit gives no throughput guarantee.

## Verify reachability

1. Open the configured origin on a computer. Create a meeting and share the invitation privately with a phone using cellular data. Allow camera and microphone access.
2. Check both directions of speech and motion. Try camera switching and screen sharing. A TURN indicator means at least one selected path involves a relay. With the default policy, a browser may reach the SFU directly.
3. Restart with `RTC_ICE_POLICY=relay` and create a new room. For a TLS-only trial retain only the turns URL with TCP transport. Check each local selected candidate and advancing audio and video counters. Use the [handover checklist](../testing/handover.md) to record actual network transitions.
4. Test **Save data**, **Prioritize audio** and the return to automatic. A paused video sender may keep its camera open.
5. If only signaling works, check the selected media interface, UDP forwarding in both directions, relay ACLs, credentials and clock alignment. Keep TLS and access checks enabled while debugging.

## Monitor and restrict access

GET /health checks HTTP reachability. GET /metrics requires the creation bearer key when configured. Monitor `rtc_rooms`, `rtc_members`, `rtc_sfu_links`, `rtc_session_resumes_total`, `rtc_ingress_packets_total`, `rtc_ingress_payload_bytes_total` and `rtc_write_errors_total`. SFU ingress counters exclude P2P traffic. Compare `rtc_rtp_waiting_for_pair_total` (RTP sends skipped during initial setup or ICE restart) with `rtc_write_errors_total` (failed writes). A short rise in skipped sends during restart can coincide with a playback gap. Continued growth after recovery warrants checking the selected pair and UDP reachability. Check `rtc_subscriber_lag_drops_total` for skipped subscriber backlog and timed-out enqueues. The 0.20 server also exports `rtc_audio_backlog_drops_total`, `rtc_video_backlog_drops_total` and `rtc_subscriber_send_timeouts_total` to distinguish skipped queues from stalled writes. The aggregate counter measures local pressure and does not count Internet packet loss. Keep diagnostics private.

The invite is reusable. Lock before removal. SFU media terminates at the server. Add verified identity, edge rate limits, abuse protection, relay monitoring and dependency review before widening exposure. Never log SDP, secrets, invitations or signaling bodies. See the [security model](../security/threats.md).
