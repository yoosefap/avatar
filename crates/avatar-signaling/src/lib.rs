//! Connection lifecycle and signaling. No RTP processing in the session loop.
pub mod admission;
use admission::{Admission, Pending, Seat};
use avatar_core::{Action, CAPACITY, Join, id};
#[cfg(not(feature = "rtc020"))]
use avatar_sfu::legacy::{Feed, VideoGate};
#[cfg(feature = "rtc020")]
use avatar_sfu::rtc020::{Feed, Session as Peer, VideoGate};
use avatar_sfu::{self as media, Counters};
#[cfg(feature = "rtc020")]
use avatar_transport::rtc020 as transport;
#[cfg(not(feature = "rtc020"))]
use avatar_transport::{self as transport, Peer};
use std::sync::{
    Arc,
    atomic::{AtomicU64, Ordering},
};
use tokio::sync::Mutex;
pub type Room = avatar_room::Room<Feed>;
pub type Rooms = Arc<Mutex<BTreeMap<String, Room>>>;
type Replacement = (WebSocket, Pending);
type Resumes = Arc<Mutex<BTreeMap<(String, String), mpsc::Sender<Replacement>>>>;
#[derive(Clone, Default)]
pub struct App {
    pub disable_p2p: bool,
    pub simulcast: bool,
    pub admission: Admission,
    pub network: Arc<avatar_network::Network>,
    pub create_key: Option<Arc<String>>,
    pub rooms: Rooms,
    pub stats: Arc<Counters>,
    pub resumes: Resumes,
    pub resumed: Arc<AtomicU64>,
}
use anyhow::{Context, Result, ensure};
use axum::extract::ws::{Message, WebSocket};

use serde_json::{Value, json};
use std::collections::BTreeMap;
use tokio::{
    sync::mpsc,
    time::{Duration, Instant, timeout},
};
async fn send(ws: &mut WebSocket, v: Value) -> Result<()> {
    timeout(
        Duration::from_secs(5),
        ws.send(Message::Text(v.to_string().into())),
    )
    .await??;
    Ok(())
}
struct Link {
    #[cfg(not(feature = "rtc020"))]
    route: transport::Route,
    _slot: tokio::sync::OwnedSemaphorePermit,
    pc: Peer,
    gate: Option<VideoGate>,
    video: bool,
    layered: bool,
}
struct Session {
    app: App,
    seat: Seat,
    room: String,
    uid: String,
    peers: BTreeMap<String, Link>,
}
impl Session {
    async fn close(&mut self, source: &str) {
        if let Some(pc) = self.peers.remove(source) {
            let _ = pc.pc.close().await;
        }
    }
    async fn offer(&mut self, target: String, sdp: String, video: bool) -> Result<String> {
        let up = target == "self";
        ensure!(
            !self.peers.contains_key(&target) && self.peers.len() < CAPACITY && target != self.uid,
            "invalid route"
        );
        let layered = media::validate_layers(&sdp, up, video, self.app.simulcast)?;
        ensure!(!up || video, "two slots required");
        let (feed, slot) = {
            let rooms = self.app.rooms.lock().await;
            let room = rooms.get(&self.room).context("room")?;
            ensure!(!room.route.is_direct(), "wrong topology");
            let members = &room.members;
            ensure!(members.contains_key(&self.uid), "removed");
            let publisher = members
                .get(if up { &self.uid } else { &target })
                .context("source")?;
            ensure!(!room.classroom || publisher.allowed, "listener");
            (publisher.feed.clone(), room.reserve_link()?)
        };
        #[cfg(feature = "rtc020")]
        {
            let net = transport::Network::from_policy(self.app.network.media)
                .map_err(|_| anyhow::anyhow!("invalid network configuration"))?;
            let (pc, rx) = transport::open(&net).await?;
            let link = self.peers.entry(target).or_insert_with(|| Link {
                pc: Peer::new(pc, feed),
                _slot: slot,
                gate: None,
                video,
                layered,
            });
            let (answer, gate) = link.pc.start(rx, sdp, up, self.app.stats.clone()).await?;
            link.gate = gate;
            Ok(answer)
        }
        #[cfg(not(feature = "rtc020"))]
        {
            let route = transport::Route::new(self.app.stats.skipped.clone());
            let pc = transport::open_routed(self.app.network.media, up && layered, &route).await?;
            let link = self.peers.entry(target).or_insert_with(|| Link {
                route,
                _slot: slot,
                pc: pc.clone(),
                gate: None,
                video,
                layered,
            });
            if up {
                feed.publish(&pc, self.app.stats.clone())?;
            } else {
                link.gate = feed.subscribe(&pc, video, layered).await?;
            }
            transport::answer(&pc, sdp).await
        }
    }
    async fn action(&mut self, ws: &mut WebSocket, text: &str) -> Result<bool> {
        let Ok(action) = serde_json::from_str::<Action>(text) else {
            send(ws, json!({"op":"error","code":"invalid"})).await?;
            return Ok(true);
        };
        match action {
            Action::Leave => return Ok(false),
            Action::Pong => {}
            Action::Probe => send(ws, json!({"op":"alive"})).await?,
            Action::Keyframe { target } => {
                if let Some(gate) = self.peers.get_mut(&target).and_then(|l| l.gate.as_mut()) {
                    // A best-effort PLI must not tear down the audio session.
                    let _ = timeout(Duration::from_secs(2), gate.refresh()).await;
                }
            }
            Action::Video { target, on, low } => {
                if let Some(gate) = self.peers.get_mut(&target).and_then(|l| l.gate.as_mut()) {
                    let low = timeout(Duration::from_secs(3), gate.set(on, low)).await??;
                    send(ws, json!({"op":"video","target":target,"on":on,"low":low})).await?;
                }
            }
            Action::Restart {
                target,
                sdp,
                request,
            } => {
                // Revocation and a restart can cross on the signaling socket.
                let Some(link) = self.peers.get(&target) else {
                    send(
                        ws,
                        json!({"op":"error","code":"negotiation","request":request}),
                    )
                    .await?;
                    return Ok(true);
                };
                ensure!(
                    media::validate_layers(&sdp, target == "self", link.video, self.app.simulcast)?
                        == link.layered,
                    "restart changed layers"
                );
                #[cfg(feature = "rtc020")]
                let answer = link.pc.restart(sdp).await?;
                #[cfg(not(feature = "rtc020"))]
                let answer =
                    timeout(Duration::from_secs(10), link.route.restart(&link.pc, sdp)).await??;
                send(
                    ws,
                    json!({"op":"answer","target":target,"request":request,"sdp":answer}),
                )
                .await?;
            }
            Action::Drop { target } if target != "self" => self.close(&target).await,
            Action::Offer {
                target,
                video,
                sdp,
                request,
            } => {
                let existing = self.peers.contains_key(&target);
                match timeout(
                    Duration::from_secs(12),
                    self.offer(target.clone(), sdp, video),
                )
                .await
                {
                    Ok(Ok(sdp)) => {
                        send(
                            ws,
                            json!({"op":"answer","target":target,"request":request,"sdp":sdp}),
                        )
                        .await?
                    }
                    _ => {
                        if !existing {
                            self.close(&target).await;
                        }
                        send(
                            ws,
                            json!({"op":"error","code":"negotiation","request":request}),
                        )
                        .await?;
                        if target == "self"
                            && self.app.rooms.lock().await.get(&self.room).is_none_or(|r| {
                                r.route.is_sfu()
                                    && (!r.classroom
                                        || r.members.get(&self.uid).is_some_and(|m| m.allowed))
                            })
                        {
                            return Ok(false);
                        }
                    }
                }
            }
            other => {
                let result = self
                    .app
                    .rooms
                    .lock()
                    .await
                    .get_mut(&self.room)
                    .context("expired")?
                    .apply(&self.uid, other);
                if let Err(code) = result {
                    send(ws, json!({"op":"error","code":code})).await?;
                }
            }
        }
        Ok(true)
    }
    async fn prune(&mut self, msg: &Value) {
        if msg["op"] != "state" {
            return;
        }
        if msg["route"] == "p2p" {
            for link in std::mem::take(&mut self.peers).into_values() {
                let _ = link.pc.close().await;
            }
            return;
        }
        let stale: Vec<_> = self
            .peers
            .keys()
            .filter(|k| {
                let id = if *k == "self" {
                    self.uid.as_str()
                } else {
                    k.as_str()
                };
                let member = &msg["members"][id];
                member.is_null() || (msg["classroom"] == true && member["allowed"] != true)
            })
            .cloned()
            .collect();
        for k in stale {
            self.close(&k).await;
        }
    }
    async fn run(
        &mut self,
        mut ws: WebSocket,
        mut rx: mpsc::Receiver<Value>,
        token: Option<&str>,
        mut replacements: mpsc::Receiver<Replacement>,
    ) -> Result<()> {
        send(
            &mut ws,
            json!({"op":"joined","simulcast":self.app.simulcast,"id":self.uid,"v":1,"resume":token,"ice":self.app.network.browser(&self.uid)?}),
        )
        .await?;
        let mut tick = tokio::time::interval(Duration::from_secs(10));
        let mut last = Instant::now();
        let mut issued = Instant::now();
        let mut count = 0;
        let mut start = last;
        loop {
            let replacement = tokio::select! {
                socket=replacements.recv(), if token.is_some()=>match socket {
                    Some((next,pending))=>{if self.seat.move_to(pending).is_err(){continue} Some(next)}
                    None=>break,
                },
                msg = rx.recv() => {
                    let Some(msg) = msg.filter(|_| !rx.is_closed()) else {
                        send(&mut ws,json!({"op":"removed"})).await?;
                        break
                    };
                    self.prune(&msg).await;
                    if send(&mut ws,msg).await.is_ok() {continue}
                    None
                }
                _ = tick.tick() => {
                    ensure!(last.elapsed()<Duration::from_secs(45),"timeout");
                    if self.app.network.has_turn() && issued.elapsed()>=Duration::from_secs(1800) {
                        send(&mut ws,json!({"op":"ice","ice":self.app.network.browser(&self.uid)?})).await?;
                        issued=Instant::now();
                    }
                    if send(&mut ws,json!({"op":"ping"})).await.is_ok(){continue}
                    None
                }
                incoming = ws.recv() => {
                    if let Some(Ok(Message::Text(text)))=incoming {
                        last=Instant::now();
                        if start.elapsed()>=Duration::from_secs(1){count=0;start=last;}
                        count+=1;
                        ensure!(count<=40,"rate");
                        if !self.action(&mut ws,&text).await? {break}
                        continue
                    }
                    None
                }
            };
            if token.is_none() {
                break;
            }
            // Hold the original session, including its SFU links and admission slot.
            // A new socket may arrive before the old TCP connection detects loss.
            drop(ws);
            ws = match replacement {
                Some(next) => next,
                None => timeout(Duration::from_secs(25), async {
                    while let Some((next, pending)) = replacements.recv().await {
                        if self.seat.move_to(pending).is_ok() {
                            return Some(next);
                        }
                    }
                    None
                })
                .await?
                .context("closed")?,
            };
            {
                let rooms = self.app.rooms.lock().await;
                let room = rooms.get(&self.room).context("expired")?;
                ensure!(room.members.contains_key(&self.uid), "removed");
                while rx.try_recv().is_ok() {}
                room.snapshot();
            }
            last = Instant::now();
            send(
                &mut ws,
                json!({"op":"resumed","id":self.uid,"ice":self.app.network.browser(&self.uid)?}),
            )
            .await?;
            self.app.resumed.fetch_add(1, Ordering::Relaxed);
        }
        Ok(())
    }
}
pub async fn handle(mut ws: WebSocket, app: App, pending: Pending) {
    let Ok(Some(Ok(Message::Text(text)))) = timeout(Duration::from_secs(8), ws.recv()).await else {
        return;
    };
    if let Ok(request) = serde_json::from_str::<avatar_core::Resume>(&text) {
        let key = (request.room, request.resume);
        if request.v == 1
            && let Some(tx) = app.resumes.lock().await.get(&key).cloned()
        {
            let _ = tx.try_send((ws, pending));
        } else {
            let _ = send(&mut ws, json!({"op":"error","code":"resume_expired"})).await;
        }
        return;
    }
    let Ok(join) = serde_json::from_str::<Join>(&text) else {
        return;
    };
    if join.v != 1 {
        return;
    }
    let Ok(seat) = pending.admit() else {
        let _ = send(&mut ws, json!({"op":"error","code":"capacity"})).await;
        return;
    };
    let uid = id();
    let (tx, rx) = mpsc::channel(64);
    let result = app
        .rooms
        .lock()
        .await
        .get_mut(&join.room)
        .filter(|r| !r.expired())
        .ok_or("expired")
        .and_then(|r| r.join(&uid, &join.name, &join.owner, tx));
    if let Err(code) = result {
        drop(seat);
        let _ = send(&mut ws, json!({"op":"error","code":code})).await;
        return;
    }
    // A generation is the joining participant's unique ID. Late deadlines cannot cancel a later migration.
    if app
        .rooms
        .lock()
        .await
        .get(&join.room)
        .is_some_and(|r| r.route.pending() == Some(uid.as_str()))
    {
        let (rooms, room, epoch) = (app.rooms.clone(), join.room.clone(), uid.clone());
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_secs(18)).await;
            if let Some(r) = rooms.lock().await.get_mut(&room) {
                r.abort(&epoch);
            }
        });
    }
    let mut session = Session {
        app,
        seat,
        room: join.room,
        uid,
        peers: BTreeMap::new(),
    };
    let (tx, replacements) = mpsc::channel(1);
    let token = join.resumable.then(id);
    if let Some(key) = &token {
        session
            .app
            .resumes
            .lock()
            .await
            .insert((session.room.clone(), key.clone()), tx);
    }
    let _ = session.run(ws, rx, token.as_deref(), replacements).await;
    if let Some(key) = token {
        session
            .app
            .resumes
            .lock()
            .await
            .remove(&(session.room.clone(), key));
    }
    if let Some(r) = session.app.rooms.lock().await.get_mut(&session.room) {
        r.remove(&session.uid);
    }
    for pc in session.peers.into_values() {
        let _ = pc.pc.close().await;
    }
}
