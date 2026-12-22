# Run Avatar on a trusted LAN

Use this setup for a computer and phone on the same trusted network. Neither device needs a public address. To switch the phone to cellular, first set up a [routable origin and media path](internet.md).

## Prepare the host

1. [Build the release executable](../../README.md#build-from-source) or [extract a server archive](release.md). For an archive, run the executable from its extracted folder instead of the build path below. Select a private IPv4 address on the server. Replace the sample address and hostname below.
2. Arrange DNS so both devices resolve the name to the server. Install a PEM certificate chain for that name that both devices trust. Store the private key outside the repository. Never bypass certificate verification.
3. Restrict inbound TCP 8443 and UDP 50000–50063 to the trusted subnet for this example. The TCP listener and the SFU media interface are configured separately. Without an explicit media IP the SFU can gather other private interfaces. With unrestricted UDP ports it uses dynamic ports.
4. Generate a random room creation key of at least 32 printable ASCII characters without spaces. Give it only to authorized hosts. Keep the TLS private key on the server.

Run from the root in a fresh PowerShell 7 process. Enter the creation key at the masked prompt.

```powershell
$env:RTC_BIND='192.168.10.8'
$env:RTC_PORT='8443'
$env:RTC_ORIGIN='https://meet.example.test:8443'
$env:RTC_CERT='C:\certs\chain.pem'
$env:RTC_KEY='C:\certs\key.pem'
$env:RTC_CREATE_KEY=Read-Host 'Room creation key' -MaskInput
$env:RTC_MEDIA_IP='192.168.10.8'
$env:RTC_UDP_RANGE='50000-50063'
.\target\release\avatar-server.exe
```

The example range is for a small trial. Concurrent rooms, pending negotiations and retained sessions compete for sockets. Match the exact HTTPS origin, port and hostname without a trailing slash. The server requires TLS off loopback.

## Test and troubleshoot

Open the same HTTPS origin on both devices. Create a **Server (SFU)** meeting on the first device with the creation key. The second device only needs the guest invitation. Verify speech and moving video in both directions. Try screen sharing, locking, a classroom grant and revocation, then a short disconnect. Use [local reports](../testing/field.md) for a repeatable comparison.

If chat works without media, check UDP firewall rules, the selected adapter, client isolation on the access point, browser permissions and blocked audio playback. A Direct room can help isolate an SFU routing problem. A successful loopback TLS check does not validate LAN routing.

Stop with Ctrl+C and close the shell to remove its environment. Start the server in a fresh shell to return to localhost defaults.
