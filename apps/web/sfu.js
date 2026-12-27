// The publisher sends q (small) and f (full) over one ICE transport.
// Receivers keep separate VP8 sequence spaces and render only the selected track.
import { t } from './ui.js'

export function selectLayer(link, low) {
  const track = link.videoTracks?.[Number(low)]
  if (!track || link.stream.getVideoTracks()[0] === track) return
  for (const old of link.stream.getVideoTracks()) link.stream.removeTrack(old)
  link.stream.addTrack(track)
  link.videoGap = true
}

function publishVideo(pc) {
  try {
    return pc.addTransceiver('video', {
      direction: 'sendonly',
      sendEncodings: [
        {
          rid: 'q',
          scaleResolutionDownBy: 2,
          maxBitrate: 150000,
          maxFramerate: 12,
        },
        {
          rid: 'f',
          scaleResolutionDownBy: 1,
          maxBitrate: 750000,
          maxFramerate: 24,
        },
      ],
    })
  } catch {
    return pc.addTransceiver('video', { direction: 'sendonly' })
  }
}

export async function connectSfu(
  target,
  {
    links,
    ice,
    request,
    simulcast,
    largeClass,
    source,
    route,
    epoch,
    attach,
    send,
    tiles,
    recover,
    updateVideos,
    note,
    connected,
  },
) {
  const kinds = ['audio', 'video']
  const up = target === 'self',
    pc = new RTCPeerConnection(ice)
  const link = {
    pc,
    request,
    senders: {},
    stream: new MediaStream(),
    requestedPause: false,
  }
  links.set(target, link)
  for (const k of kinds) {
    const tr =
      up && simulcast && k === 'video'
        ? publishVideo(pc)
        : pc.addTransceiver(k, {
            direction: up ? 'sendonly' : 'recvonly',
            ...(up && largeClass && k === 'video'
              ? {
                  sendEncodings: [
                    {
                      maxBitrate: 540000,
                      maxFramerate: 15,
                      scaleResolutionDownBy: 1.5,
                    },
                  ],
                }
              : {}),
          })
    link.senders[k] = tr.sender
  }
  if (!up && simulcast) {
    link.videoTracks = [
      pc.getTransceivers().find((t) => t.receiver.track.kind === 'video')
        .receiver.track,
      pc.addTransceiver('video', { direction: 'recvonly' }).receiver.track,
    ]
  }
  if (up) for (const k of kinds) await link.senders[k].replaceTrack(source(k))
  pc.ontrack = ({ track: remote }) => {
    if (links.get(target) !== link) return
    if (remote === link.videoTracks?.[1]) return
    link.stream.addTrack(remote)
    if (route() === 'sfu') attach(target, link.stream)
  }
  pc.onconnectionstatechange = () => {
    if (links.get(target) !== link) return
    if (route() === 'switching') {
      if (pc.connectionState === 'failed') send({ op: 'abort', epoch: epoch() })
      return
    }
    if (
      !link.restarting &&
      ['disconnected', 'failed'].includes(pc.connectionState)
    ) {
      tiles.get(target)?.frames.stalled()
      if (pc.connectionState === 'failed') {
        clearTimeout(link.timer)
        link.timer = null
      }
      if (!link.timer)
        link.timer = setTimeout(
          () => recover(target, link),
          pc.connectionState === 'failed' ? 0 : 1500,
        )
    } else if (pc.connectionState === 'connected' && !link.restarting) {
      clearTimeout(link.timer)
      link.timer = null
      if (!up) updateVideos()
    }
    if ((up || !links.has('self')) && pc.connectionState === 'connected') {
      connected()
      note(t('متصل', 'Connected'))
    }
  }
  await pc.setLocalDescription(await pc.createOffer())
  if (links.get(target) !== link) return
  send({
    op: 'offer',
    request,
    target,
    sdp: pc.localDescription.sdp,
    video: true,
  })
}
