#[cfg(feature = "rtc020")]
pub mod rtc020;
use anyhow::{Context, Result, ensure};
mod route;
pub use route::Route;
use std::sync::Arc;
use webrtc::{
    api::{
        APIBuilder, interceptor_registry::register_default_interceptors, media_engine::MediaEngine,
        setting_engine::SettingEngine,
    },
    peer_connection::{RTCPeerConnection, sdp::session_description::RTCSessionDescription},
    rtp_transceiver::rtp_codec::{RTCRtpCodecCapability, RTCRtpCodecParameters},
    track::track_local::track_local_static_rtp::TrackLocalStaticRTP,
};

pub type Peer = Arc<RTCPeerConnection>;
pub type Output = Arc<TrackLocalStaticRTP>;
pub fn tracks() -> [Output; 2] {
    ["audio/opus", "video/VP8"].map(|mime| {
        Arc::new(TrackLocalStaticRTP::new(
            codec(mime),
            mime.split('/').next().unwrap_or_default().into(),
            "stage".into(),
        ))
    })
}
pub fn preview() -> Output {
    Arc::new(TrackLocalStaticRTP::new(
        codec("video/VP8"),
        "preview".into(),
        "preview".into(),
    ))
}
fn codec(mime: &str) -> RTCRtpCodecCapability {
    let audio = mime.starts_with("audio");
    RTCRtpCodecCapability {
        mime_type: mime.into(),
        clock_rate: if audio { 48000 } else { 90000 },
        channels: if audio { 2 } else { 0 },
        sdp_fmtp_line: if audio {
            "minptime=10;useinbandfec=1".into()
        } else {
            String::new()
        },
        ..Default::default()
    }
}
pub async fn open(policy: avatar_network::Media) -> Result<Peer> {
    open_with_rids(policy, false).await
}
pub async fn open_with_rids(policy: avatar_network::Media, simulcast: bool) -> Result<Peer> {
    open_routed(policy, simulcast, &Route::default()).await
}
pub async fn open_routed(
    policy: avatar_network::Media,
    simulcast: bool,
    route: &Route,
) -> Result<Peer> {
    let mut media = MediaEngine::default();
    for (mime, pt, kind) in [
        (
            "audio/opus",
            111,
            webrtc::rtp_transceiver::rtp_codec::RTPCodecType::Audio,
        ),
        (
            "video/VP8",
            96,
            webrtc::rtp_transceiver::rtp_codec::RTPCodecType::Video,
        ),
    ] {
        media.register_codec(
            RTCRtpCodecParameters {
                capability: codec(mime),
                payload_type: pt,
                ..Default::default()
            },
            kind,
        )?;
    }
    if simulcast {
        for uri in [
            "urn:ietf:params:rtp-hdrext:sdes:mid",
            "urn:ietf:params:rtp-hdrext:sdes:rtp-stream-id",
        ] {
            media.register_header_extension(
                webrtc::rtp_transceiver::rtp_codec::RTCRtpHeaderExtensionCapability {
                    uri: uri.into(),
                },
                webrtc::rtp_transceiver::rtp_codec::RTPCodecType::Video,
                None,
            )?;
        }
    }
    let mut registry = webrtc::interceptor::registry::Registry::new();
    registry.add(Box::new(route.clone()));
    let registry = register_default_interceptors(registry, &mut media)?;
    let mut settings = SettingEngine::default();
    settings.set_lite(true);
    settings.set_include_loopback_candidate(policy.interface.is_none());
    settings.set_ip_filter(Box::new(move |ip| match policy.interface {
        Some(local) => ip == std::net::IpAddr::V4(local),
        None => matches!(ip,std::net::IpAddr::V4(v) if v.is_private()||v.is_loopback()),
    }));
    if let Some(ip) = policy.advertised {
        settings.set_nat_1to1_ips(
            vec![ip.to_string()],
            webrtc::ice_transport::ice_candidate_type::RTCIceCandidateType::Host,
        );
    }
    if let Some((min, max)) = policy.ports {
        use webrtc::ice::udp_network::{EphemeralUDP, UDPNetwork};
        settings.set_udp_network(UDPNetwork::Ephemeral(EphemeralUDP::new(min, max)?));
    }
    let api = APIBuilder::new()
        .with_setting_engine(settings)
        .with_media_engine(media)
        .with_interceptor_registry(registry)
        .build();
    let pc = Arc::new(api.new_peer_connection(Default::default()).await?);
    route.attach(&pc);
    Ok(pc)
}
pub async fn answer(pc: &Peer, sdp: String) -> Result<String> {
    ensure!(sdp.len() < 48000, "oversize");
    // Local ICE-lite style discovery: rely on inbound checks for peer-reflexive candidates.
    let sdp = sdp
        .lines()
        .filter(|l| !l.starts_with("a=candidate:"))
        .map(|l| format!("{l}\r\n"))
        .collect();
    pc.set_remote_description(RTCSessionDescription::offer(sdp)?)
        .await?;
    let reply = pc.create_answer(None).await?;
    let mut done = pc.gathering_complete_promise().await;
    pc.set_local_description(reply).await?;
    done.recv().await;
    let answer = pc.local_description().await.context("missing answer")?.sdp;
    ensure!(
        answer.lines().any(|l| l.starts_with("a=candidate:")),
        "no ICE candidate"
    );
    Ok(answer)
}
