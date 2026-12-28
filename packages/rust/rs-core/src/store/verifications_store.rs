use super::keys::EventKey;
use std::collections::{BTreeMap, BTreeSet};

/// Index for mapping a verification claim to the identities that may have
/// published a `VerificationVerify` event for it.
///
/// This store is not pruned when events are tombstoned or discovered to be
/// invalid, so it should be treated as a list of identities to search
/// instead of a source of truth.
#[derive(Debug, Default)]
pub struct VerificationsStore {
    /// Maps claim event key to identities that may have verified it.
    by_claim: BTreeMap<EventKey, BTreeSet<String>>,
}

impl VerificationsStore {
    pub fn new() -> Self {
        Self::default()
    }

    /// Record that `verifier_identity` may have published a verification of `claim`.
    pub fn insert(&mut self, claim: EventKey, verifier_identity: &str) {
        let verifiers = self.by_claim.entry(claim).or_default();
        if !verifiers.contains(verifier_identity) {
            verifiers.insert(verifier_identity.to_owned());
        }
    }

    /// Get the identities that have possibly verified `claim`.
    pub fn get(&self, claim: &EventKey) -> impl Iterator<Item = &str> {
        self.by_claim
            .get(claim)
            .into_iter()
            .flatten()
            .map(String::as_str)
    }
}
