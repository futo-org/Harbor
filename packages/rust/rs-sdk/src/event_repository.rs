//! Where an actor's events are kept.

use std::collections::HashMap;
use std::sync::Mutex;

use polycentric_common::models::protos_v2::{Event, SignedEvent};
use prost::Message;

/// A stored event with its content, if the content is held.
#[derive(Clone)]
pub struct EventRow {
    pub signed_event: SignedEvent,
    pub content_bytes: Option<Vec<u8>>,
}

impl EventRow {
    /// The identity the event belongs to.
    pub fn identity(&self) -> Result<String, String> {
        let event = Event::decode(self.signed_event.event_bytes.as_slice());
        let key = event.map_err(|err| err.to_string())?.key;
        Ok(key.ok_or("event has no key")?.identity)
    }
}

/// Storage of the events of the identities a client acts as.
#[async_trait::async_trait]
pub trait EventRepository: Send + Sync {
    /// Store `row` under its identity. Storing an event again is not an error.
    async fn insert(&self, row: EventRow) -> Result<(), String>;

    /// Every event stored for `identity`.
    async fn get_all(&self, identity: &str) -> Result<Vec<EventRow>, String>;
}

/// Keeps events in memory. They are gone on restart, so the actor has to
/// pull them from its servers again.
#[derive(Default)]
pub struct MemoryEventRepository {
    // By identity, then by signature.
    rows: Mutex<HashMap<String, HashMap<Vec<u8>, EventRow>>>,
}

#[async_trait::async_trait]
impl EventRepository for MemoryEventRepository {
    async fn insert(&self, row: EventRow) -> Result<(), String> {
        let identity = row.identity()?;
        let mut rows = self.rows.lock().unwrap_or_else(|err| err.into_inner());
        rows.entry(identity)
            .or_default()
            .entry(row.signed_event.signature.clone())
            .or_insert(row);
        Ok(())
    }

    async fn get_all(&self, identity: &str) -> Result<Vec<EventRow>, String> {
        let rows = self.rows.lock().unwrap_or_else(|err| err.into_inner());
        Ok(rows
            .get(identity)
            .map(|rows| rows.values().cloned().collect())
            .unwrap_or_default())
    }
}
