use avatar_core::id;
use avatar_signaling::{self as signal, App, Room};
use axum::{
    Json, Router,
    extract::{ConnectInfo, Request, State, WebSocketUpgrade},
    http::{StatusCode, header},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
};
use serde::Deserialize;
use serde_json::json;
use std::sync::atomic::Ordering::Relaxed;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Create {
    #[serde(default)]
    classroom: bool,
    #[serde(default)]
    mode: avatar_core::Mode,
    #[serde(default, rename = "protectedAudio")]
    protected_audio: bool,
}
fn authorized(app: &App, h: &axum::http::HeaderMap) -> bool {
    app.create_key.as_ref().is_none_or(|key| {
        h.get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            == Some(key.as_str())
    })
}
async fn create(
    State(app): State<App>,
    headers: axum::http::HeaderMap,
    Json(data): Json<Create>,
) -> Response {
    if !authorized(&app, &headers) {
        return (StatusCode::UNAUTHORIZED, Json(json!({"code":"key"}))).into_response();
    }
    let mut rooms = app.rooms.lock().await;
    rooms.retain(|_, r| !r.expired());
    if rooms.len() >= app.admission.limits.rooms {
        return (
            StatusCode::TOO_MANY_REQUESTS,
            Json(json!({"code":"capacity"})),
        )
            .into_response();
    }
    let room = id();
    if data.mode == avatar_core::Mode::P2p && (data.classroom || app.disable_p2p) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"code":"direct_disabled"})),
        )
            .into_response();
    }
    let mut r = Room::with_mode(
        data.classroom,
        if app.disable_p2p {
            avatar_core::Mode::Sfu
        } else {
            data.mode
        },
    );
    r.protected_audio = data.protected_audio && r.mode != avatar_core::Mode::Sfu;
    let reply =
        json!({"room":room,"owner":r.owner,"mode":r.mode,"protectedAudio":r.protected_audio});
    rooms.insert(room, r);
    Json(reply).into_response()
}
async fn metrics(State(app): State<App>, headers: axum::http::HeaderMap) -> Response {
    if !authorized(&app, &headers) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let rooms = app.rooms.lock().await;
    let count: usize = rooms.values().map(|r| r.members.len()).sum();
    let links: usize = rooms.values().map(Room::active_links).sum();
    format!(
        "rtc_pending_ws {}\nrtc_rooms {}\nrtc_members {count}\nrtc_sfu_links {links}\nrtc_session_resumes_total {}\nrtc_ingress_packets_total {}\nrtc_ingress_payload_bytes_total {}\nrtc_write_errors_total {}\nrtc_rtp_waiting_for_pair_total {}\nrtc_subscriber_lag_drops_total {}\nrtc_audio_backlog_drops_total {}\nrtc_video_backlog_drops_total {}\nrtc_subscriber_send_timeouts_total {}\n",
        app.admission.pending(), rooms.len(),
        app.resumed.load(Relaxed),
        app.stats.packets.load(Relaxed),
        app.stats.bytes.load(Relaxed),
        app.stats.errors.load(Relaxed),app.stats.skipped.load(Relaxed),app.stats.lagged.load(Relaxed),
        app.stats.audio_backlog.load(Relaxed),app.stats.video_backlog.load(Relaxed),app.stats.send_timeouts.load(Relaxed)
    ).into_response()
}
async fn guard(State(origins): State<Vec<String>>, req: Request, next: Next) -> Response {
    let h = req.headers();
    let host = h
        .get(header::HOST)
        .and_then(|x| x.to_str().ok())
        .unwrap_or_default();
    let origin = h.get(header::ORIGIN).and_then(|x| x.to_str().ok());
    let required = req.uri().path().starts_with("/ws") || req.method() == "POST";
    if !origins.iter().any(|o| {
        o.split_once("://").is_some_and(|(_, a)| a == host)
            && (origin == Some(o.as_str()) || (!required && origin.is_none()))
    }) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let mut res = next.run(req).await;
    for (key, value) in [
        ("cache-control", "no-store"),
        ("referrer-policy", "no-referrer"),
        ("x-content-type-options", "nosniff"),
        (
            "content-security-policy",
            "default-src 'self'; connect-src 'self' ws://localhost:* ws://127.0.0.1:* wss:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
        ),
    ] {
        res.headers_mut()
            .insert(key, header::HeaderValue::from_static(value));
    }
    res
}
fn main() -> anyhow::Result<()> {
    let workers = match std::env::var("RTC_WORKERS") {
        Ok(value) => value.parse::<usize>()?,
        Err(std::env::VarError::NotPresent) => {
            std::thread::available_parallelism().map_or(2, |n| n.get().min(4))
        }
        Err(err) => return Err(err.into()),
    };
    anyhow::ensure!((1..=64).contains(&workers), "invalid RTC_WORKERS");
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(workers)
        .enable_all()
        .build()?
        .block_on(run())
}

async fn run() -> anyhow::Result<()> {
    let port = std::env::var("RTC_PORT")
        .unwrap_or_else(|_| "8080".into())
        .parse::<u16>()?;
    anyhow::ensure!(port > 0, "invalid port");
    let bind = std::env::var("RTC_BIND")
        .unwrap_or_else(|_| "127.0.0.1".into())
        .parse::<std::net::Ipv4Addr>()?;
    let tls = std::env::var("RTC_ORIGIN").ok();
    let network = avatar_network::Network::load(|name| std::env::var(name).ok(), tls.is_some())?;
    anyhow::ensure!(
        bind.is_private() || bind.is_loopback() || network.media.advertised.is_some(),
        "internet binding requires RTC_PUBLIC_IP and RTC_MEDIA_IP"
    );
    if !bind.is_loopback() && network.has_turn() {
        anyhow::ensure!(tls.is_some(), "TURN credentials require HTTPS");
    }
    let key = std::env::var("RTC_CREATE_KEY").ok();
    anyhow::ensure!(bind.is_loopback() || tls.is_some(), "LAN requires HTTPS");
    let origins = if let Some(o) = &tls {
        let uri = o.parse::<axum::http::Uri>()?;
        anyhow::ensure!(
            uri.scheme_str() == Some("https")
                && uri
                    .authority()
                    .is_some_and(|a| format!("https://{a}") == *o)
                && uri.port_u16().unwrap_or(443) == port,
            "invalid RTC_ORIGIN"
        );
        anyhow::ensure!(
            key.as_ref()
                .is_some_and(|s| s.len() >= 32 && s.bytes().all(|b| b.is_ascii_graphic())),
            "set a random RTC_CREATE_KEY of at least 32 ASCII characters"
        );
        vec![o.clone()]
    } else {
        vec![
            format!("http://127.0.0.1:{port}"),
            format!("http://localhost:{port}"),
        ]
    };
    let disable_p2p = match std::env::var("RTC_ALLOW_P2P").as_deref() {
        Ok("false") => true,
        Ok("true") | Err(std::env::VarError::NotPresent) => false,
        _ => anyhow::bail!("RTC_ALLOW_P2P expects true or false"),
    };
    let limits = signal::admission::Limits::load(|k| {
        std::env::var_os(k).map(|v| v.to_string_lossy().into_owned())
    })?;
    let simulcast = match std::env::var("RTC_SIMULCAST").as_deref() {
        Ok("true") => true,
        Ok("false") | Err(std::env::VarError::NotPresent) => false,
        _ => anyhow::bail!("RTC_SIMULCAST expects true or false"),
    };
    let app = App {
        simulcast,
        admission: signal::admission::Admission::new(limits),
        disable_p2p,
        network: std::sync::Arc::new(network),
        create_key: key.map(std::sync::Arc::new),
        ..Default::default()
    };
    let rooms = app.rooms.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(60)).await;
            rooms.lock().await.retain(|_, r| !r.expired());
        }
    });
    let router = Router::new()
        .route(
            "/",
            get(|| async { Html(include_str!("../../web/dist/index.html")) }),
        )
        .route(
            "/app.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../../web/dist/app.js"),
                )
            }),
        )
        .route(
            "/app.css",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/css")],
                    include_str!("../../web/dist/app.css"),
                )
            }),
        )
        .route(
            "/arabic.woff2",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "font/woff2")],
                    include_bytes!("../../web/dist/arabic.woff2").as_slice(),
                )
            }),
        )
        .route(
            "/latin.woff2",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "font/woff2")],
                    include_bytes!("../../web/dist/latin.woff2").as_slice(),
                )
            }),
        )
        .route(
            "/manifest.webmanifest",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "application/manifest+json")],
                    include_str!("../../web/dist/manifest.webmanifest"),
                )
            }),
        )
        .route(
            "/avatar.svg",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "image/svg+xml")],
                    include_str!("../../web/dist/avatar.svg"),
                )
            }),
        )
        .route(
            "/avatar-192.png",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "image/png")],
                    include_bytes!("../../web/dist/avatar-192.png").as_slice(),
                )
            }),
        )
        .route(
            "/avatar-512.png",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "image/png")],
                    include_bytes!("../../web/dist/avatar-512.png").as_slice(),
                )
            }),
        )
        .route("/favicon.ico", get(|| async { StatusCode::NO_CONTENT }))
        .route("/health", get(|| async { "ok" }))
        .route("/ready", get(|| async { "ok" }))
        .route("/version", get(|| async { env!("CARGO_PKG_VERSION") }))
        .route("/metrics", get(metrics))
        .route("/api/v1/rooms", post(create))
        .route(
            "/ws/v1/signaling",
            get(
                |ws: WebSocketUpgrade,
                 State(app): State<App>,
                 ConnectInfo(addr): ConnectInfo<std::net::SocketAddr>| async move {
                    let pending = match app.admission.begin(addr.ip()) {
                        Ok(slot) => slot,
                        Err(signal::admission::Refusal::Source) => {
                            return StatusCode::TOO_MANY_REQUESTS.into_response();
                        }
                        Err(signal::admission::Refusal::Capacity) => {
                            return StatusCode::SERVICE_UNAVAILABLE.into_response();
                        }
                    };
                    ws.max_message_size(65536).max_frame_size(65536).on_upgrade(
                        move |socket| async move { signal::handle(socket, app, pending).await },
                    )
                },
            ),
        )
        .layer(axum::extract::DefaultBodyLimit::max(4096))
        .layer(middleware::from_fn_with_state(origins, guard))
        .with_state(app);
    if let Some(o) = tls {
        let config = axum_server::tls_rustls::RustlsConfig::from_pem_file(
            std::env::var("RTC_CERT")?,
            std::env::var("RTC_KEY")?,
        )
        .await?;
        let listener = std::net::TcpListener::bind((bind, port))?;
        listener.set_nonblocking(true)?;
        println!("Avatar · {o}");
        axum_server::from_tcp_rustls(listener, config)?
            .serve(router.into_make_service_with_connect_info::<std::net::SocketAddr>())
            .await?;
    } else {
        let listener = tokio::net::TcpListener::bind((bind, port)).await?;
        println!("Avatar · http://localhost:{port}");
        axum::serve(
            listener,
            router.into_make_service_with_connect_info::<std::net::SocketAddr>(),
        )
        .await?;
    }
    Ok(())
}
