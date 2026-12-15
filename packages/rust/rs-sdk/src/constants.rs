//! Protocol constants: key types, reserved collection IDs and sync
//! strategies.

/// `PublicKey.key_type` values.
pub mod key_type {
    pub const ED25519: i32 = 1;
}

/// Reserved collection IDs for `EventKey.collection`. Callers may also
/// pass any other value.
///
/// Mirrors protos/polycentric/v2/event_key.proto, js-sdk `COLLECTION`
/// and kotlin-sdk `Collections`.
pub mod collection {
    pub const IDENTITY: i32 = 1;
    pub const FEED: i32 = 2;
    pub const PROFILE: i32 = 3;
    pub const INTERACTIONS: i32 = 4;
    pub const GRAPH: i32 = 5;
    pub const REPORTS: i32 = 6;
    pub const LABELS: i32 = 7;
    pub const VERIFICATIONS: i32 = 8;
    pub const CALENDAR: i32 = 9;
}

/// How to sync events and blobs for an identity between the local store
/// and the remote servers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SyncStrategy {
    /// Push and pull all events.
    Full,
    /// Push all events.
    FullPush,
    /// Pull all events.
    FullPull,
    /// Push and pull only events believed to be missing.
    Partial,
    /// Push only events believed to be missing. No events are pulled.
    PartialPush,
    /// Pull only events believed to be missing. No events are pushed.
    PartialPull,
}
