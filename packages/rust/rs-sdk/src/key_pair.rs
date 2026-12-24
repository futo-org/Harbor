//! The key an actor signs with.

use std::time::{SystemTime, UNIX_EPOCH};

use ed25519_dalek::{Signer, SigningKey};
use polycentric_common::jwt::mint_jwt;
use polycentric_common::models::protos_v2::{KeyType, PublicKey};
use polycentric_core::api::{CoreError, SignBytesCallback};
use polycentric_core::query::auth::{AuthToken, TokenMinter};

/// How long a minted auth token is valid, in seconds.
const TOKEN_TTL_SECS: u64 = 300;

/// An ed25519 key pair.
#[derive(Clone)]
pub struct KeyPair {
    signing_key: SigningKey,
}

impl KeyPair {
    pub fn from_seed(seed: [u8; 32]) -> Self {
        Self {
            signing_key: SigningKey::from_bytes(&seed),
        }
    }

    /// From a hex-encoded 32-byte seed, as `polycentric-identity
    /// private-key` prints.
    pub fn from_seed_hex(seed: &str) -> Result<Self, String> {
        let seed: [u8; 32] = hex::decode(seed.trim())
            .ok()
            .and_then(|seed| seed.try_into().ok())
            .ok_or("key must be a hex-encoded 32-byte seed")?;
        Ok(Self::from_seed(seed))
    }

    pub fn public_key(&self) -> PublicKey {
        PublicKey {
            key_type: KeyType::Ed25519 as i32,
            key: self.signing_key.verifying_key().to_bytes().to_vec(),
        }
    }

    pub fn sign(&self, bytes: &[u8]) -> Vec<u8> {
        self.signing_key.sign(bytes).to_bytes().to_vec()
    }
}

#[async_trait::async_trait]
impl SignBytesCallback for KeyPair {
    async fn sign(&self, bytes: Vec<u8>) -> Result<Vec<u8>, CoreError> {
        Ok(KeyPair::sign(self, &bytes))
    }
}

/// Mints the auth tokens of `identity`, signed with its key.
pub(crate) struct Minter {
    pub(crate) identity: String,
    pub(crate) key_pair: KeyPair,
}

#[async_trait::async_trait]
impl TokenMinter for Minter {
    async fn mint(&self, server_url: String) -> Result<AuthToken, CoreError> {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        Ok(AuthToken {
            token: mint_jwt(
                &self.key_pair.signing_key,
                &self.identity,
                &server_url,
                now,
                TOKEN_TTL_SECS,
            ),
            expires_at: now + TOKEN_TTL_SECS,
        })
    }
}
