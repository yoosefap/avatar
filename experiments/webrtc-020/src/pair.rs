use super::*;
use avatar_core::Action;
use avatar_room::Room;
use avatar_sfu::rtc020::Feed;
use avatar_transport::rtc020::{Outputs, matches_payloads};
use std::{process::ExitCode, sync::atomic::Ordering::Relaxed};

async fn prepare(pc: &Peer, input: &mut BufReader<Stdin>, base: u32) -> Option<Outputs> {
    let mut outputs = pc.outputs(base).await.ok()?;
    outputs.bind(&negotiate(pc, input).await?).ok()?;
    Some(outputs)
}

async fn await_blocked(feed: &Feed, before: u64) -> Option<()> {
    timeout(Duration::from_secs(2), async {
        while feed.counters.skipped.load(Relaxed) <= before {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .ok()
}

async fn bridge(
    dst: &Peer,
    rx: Incoming,
    input: &mut BufReader<Stdin>,
    other: &Peer,
    other_rx: Incoming,
) -> Option<()> {
    let mut room = Room::<Feed>::new(true);
    let (tx, _events) = tokio::sync::mpsc::channel(24);
    room.join("host", "Teacher", &room.owner.clone(), tx.clone())
        .ok()?;
    room.join("student", "Student", "", tx).ok()?;
    let _links = [room.reserve_link().ok()?, room.reserve_link().ok()?];
    let first = room.members.get("host")?.feed.clone();
    let second = room.members.get("student")?.feed.clone();
    let permit = |on| Action::Permit {
        target: "student".into(),
        on,
    };
    if room.apply("student", permit(true)).is_ok() {
        return None;
    }
    let out1 = prepare(dst, input, 101).await?;
    let out2 = prepare(other, input, 201).await?;
    let pt1 = out1.payloads();
    let pt2 = out2.payloads();
    let (one, two) = tokio::join!(rx.tracks(), other_rx.tracks());

    let control = async {
        await_blocked(&second, 0).await?;
        if second.counters.packets.load(Relaxed) != 0 {
            return None;
        }
        room.apply("host", permit(true)).ok()?;
        if input.read_u8().await.ok()? != b'R' {
            return None;
        }
        let skipped = second.counters.skipped.load(Relaxed);
        room.apply("host", permit(false)).ok()?;
        await_blocked(&second, skipped).await?;
        let paused = second.counters.packets.load(Relaxed);
        if !matches_payloads(&negotiate(dst, input).await?, pt1) {
            return None;
        }
        if input.read_u8().await.ok()? != b'C' {
            return None;
        }
        if second.counters.packets.load(Relaxed) != paused {
            return None;
        }
        room.apply("host", permit(true)).ok()?;
        for delay in [80, 400] {
            tokio::time::sleep(Duration::from_millis(delay)).await;
            first.keyframe();
            second.keyframe();
        }
        let done = input.read_u8().await.ok()?;
        if second.counters.packets.load(Relaxed) <= paused {
            return None;
        }
        let skipped = second.counters.skipped.load(Relaxed);
        room.remove("student");
        await_blocked(&second, skipped).await?;
        if done == b'N' && second.filled.load(Relaxed) == 0 {
            return None;
        }
        (matches!(done, b'N' | b'1')
            && [&first, &second].iter().all(|feed| {
                feed.counters.packets.load(Relaxed) > 0 && feed.counters.errors.load(Relaxed) == 0
            }))
        .then_some(())
    };
    tokio::select! {
        _=first.forward(one.ok()?,out2,pt1)=>None,
        _=second.forward(two.ok()?,out1,pt2)=>None,
        result=control=>result,
    }
}

async fn released(ports: [std::net::SocketAddrV4; 2]) -> bool {
    if ports[0] == ports[1] {
        return false;
    }
    for _ in 0..50 {
        let sockets = ports.map(std::net::UdpSocket::bind);
        if sockets.iter().all(Result::is_ok) {
            return true;
        }
        drop(sockets);
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    false
}
pub(super) async fn run(net: &Network) -> ExitCode {
    let Ok((a, rx)) = open(net).await else {
        return ExitCode::FAILURE;
    };
    let Ok((b, other)) = open(net).await else {
        let _ = timeout(Duration::from_secs(3), a.close()).await;
        return ExitCode::FAILURE;
    };
    let result = timeout(
        Duration::from_secs(30),
        bridge(&a, rx, &mut BufReader::new(tokio::io::stdin()), &b, other),
    )
    .await;
    let ports = timeout(Duration::from_secs(1), async {
        Some([a.socket().await?, b.socket().await?])
    })
    .await;
    let closed = timeout(Duration::from_secs(3), async {
        tokio::join!(a.close(), b.close())
    })
    .await;
    drop((a, b));
    if matches!(result, Ok(Some(())))
        && matches!(closed, Ok((Ok(()), Ok(()))))
        && let Ok(Some(ports)) = ports
        && released(ports).await
    {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}
