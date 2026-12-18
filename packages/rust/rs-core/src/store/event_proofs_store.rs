use super::keys::EventKey;
use polycentric_common::models::protos_v2::EventProof;
use std::collections::{BTreeMap, btree_map::Entry};

#[derive(Debug, Default)]
pub struct EventProofsStore {
    proofs: BTreeMap<EventKey, Vec<EventProof>>,
}

impl EventProofsStore {
    pub fn new() -> Self {
        Self::default()
    }

    /// Store `proofs` for the event at `key`.
    /// Insertion replaces any existing proofs.
    /// Returns whether the stored proofs for `key` changed.
    pub fn insert(&mut self, key: EventKey, proofs: Vec<EventProof>) -> bool {
        if proofs.is_empty() {
            return false;
        }

        match self.proofs.entry(key) {
            // Do nothing if the proofs are the same.
            Entry::Occupied(slot) if *slot.get() == proofs => false,

            // Update proofs if they changed.
            Entry::Occupied(mut slot) => {
                slot.insert(proofs);
                true
            }

            // Insert proofs if there were none for this event key before.
            Entry::Vacant(slot) => {
                slot.insert(proofs);
                true
            }
        }
    }

    /// Proofs associated with `key`. Empty slice when none.
    pub fn get(&self, key: &EventKey) -> &[EventProof] {
        self.proofs.get(key).map(|v| v.as_slice()).unwrap_or(&[])
    }

    /// Drop any proofs associated with `key`.
    pub fn remove(&mut self, key: &EventKey) {
        self.proofs.remove(key);
    }
}
