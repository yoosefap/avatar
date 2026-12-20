//! Deployment policy and short-lived browser ICE configuration.
use anyhow::{Context, Result, ensure};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use ring::hmac;
use serde_json::{Value, json};
use std::{
    net::Ipv4Addr,
    time::{SystemTime, UNIX_EPOCH},
};
use webrtc_ice::url::Url;

#[derive(Default, Clone, Copy)]
pub struct Media {
    pub interface: Option<Ipv4Addr>,
    pub advertised: Option<Ipv4Addr>,
    pub ports: Option<(u16, u16)>,
}

#[derive(Default)]
pub struct Network {
    pub media: Media,
    stun: Vec<String>,
    turn: Vec<String>,
    auth: Option<TurnAuth>,
    relay: bool,
}
enum TurnAuth {
    Rest(hmac::Key),
    Temporary {
        username: String,
        credential: String,
        expires: u64,
    },
}

fn unix_now() -> Result<u64> {
    Ok(SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs())
}

fn urls(raw: Option<String>, turn: bool) -> Result<Vec<String>> {
    let Some(raw) = raw else { return Ok(vec![]) };
    let mut out = vec![];
    for s in raw.split(',').map(str::trim) {
        let parsed = Url::parse_url(s).map_err(|_| anyhow::anyhow!("invalid ICE URL"))?;
        ensure!(
            parsed.port != 0
                && !parsed.host.is_empty()
                && !s.contains(['@', '#', '/'])
                && s.len() <= 256
                && out.len() < 8,
            "invalid ICE server"
        );
        ensure!(
            if turn {
                s.starts_with("turn:") || s.starts_with("turns:")
            } else {
                s.starts_with("stun:")
            },
            "unexpected ICE scheme"
        );
        out.push(s.into());
    }
    Ok(out)
}

fn unicast(ip: Ipv4Addr) -> bool {
    !ip.is_unspecified()
        && !ip.is_loopback()
        && !ip.is_multicast()
        && !ip.is_broadcast()
        && !ip.is_link_local()
}

impl Network {
    pub fn load(get: impl Fn(&str) -> Option<String>, tls: bool) -> Result<Self> {
        let interface = get("RTC_MEDIA_IP")
            .map(|v| v.parse::<Ipv4Addr>())
            .transpose()?;
        let advertised = get("RTC_PUBLIC_IP")
            .map(|v| v.parse::<Ipv4Addr>())
            .transpose()?;
        if let Some(ip) = interface {
            ensure!(unicast(ip), "invalid RTC_MEDIA_IP");
        }
        if let Some(ip) = advertised {
            ensure!(
                tls && interface.is_some() && unicast(ip) && !ip.is_private(),
                "RTC_PUBLIC_IP requires TLS, RTC_MEDIA_IP and a public IPv4"
            );
        }
        let ports = get("RTC_UDP_RANGE")
            .or_else(|| advertised.map(|_| "50000-50511".into()))
            .map(|s| -> Result<_> {
                let (a, b) = s.split_once('-').context("RTC_UDP_RANGE must be min-max")?;
                let (a, b) = (a.parse::<u16>()?, b.parse::<u16>()?);
                ensure!(
                    a >= 1024 && b >= a && b - a >= 15,
                    "use at least 16 unprivileged UDP ports"
                );
                Ok((a, b))
            })
            .transpose()?;
        let stun = urls(get("RTC_STUN_URLS"), false)?;
        let turn = urls(get("RTC_TURN_URLS"), true)?;
        let auth = match (
            get("RTC_TURN_SECRET"),
            get("RTC_TURN_USERNAME"),
            get("RTC_TURN_CREDENTIAL"),
            get("RTC_TURN_EXPIRES"),
        ) {
            (None, None, None, None) if turn.is_empty() => None,
            (Some(key), None, None, None) if !turn.is_empty() => {
                ensure!(
                    key.len() >= 32 && key.bytes().all(|b| b.is_ascii_graphic()),
                    "invalid TURN secret"
                );
                Some(TurnAuth::Rest(hmac::Key::new(
                    hmac::HMAC_SHA1_FOR_LEGACY_USE_ONLY,
                    key.as_bytes(),
                )))
            }
            (None, Some(username), Some(credential), Some(expiry)) if !turn.is_empty() => {
                let expires = expiry.parse::<u64>().context("invalid TURN expiry")?;
                let now = unix_now()?;
                ensure!(
                    expires > now
                        && expires <= now + 3600
                        && [&username, &credential]
                            .iter()
                            .all(|s| (1..=512).contains(&s.len())
                                && s.bytes().all(|b| b.is_ascii_graphic())),
                    "invalid temporary TURN configuration"
                );
                Some(TurnAuth::Temporary {
                    username,
                    credential,
                    expires,
                })
            }
            _ => anyhow::bail!("TURN requires URLs and exactly one complete authentication method"),
        };
        let relay = match get("RTC_ICE_POLICY").as_deref() {
            None | Some("all") => false,
            Some("relay") if !turn.is_empty() => true,
            _ => anyhow::bail!("ICE policy must be all or relay with TURN"),
        };
        Ok(Self {
            media: Media {
                interface,
                advertised,
                ports,
            },
            stun,
            turn,
            relay,
            auth,
        })
    }
    pub fn has_turn(&self) -> bool {
        self.auth.is_some()
    }
    pub fn browser(&self, participant: &str) -> Result<Value> {
        self.credentials(participant, unix_now()?)
    }
    fn credentials(&self, participant: &str, now: u64) -> Result<Value> {
        let mut servers = vec![];
        if !self.stun.is_empty() && !self.relay {
            servers.push(json!({"urls":self.stun}));
        }
        if let Some(TurnAuth::Rest(key)) = &self.auth {
            // Coturn TURN REST authentication uses HMAC-SHA1 over the expiring username.
            let username = format!("{}:{participant}", now + 3600);
            let credential = STANDARD.encode(hmac::sign(key, username.as_bytes()).as_ref());
            servers.push(json!({"urls":self.turn,"username":username,"credential":credential}));
        }
        if let Some(TurnAuth::Temporary {
            username,
            credential,
            expires,
        }) = &self.auth
        {
            ensure!(now < *expires, "temporary TURN credentials expired");
            servers.push(json!({"urls":self.turn,"username":username,"credential":credential}));
        }
        Ok(json!({"iceServers":servers,"iceTransportPolicy":if self.relay{"relay"}else{"all"}}))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn parse(pairs: &[(&str, &str)], tls: bool) -> Result<Network> {
        Network::load(
            |k| pairs.iter().find(|p| p.0 == k).map(|p| p.1.to_string()),
            tls,
        )
    }
    #[test]
    fn invalid_settings_fail_closed() {
        for kv in [
            ("RTC_MEDIA_IP", "127.0.0.1"),
            ("RTC_PUBLIC_IP", "203.0.113.8"),
            ("RTC_UDP_RANGE", "4000-3000"),
            ("RTC_TURN_URLS", "turn:a"),
            ("RTC_ICE_POLICY", "relay"),
            ("RTC_STUN_URLS", "stun:a@b"),
        ] {
            assert!(parse(&[kv], false).is_err());
        }
        let net = [
            ("RTC_MEDIA_IP", "10.0.0.2"),
            ("RTC_PUBLIC_IP", "203.0.113.8"),
        ];
        assert!(parse(&net, false).is_err());
        assert_eq!(parse(&net, true).unwrap().media.ports, Some((50000, 50511)));
    }
    #[test]
    fn credentials_expire_and_are_separated() {
        let key = "x".repeat(32);
        let n = parse(
            &[
                ("RTC_TURN_SECRET", &key),
                (
                    "RTC_TURN_URLS",
                    "turn:relay.example:3478?transport=udp,turns:relay.example:5349?transport=tcp",
                ),
                ("RTC_ICE_POLICY", "relay"),
            ],
            true,
        )
        .unwrap();
        let a = n.credentials("a", 10).unwrap();
        assert_eq!(a["iceServers"][0]["username"], "3610:a");
        assert_ne!(
            a["iceServers"][0]["credential"],
            n.credentials("b", 10).unwrap()["iceServers"][0]["credential"]
        );
        assert!(!a.to_string().contains(&key));
        assert_eq!(a["iceTransportPolicy"], "relay");
    }
    #[test]
    fn temporary_access_expires_without_direct_fallback() {
        let exp = unix_now().unwrap() + 300;
        let expiry = exp.to_string();
        let mut settings = vec![
            ("RTC_TURN_URLS", "turn:relay.example:3478"),
            ("RTC_TURN_USERNAME", "guest"),
            ("RTC_TURN_CREDENTIAL", "fixture"),
            ("RTC_ICE_POLICY", "relay"),
        ];
        assert!(parse(&settings, false).is_err());
        settings.push(("RTC_TURN_EXPIRES", &expiry));
        let n = parse(&settings, false).unwrap();
        assert_eq!(
            n.credentials("a", exp - 1).unwrap()["iceTransportPolicy"],
            "relay"
        );
        assert!(n.credentials("a", exp).is_err());
        settings.push(("RTC_TURN_SECRET", "x"));
        assert!(parse(&settings, false).is_err());
    }
}
