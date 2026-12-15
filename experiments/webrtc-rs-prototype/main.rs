use avatar_transport as transport;
use axum::{
    Router,
    routing::{get, post},
};
use webrtc::{rtp_transceiver::rtp_codec::RTPCodecType, track::track_local::TrackLocalWriter};
#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let app = Router::new().route("/", get(|| async { "probe" })).route(
        "/offer",
        post(|offer: String| async move {
            let pc = transport::open(Default::default()).await.unwrap();
            let out = transport::tracks();
            for t in &out {
                pc.add_track(t.clone()).await.unwrap();
            }
            pc.on_track(Box::new(move |t, _, _| {
                let sink = out[usize::from(t.kind() == RTPCodecType::Video)].clone();
                println!("{:?}", t.kind());
                tokio::spawn(async move {
                    while let Ok((mut pkt, _)) = t.read_rtp().await {
                        pkt.header.extension = false;
                        pkt.header.extensions.clear();
                        let _ = sink.write_rtp(&pkt).await;
                    }
                });
                Box::pin(async {})
            }));
            let answer = transport::answer(&pc, offer).await.unwrap();
            tokio::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(100)).await;
                let _ = pc.close().await;
            });
            answer
        }),
    );
    axum::serve(tokio::net::TcpListener::bind("127.0.0.1:8098").await?, app).await?;
    Ok(())
}
