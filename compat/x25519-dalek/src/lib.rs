//! Temporary bridge for dtls 0.17's OS-backed X25519 calls.
//! Remove when dtls depends on x25519-dalek 3 directly.
pub use dalek3::PublicKey;

#[derive(Clone)]
pub struct StaticSecret(dalek3::StaticSecret);

impl StaticSecret {
    // Accept only the zero-sized OS RNG marker. Dalek 3 calls getrandom directly.
    pub fn random_from_rng(_: rand_core::OsRng) -> Self {
        Self(dalek3::StaticSecret::random())
    }

    pub fn diffie_hellman(&self, peer: &PublicKey) -> dalek3::SharedSecret {
        self.0.diffie_hellman(peer)
    }
}

impl From<&StaticSecret> for PublicKey {
    fn from(secret: &StaticSecret) -> Self {
        Self::from(&secret.0)
    }
}
