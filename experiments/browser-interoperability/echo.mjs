import { chromium } from 'playwright-core'
const b = await chromium.launch({
  channel: 'chrome',
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
  ],
})
try {
  const p = await b.newPage()
  p.on('console', (m) => console.log(m.text()))
  await p.goto('http://127.0.0.1:8098')
  console.log(
    await p.evaluate(async () => {
      const pc = new RTCPeerConnection()
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      })
      stream.getTracks().forEach((t) => pc.addTrack(t, stream))
      pc.ontrack = (e) => {
        let v = document.createElement('video')
        v.muted = true
        v.srcObject = e.streams[0]
        document.body.append(v)
        v.play()
      }
      await pc.setLocalDescription(await pc.createOffer())
      const sdp = await (
        await fetch('/offer', { method: 'POST', body: pc.localDescription.sdp })
      ).text()
      console.log(
        sdp.split('\n').filter((l) => l.includes('candidate:')).length,
      )
      pc.oniceconnectionstatechange = () => console.log(pc.iceConnectionState)
      await pc.setRemoteDescription({ type: 'answer', sdp })
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 250))
        const stats = [...(await pc.getStats())]
          .map((x) => x[1])
          .filter((x) => x.type === 'inbound-rtp')
        const video = stats.find((x) => x.kind === 'video')?.framesDecoded,
          audio = stats.find((x) => x.kind === 'audio')?.totalSamplesReceived
        if (i % 10 === 0)
          console.log(
            video,
            audio,
            JSON.stringify(
              stats.map((s) => [s.kind, s.bytesReceived, s.packetsReceived]),
            ),
          )
        if (video > 5 && audio > 1000) return { video, audio }
      }
      throw Error(pc.connectionState)
    }),
  )
} finally {
  await b.close()
}
