//! Private loopback probes. Stdout is a pipe to the harness.
mod pair;
use avatar_transport::rtc020::{
    ConfigError, Incoming, Network, Peer, RTCSessionDescription, Source, open,
};
use std::time::Duration;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader, Stdin},
    time::timeout,
};

fn network() -> Result<Network, ConfigError> {
    use std::env;

    let read = |key| match env::var(key) {
        Ok(v) => Ok(Some(v)),
        Err(env::VarError::NotPresent) => Ok(None),
        Err(_) => Err(ConfigError::Address),
    };
    Network::parse(
        read("PROBE_BIND")?.as_deref().unwrap_or("127.0.0.1"),
        read("PROBE_PORTS")?.as_deref(),
        read("PROBE_PUBLIC")?.as_deref(),
    )
}

async fn negotiate(pc: &Peer, input: &mut BufReader<Stdin>) -> Option<String> {
    let mut buf = Vec::new();
    input.take(48000).read_until(b'\n', &mut buf).await.ok()?;
    if buf.len() >= 48000 {
        return None;
    }
    let offer: RTCSessionDescription = serde_json::from_slice(&buf).ok()?;

    let local = pc.answer(offer).await.ok()?;
    let mut response = serde_json::to_vec(&local).ok()?;
    response.push(b'\n');
    let mut pipe = tokio::io::stdout();
    pipe.write_all(&response).await.ok()?;
    pipe.flush().await.ok()?;
    Some(local.sdp)
}

async fn packets(track: &Source) -> Option<()> {
    let start = tokio::time::Instant::now();
    let mut first = None;
    for count in 1.. {
        let pkt = track.read().await.ok()?;
        let timestamp = *first.get_or_insert(pkt.timestamp());
        if count >= 30
            && timestamp != pkt.timestamp()
            && start.elapsed() >= Duration::from_millis(150)
        {
            return Some(());
        }
    }
    None
}

async fn exchange(pc: &Peer, rx: Incoming) -> Option<()> {
    let mut input = BufReader::new(tokio::io::stdin());
    negotiate(pc, &mut input).await?;
    let [first, second] = rx.tracks().await.ok()?;
    let (a, b) = tokio::join!(packets(&first), packets(&second));
    a.and(b)?;
    let mut pipe = tokio::io::stdout();
    pipe.write_all(b"received\n").await.ok()?;
    pipe.flush().await.ok()?;
    negotiate(pc, &mut input).await?;
    // Drain media while the browser proves that the new pair is carrying traffic.
    loop {
        tokio::select! {
            result = input.read_u8() => match result.ok()? {
                b'1' => break,
                _ => return None,
            },
            event = first.read() => { event.ok()?; }
            event = second.read() => { event.ok()?; }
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
    let net = match network() {
        Ok(net) => net,
        Err(e) => {
            eprintln!("Network configuration: {e:?}");
            return ExitCode::FAILURE;
        }
    };
    if std::env::args().nth(1).as_deref() == Some("--pair") {
        return pair::run(&net).await;
    }
    let Ok((pc, rx)) = open(&net).await else {
        return ExitCode::FAILURE;
    };
    let result = timeout(Duration::from_secs(24), exchange(&pc, rx)).await;
    let closed = timeout(Duration::from_secs(3), pc.close()).await;
    match (result, closed) {
        (Ok(Some(())), Ok(Ok(()))) => ExitCode::SUCCESS,
        (Ok(None), Ok(Ok(()))) => ExitCode::from(2),
        _ => ExitCode::FAILURE,
    }
}
