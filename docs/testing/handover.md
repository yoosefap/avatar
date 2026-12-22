# TURN and network handover

Use a computer and phone on two independent Internet connections for a physical trial. Two synthetic browsers can verify ICE restart, session continuity and media delivery through a relay. Only a physical trial can check the phone's transition between Wi-Fi and cellular data.

## Choose a path

Start with the [Internet deployment guide](../deployment/internet.md). Use a private room, synchronized clocks, two headsets and a valid HTTPS origin reachable through both networks. Keep the computer on its original connection. Use a Direct room for the first test with P2P enabled and an appropriate relay policy. Repeat in a fresh Server (SFU) room to test the server route.

- For normal ICE selection use `RTC_ICE_POLICY=all`. Record whether the selected candidates involve TURN.
- For a forced relay use `RTC_ICE_POLICY=relay` with `RTC_TURN_URLS` and `RTC_TURN_SECRET`. Both ends of a relayed P2P call must be allowed to reach the other allocation. An SFU-only destination list will block this. Use a separate authenticated test relay with strict quotas and destination limits.
- For an isolated short test, omit the signing secret and supply `RTC_TURN_USERNAME`, `RTC_TURN_CREDENTIAL` and `RTC_TURN_EXPIRES` together. The expiry is an absolute Unix time in seconds, up to an hour after server startup. Obtain it from the issuer. Every admitted participant shares this temporary account. There is no automatic renewal.

Never send credentials in chat, include them in URLs or store them in the repository or reports. Do not use the test relay for public service.

## Two-phone trial in Iran

This is a test procedure. No results are available for the 0.12 build on Iranian networks.

1. Use two consenting participants in Iran, a reachable HTTPS server and an authorized public TURN service with short-lived credentials. Keep phone A on fixed broadband Wi-Fi and start phone B on independent cellular data. Confirm the networks on the devices. Avoid a shared hotspot. Use headphones and keep both browsers visible.
2. Run the relay check below. Start a fresh Direct room with normal ICE, then repeat with forced relay. Repeat in a Server room. Use new invitations after each restart. For a failed UDP trial repeat with only the authorized TCP or TLS endpoint. Identify the selected transport separately from the offered URLs.
3. Start [local reports](field.md) on both phones. Read alternating numbered phrases and keep a moving subject visible for 20 seconds. Move B to Wi-Fi for 30 seconds, then back to cellular for 30 seconds without reloading. Repeat with roles reversed. Record transition times and real gaps in each direction using the table below, replacing computer with the stationary phone.
4. In forced-relay runs require a selected local relay candidate on every active connection before and after each transition. Check received audio, visible motion and reports at both ends. Record a missing candidate, unconfirmed network or incomplete report as unknown. Report any manual recovery separately.
5. Compare the reports offline, record the build, OS, browser, network types and aggregate results, then end the rooms and retire trial credentials. Keep raw reports private. Exclude phone numbers, addresses, invites, names and media from shared results.

## Verify the relay independently

For a relay you are authorized to test, create a private JSON file outside the repository. Keep it below 16 KiB. Supply `urls` as an array of one to eight TURN URLs with explicit ports, `username` and `credential` as strings, and `expires` as an integer Unix timestamp with 90–3600 seconds remaining.

```powershell
npm ci --ignore-scripts
npm run build
cargo build --release --locked
node scripts/check-turn.mjs C:\private\avatar-relay.json
```

This runs two synthetic browser contexts on one machine. It requires relay candidates at both ends, increasing audio packets and jitter buffer output, and decoded video. It then interrupts the WebSocket and checks for new ICE credentials, the original member ID and peer connection, and fresh two-way media. CI uses a local UDP relay without public credentials. The separate Docker UDP test also discards local forwarding mappings.

## Run the physical trial

1. Connect the phone to Wi-Fi that has working Internet access. Confirm cellular data is available. Join on both devices, grant camera and microphone access, and follow the [field guide](field.md) to start recording diagnostics on both sides.
2. Keep the phone unlocked and the pages in the foreground. Speak and move for 20 seconds. Confirm intelligible speech and moving video in both directions. In a relay-only test confirm the selected paths.
3. Note the time and turn off Wi-Fi on the phone without refreshing either page. Confirm the phone is using cellular data. Continue speaking and moving for at least 30 seconds.
4. Turn Wi-Fi back on. Check actual association and Internet access. Continue for another 30 seconds. Note any need to use **Reconnect media**, reload or rejoin.
5. Save both JSON reports before leaving. Compare them offline. Record observations for each direction separately using the table below. Retain the build, browser versions and room mode alongside the results.

| Transition | Direction | Speech returned | Motion returned | Rejoined or intervened | Evidence and gaps |
| --- | --- | --- | --- | --- | --- |
| Wi-Fi to cellular | Phone to computer | | | | |
| Wi-Fi to cellular | Computer to phone | | | | |
| Cellular to Wi-Fi | Phone to computer | | | | |
| Cellular to Wi-Fi | Computer to phone | | | | |

## Interpret gaps

Compare the last observed increase before the interruption with the first subsequent increase in each receive counter. Treat counter resets as a new baseline. Report sampling resolution with the interval. Mark hidden tabs and missing samples as unknown. A packet counter can progress while sound is distorted. A decoded frame may never reach the display.

The initial network label, an ICE pair change or an increase of `rtc_session_resumes_total` alone cannot establish a switch of carrier. The server counter covers all sessions. If the device reports an unknown network, verify association separately and repeat if needed. Do not count a failed initial connection as a successful handover.
