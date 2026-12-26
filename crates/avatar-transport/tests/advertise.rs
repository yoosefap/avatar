#![cfg(feature = "legacy")]
use avatar_network::Media;
use avatar_transport::{answer, open, tracks};
#[tokio::test]
async fn advertises_only_mapped_address_and_reserved_ports() -> anyhow::Result<()> {
    let publisher = open(Media::default()).await?;
    for track in tracks() {
        publisher.add_track(track).await?;
    }
    let offer = publisher.create_offer(None).await?;
    let pc = open(Media {
        advertised: Some("203.0.113.8".parse()?),
        interface: None,
        ports: Some((46200, 46263)),
    })
    .await?;
    let reply = answer(&pc, offer.sdp).await?;
    let mut count = 0;
    for line in reply.lines().filter(|l| l.starts_with("a=candidate:")) {
        let fields: Vec<_> = line.split_whitespace().collect();
        assert_eq!(fields[4], "203.0.113.8");
        assert!((46200..=46263).contains(&fields[5].parse::<u16>()?));
        count += 1;
    }
    assert!(count > 0);
    pc.close().await?;
    publisher.close().await?;
    Ok(())
}
