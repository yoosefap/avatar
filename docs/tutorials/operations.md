# Verify an Avatar deployment

[README](../../README.md) · [Documentation](../index.md) · [Troubleshooting](troubleshooting.md)

This exercise separates the web service, room control and media paths. Start with a local instance and two browser profiles. Use a third profile to test migration. For reachability outside the host you also need a second device.

## Pick the correct setup

| Test environment | Configure first | Boundary to verify |
| --- | --- | --- |
| One computer | [Extract a server archive](../deployment/release.md) or [build from source](../../README.md#build-from-source) | Loopback HTTP and local browser media |
| Two devices on one subnet | [Trusted LAN deployment](../deployment/lan.md) | Trusted HTTPS name and reachable SFU media interface |
| Different Internet connections | [Internet deployment](../deployment/internet.md) and [security model](../security/threats.md) | Publicly reachable signaling, SFU UDP ports and restricted TURN as required |

Use a clean shell for the default local instance. Avatar reads the process environment at startup. It does not read a .env file. The examples below assume the default port and no creation key on loopback. Keep externally reachable instances protected.

## Check the web service

With the server running, open a second terminal. In PowerShell 7 run the following.

```powershell
$base = 'http://127.0.0.1:8080'
Invoke-RestMethod "$base/version"
Invoke-RestMethod "$base/ready"
Invoke-RestMethod "$base/metrics"
```

On Linux or macOS with curl, use the equivalent commands.

```sh
base=http://127.0.0.1:8080
curl -fsS "$base/version"
curl -fsS "$base/ready"
curl -fsS "$base/metrics"
```

Expect the server version, `ok` and aggregate counters. A protected deployment requires the creation bearer key for metrics. Use an authorized private monitoring client. Never put credentials into a URL, a shared command transcript or a browser screenshot. Readiness covers HTTP only.

## Check room access

1. Open the configured origin. If using HTTPS, match the configured scheme, hostname and port. The host supplies the creation key. Invite the second profile.
2. Verify two members in the roster. Exchange a short message. Lock the room and check that a fresh guest cannot join. Unlock before the three-person exercise.
3. If creation fails, distinguish a missing or incorrect key (401), a mismatched Host or Origin (403), and server room capacity (429). Verify routing and policy before changing credentials.

## Verify the media path

Use a fresh room for each row. Speak, move and compare the two ends. Keep the room open while sampling metrics. Counters are process-wide, so avoid unrelated traffic when interpreting differences.

| Exercise | Expected observation | If it fails |
| --- | --- | --- |
| **Direct** with a host and one trusted guest, P2P allowed | Route shows P2P. An isolated call adds no SFU ingress traffic. | Check peer connectivity and whether relay policy supports peer-to-peer destinations. |
| **Server (SFU)** with two active senders | SFU links appear and ingress packets rise. Both sides hear and see each other. | Check the media interface, advertised address, UDP mapping and host firewall. |
| **Automatic** with a third guest | An initial P2P pair moves to SFU. Media continues after the third participant leaves. | Verify an SFU-only call first. A failed migration can roll back to P2P. |
| **Classroom** with one guest | The guest listens. After a grant and unmute, the teacher hears the guest. | Check grants and device permissions before changing network settings. |

Observe `rtc_members`, `rtc_sfu_links`, `rtc_ingress_packets_total` and `rtc_write_errors_total`. Growing ingress counts confirm packets reached the server. They cannot prove successful playback. Compare with [two-device reports](../testing/field.md).

## Isolate TURN

For a local Docker exercise, follow the [private Coturn trial](../../README.md#run-a-private-coturn-trial). The fixture is restricted to that host and Direct calls. Stop the interactive trial before running another Coturn test that uses its port.

For a routed deployment, follow [Verify reachability](../deployment/internet.md#verify-reachability) on a separate test instance. Force relay policy and verify selected paths on both browsers. Test UDP and TCP separately. The [example Coturn policy](../../configs/coturn.conf.example) restricts destinations to the SFU. Pair it with `RTC_ALLOW_P2P=false`. A successful P2P trial on another relay does not validate this policy.

## Finish or roll back

End each test room. Check that the member and link counts return toward the initial values. Empty rooms can remain until expiry, and interrupted sessions can reserve resources briefly. Keep the previous verified archive and its matching configuration. Schedule a maintenance window before restarting an occupied server. Restarting invalidates existing rooms.

After any deployment change, repeat the version, room and media checks. Record the release, route, expected result and observed failure without private session data.
