//! Minimal rtc-dtls 0.20 API adapter to RustCrypto 0.14. Remove with that dependency.
pub use curve::{PublicKey, elliptic_curve};

pub mod ecdh {
    use curve::elliptic_curve::Generate;

    pub struct EphemeralSecret(curve::ecdh::EphemeralSecret);

    impl EphemeralSecret {
        // Only accept the old OS RNG marker. RustCrypto uses its OS-backed generator.
        pub fn random(_: &mut rand_core::OsRng) -> Self {
            Self(curve::ecdh::EphemeralSecret::generate())
        }

        pub fn public_key(&self) -> curve::PublicKey {
            self.0.public_key()
        }

        pub fn diffie_hellman(&self, peer: &curve::PublicKey) -> curve::ecdh::SharedSecret {
            self.0.diffie_hellman(peer)
        }
    }
}

pub struct EncodedPoint(curve::Sec1Point);

impl From<PublicKey> for EncodedPoint {
    fn from(key: PublicKey) -> Self {
        use elliptic_curve::sec1::ToSec1Point;
        Self(key.to_sec1_point(false))
    }
}

impl EncodedPoint {
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, elliptic_curve::Error> {
        curve::Sec1Point::from_bytes(bytes)
            .map(Self)
            .map_err(|_| elliptic_curve::Error)
    }

    pub fn as_bytes(&self) -> &[u8] {
        self.0.as_bytes()
    }
}

impl AsRef<[u8]> for EncodedPoint {
    fn as_ref(&self) -> &[u8] {
        self.as_bytes()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dtls_api_round_trip() {
        let a = ecdh::EphemeralSecret::random(&mut rand_core::OsRng);
        let b = ecdh::EphemeralSecret::random(&mut rand_core::OsRng);
        let wire = EncodedPoint::from(a.public_key());
        let decoded = EncodedPoint::from_bytes(wire.as_bytes()).unwrap();
        let peer = PublicKey::from_sec1_bytes(decoded.as_ref()).unwrap();
        assert_eq!(peer, a.public_key());
        assert!(
            a.diffie_hellman(&b.public_key()).raw_secret_bytes()
                == b.diffie_hellman(&peer).raw_secret_bytes()
        );
        assert!(EncodedPoint::from_bytes(&[]).is_err());
    }
}
