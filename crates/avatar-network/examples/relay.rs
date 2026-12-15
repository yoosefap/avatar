//! Loopback TURN/UDP fixture. Never shipped in the application.
use base64::{Engine as _, engine::general_purpose::STANDARD};
use ring::hmac;
use std::{
    net::{Ipv4Addr, SocketAddr},
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::net::UdpSocket;
use turn::{
    auth::{AuthHandler, generate_auth_key},
    relay::relay_static::RelayAddressGeneratorStatic,
    server::{
        Server,
        config::{ConnConfig, ServerConfig},
    },
};
struct TestKey(hmac::Key);
impl AuthHandler for TestKey {
    fn auth_handle(
        &self,
        user: &str,
        realm: &str,
        src: SocketAddr,
    ) -> Result<Vec<u8>, turn::Error> {
        let expires = user
            .split_once(':')
            .and_then(|(u, _)| u.parse::<u64>().ok())
            .unwrap_or_default();
        if !src.ip().is_loopback()
            || expires < SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs()
        {
            return Err(turn::Error::Other("unauthorized".into()));
        }
        let pwd = STANDARD.encode(hmac::sign(&self.0, user.as_bytes()));
        Ok(generate_auth_key(user, realm, &pwd))
    }
}
#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let ip = std::env::var("RTC_MEDIA_IP")?.parse::<Ipv4Addr>()?;
    let key = std::env::var("RTC_TURN_SECRET")?;
    anyhow::ensure!(ip.is_private() && key.len() >= 32);
    let server = Server::new(ServerConfig {
        conn_configs: vec![ConnConfig {
            conn: Arc::new(UdpSocket::bind("127.0.0.1:13478").await?),
            relay_addr_generator: Box::new(RelayAddressGeneratorStatic {
                relay_address: ip.into(),
                address: ip.to_string(),
                net: Arc::new(util::vnet::net::Net::new(None)),
            }),
        }],
        realm: "avatar.test".into(),
        auth_handler: Arc::new(TestKey(hmac::Key::new(
            hmac::HMAC_SHA1_FOR_LEGACY_USE_ONLY,
            key.as_bytes(),
        ))),
        channel_bind_timeout: Default::default(),
        alloc_close_notify: None,
    })
    .await?;
    println!("ready");
    tokio::time::sleep(std::time::Duration::from_secs(180)).await;
    server.close().await?;
    Ok(())
}
