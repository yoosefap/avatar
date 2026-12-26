use std::{net::Ipv4Addr, ops::RangeInclusive};

#[derive(Debug, PartialEq)]
pub enum ConfigError {
    PortRange,
    Address,
    Candidate,
}

#[derive(Clone, Debug)]
pub struct Network {
    pub(super) bind: Ipv4Addr,
    pub(super) ports: RangeInclusive<u16>,
    public: Option<Ipv4Addr>,
}

impl Network {
    pub fn from_policy(media: avatar_network::Media) -> Result<Self, ConfigError> {
        // UDP connect performs a local route lookup without sending a datagram.
        let bind = media.interface.unwrap_or_else(|| {
            let route = || {
                let socket = std::net::UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
                socket.connect((Ipv4Addr::new(192, 0, 2, 1), 9)).ok()?;
                match socket.local_addr().ok()?.ip() {
                    std::net::IpAddr::V4(ip) => Some(ip),
                    _ => None,
                }
            };
            route().unwrap_or(Ipv4Addr::LOCALHOST)
        });
        if media.advertised.is_some() && media.interface.is_none() {
            return Err(ConfigError::Address);
        }
        let ports = media.ports.map(|(lo, hi)| format!("{lo}-{hi}"));
        let public = media.advertised.map(|ip| ip.to_string());
        Self::parse_range(
            &bind.to_string(),
            ports.as_deref(),
            public.as_deref(),
            u16::MAX,
        )
    }
    pub fn parse(
        bind: &str,
        ports: Option<&str>,
        public: Option<&str>,
    ) -> Result<Self, ConfigError> {
        Self::parse_range(bind, ports, public, 256)
    }
    fn parse_range(
        bind: &str,
        ports: Option<&str>,
        public: Option<&str>,
        max_ports: u16,
    ) -> Result<Self, ConfigError> {
        let address = |raw: &str| {
            raw.parse::<Ipv4Addr>()
                .ok()
                .filter(|ip| ip.octets()[0] != 0 && ip.octets()[0] < 224)
                .ok_or(ConfigError::Address)
        };
        let bind = address(bind)?;
        let public = public.map(address).transpose()?;
        if public.is_some_and(|ip| {
            ip.is_loopback()
                || ip.is_private()
                || ip.is_link_local()
                || (ip.octets()[0] == 100 && (64..128).contains(&ip.octets()[1]))
        }) {
            return Err(ConfigError::Address);
        }
        let ports = if let Some(raw) = ports {
            let (lo, hi) = raw.split_once('-').ok_or(ConfigError::PortRange)?;
            let port = |s: &str| s.parse::<u16>().map_err(|_| ConfigError::PortRange);
            let (lo, hi) = (port(lo)?, port(hi)?);
            if lo < 1024 || hi < lo || hi - lo >= max_ports {
                return Err(ConfigError::PortRange);
            }
            lo..=hi
        } else {
            if public.is_some() {
                return Err(ConfigError::PortRange);
            }
            0..=0
        };
        Ok(Self {
            bind,
            ports,
            public,
        })
    }

    // Only the signaled copy changes. The peer retains its actual socket address.
    pub fn advertise(&self, sdp: &str) -> Result<String, ConfigError> {
        let mut out = String::new();
        let mut found = false;
        for line in sdp.lines() {
            if line.starts_with("a=candidate:") {
                let mut fields: Vec<_> = line.split_ascii_whitespace().collect();
                if fields.len() < 8
                    || !fields[2].eq_ignore_ascii_case("udp")
                    || fields[4].parse() != Ok(self.bind)
                    || fields[6..8] != ["typ", "host"]
                    || !fields[5].parse::<u16>().is_ok_and(|p| {
                        p != 0 && (*self.ports.start() == 0 || self.ports.contains(&p))
                    })
                {
                    return Err(ConfigError::Candidate);
                }
                found = true;
                let ip = self.public.unwrap_or(self.bind).to_string();
                fields[4] = &ip;
                out.push_str(&fields.join(" "));
            } else {
                out.push_str(line)
            }
            out.push_str("\r\n");
        }
        found.then_some(out).ok_or(ConfigError::Candidate)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn exhausted_range_never_falls_back() {
        let socket = std::net::UdpSocket::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = socket.local_addr().unwrap().port();
        let net = Network::parse("127.0.0.1", Some(&format!("{port}-{port}")), None).unwrap();
        assert!(super::super::open(&net).await.is_err());
        drop(socket);

        let (pc, _) = super::super::open(&net).await.unwrap();
        pc.close().await.unwrap();
    }

    #[test]
    fn production_range_and_public_mapping() {
        let net = Network::from_policy(avatar_network::Media {
            interface: Some(Ipv4Addr::new(10, 0, 0, 2)),
            advertised: Some(Ipv4Addr::new(203, 0, 113, 8)),
            ports: Some((50000, 50511)),
        })
        .unwrap();
        assert_eq!(
            net.advertise("a=candidate:1 1 UDP 42 10.0.0.2 50511 typ host\r\n")
                .unwrap(),
            "a=candidate:1 1 UDP 42 203.0.113.8 50511 typ host\r\n"
        );
    }
    #[test]
    fn rejects_bad_configuration() {
        for raw in ["0-0", "1024-1023", "4000-4256", "65534-65536", "1", ""] {
            assert!(Network::parse("127.0.0.1", Some(raw), None).is_err());
        }
        for ip in [
            "localhost",
            "0.0.0.0",
            "10.0.0.1",
            "127.0.0.1",
            "224.0.0.1",
            "100.64.1.1",
            "::1",
        ] {
            assert!(Network::parse("127.0.0.1", Some("4000-4001"), Some(ip)).is_err());
        }
        assert!(Network::parse("127.0.0.1", None, Some("192.0.2.1")).is_err());
    }
    #[test]
    fn maps_only_valid_host_candidates() {
        let n = Network::parse("10.0.0.2", Some("4500-4501"), Some("192.0.2.1")).unwrap();
        let raw = "a=candidate:1 1 UDP 42 10.0.0.2 4501 typ host generation 0\r\n";
        assert_eq!(
            n.advertise(raw).unwrap(),
            raw.replace("10.0.0.2", "192.0.2.1")
        );
        for bad in [
            raw.replace("4501", "4502"),
            raw.replace("UDP", "tcp"),
            raw.replace("10.0.0.2", "10.0.0.3"),
            raw.replace("host", "relay"),
        ] {
            assert!(n.advertise(&bad).is_err());
        }
    }
}
