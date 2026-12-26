//! Private loopback probes. Stdout is a pipe to the harness.
mod network;
mod pair;
use network::Network;
use std::{sync::Arc, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader, Stdin},
    sync::mpsc,
    time::timeout,
};
use webrtc::peer_connection::{Registry, configure_nack, configure_rtcp_reports};
use webrtc::{
    media_stream::track_remote::{TrackRemote, TrackRemoteEvent},
    peer_connection::{
        MediaEngine, PeerConnection, PeerConnectionBuilder, PeerConnectionEventHandler,
        RTCSessionDescription, SettingEngine,
    },
    runtime::TokioRuntime,
};

struct Handler(mpsc::Sender<Arc<dyn TrackRemote>>);
#[async_trait::async_trait]
impl PeerConnectionEventHandler for Handler {
    async fn on_connection_state_change(
        &self,
        state: webrtc::peer_connection::RTCPeerConnectionState,
    ) {
        eprintln!("Peer {state:?}");
    }
    async fn on_ice_connection_state_change(
        &self,
        state: webrtc::peer_connection::RTCIceConnectionState,
    ) {
        eprintln!("ICE {state:?}");
    }
    async fn on_track(&self, track: Arc<dyn TrackRemote>) {
        eprintln!("Remote track");
        let _ = self.0.try_send(track);
    }
}

async fn negotiate(
    net: &Network,
    pc: &impl PeerConnection,
    input: &mut BufReader<Stdin>,
) -> Option<String> {
    let mut buf = Vec::new();
    input.take(48000).read_until(b'\n', &mut buf).await.ok()?;
    if buf.len() >= 48000 {
        return None;
    }
    let offer: RTCSessionDescription = serde_json::from_slice(&buf).ok()?;
    let mut media = offer.sdp.lines().filter(|l| l.starts_with("m="));
    if !media.next()?.starts_with("m=audio ")
        || !media.next()?.starts_with("m=video ")
        || media.next().is_some()
        || offer.sdp.contains("a=candidate:")
    {
        return None;
    }
    pc.set_remote_description(offer).await.ok()?;
    let answer = pc.create_answer(None).await.ok()?;
    pc.set_local_description(answer).await.ok()?;
    let mut local = loop {
        let desc = pc.local_description().await?;
        if desc.sdp.contains("a=candidate:") {
            break desc;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    };
    local.sdp = net.advertise(&local.sdp).ok()?;
    let mut response = serde_json::to_vec(&local).ok()?;
    response.push(b'\n');
    let mut pipe = tokio::io::stdout();
    pipe.write_all(&response).await.ok()?;
    pipe.flush().await.ok()?;
    Some(local.sdp)
}

async fn packets(track: &Arc<dyn TrackRemote>) -> Option<()> {
    let mut count = 0;
    let start = tokio::time::Instant::now();
    let mut first = None;
    while let Some(event) = track.poll().await {
        if let TrackRemoteEvent::OnRtpPacket(pkt) = event
            && !pkt.payload.is_empty()
        {
            count += 1;
            let timestamp = *first.get_or_insert(pkt.header.timestamp);
            if count >= 30
                && timestamp != pkt.header.timestamp
                && start.elapsed() >= Duration::from_millis(150)
            {
                return Some(());
            }
        }
    }
    None
}

async fn exchange(
    net: &Network,
    pc: &impl PeerConnection,
    mut rx: mpsc::Receiver<Arc<dyn TrackRemote>>,
) -> Option<()> {
    let mut input = BufReader::new(tokio::io::stdin());
    negotiate(net, pc, &mut input).await?;
    let first = rx.recv().await?;
    let second = rx.recv().await?;
    if first.kind().await == second.kind().await {
        return None;
    }
    let (a, b) = tokio::join!(packets(&first), packets(&second));
    a.and(b)?;
    let mut pipe = tokio::io::stdout();
    pipe.write_all(b"received\n").await.ok()?;
    pipe.flush().await.ok()?;
    negotiate(net, pc, &mut input).await?;
    // Drain media while the browser proves that the new pair is carrying traffic.
    loop {
        tokio::select! {
            result = input.read_u8() => match result.ok()? {
                b'1' => break,
                _ => return None,
            },
            event = first.poll() => { event?; }
            event = second.poll() => { event?; }
        }
    }
    let (a, b) = tokio::join!(packets(&first), packets(&second));
    a.and(b)
}

#[tokio::main(worker_threads = 2)]
async fn main() -> std::process::ExitCode {
    use std::io::IsTerminal;
    use std::process::ExitCode;
    if std::io::stdout().is_terminal() {
        return ExitCode::FAILURE;
    }
    let net = match Network::from_env() {
        Ok(net) => net,
        Err(e) => {
            eprintln!("Network configuration: {e:?}");
            return ExitCode::FAILURE;
        }
    };
    if std::env::args().nth(1).as_deref() == Some("--pair") {
        return pair::run(&net).await;
    }
    let Some((pc, rx)) = open(&net).await else {
        return ExitCode::FAILURE;
    };
    let result = timeout(Duration::from_secs(24), exchange(&net, &pc, rx)).await;
    let closed = timeout(Duration::from_secs(3), pc.close()).await;
    match (result, closed) {
        (Ok(Some(())), Ok(Ok(()))) => ExitCode::SUCCESS,
        (Ok(None), Ok(Ok(()))) => ExitCode::from(2),
        _ => ExitCode::FAILURE,
    }
}

async fn open(
    net: &Network,
) -> Option<(impl PeerConnection, mpsc::Receiver<Arc<dyn TrackRemote>>)> {
    timeout(Duration::from_secs(5), async {
        for port in net.ports.clone() {
            let (tx, rx) = mpsc::channel(2);
            let mut settings = SettingEngine::default();
            settings.set_lite(true);
            settings.set_include_loopback_candidate(true);
            let mut media = MediaEngine::default();
            media.register_default_codecs().ok()?;
            let registry = configure_rtcp_reports(configure_nack(Registry::new(), &mut media));
            let builder = PeerConnectionBuilder::new()
                .with_media_engine(media)
                .with_interceptor_registry(registry)
                .with_setting_engine(settings)
                .with_runtime(Arc::new(TokioRuntime))
                .with_handler(Arc::new(Handler(tx)))
                .with_udp_addrs(vec![std::net::SocketAddrV4::new(net.bind, port)]);
            match builder.build().await {
                Ok(pc) => return Some((pc, rx)),
                Err(webrtc::error::Error::Io(e)) if e.0.kind() == std::io::ErrorKind::AddrInUse => {
                    continue;
                }
                Err(_) => return None,
            }
        }
        eprintln!("UDP range exhausted");
        None
    })
    .await
    .ok()?
}
