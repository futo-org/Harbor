//! Checks on identity keys passed to the data stores.

/// Identity keys must be 32 bytes and lowercase hex.
pub fn is_identity_key(identity: &str) -> bool {
    identity.len() == 64
        && identity
            .bytes()
            .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

pub fn assert_identity<E>(identity: &str, to_error: impl FnOnce(&str) -> E) -> Result<(), E> {
    if is_identity_key(identity) {
        Ok(())
    } else {
        Err(to_error("identity must be a 32 byte lowercase hex string"))
    }
}
