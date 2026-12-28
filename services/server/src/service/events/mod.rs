use polycentric_common::models::protos_v2::EventKey;
use tonic::Status;

use entity::event;

pub mod heads_pubsub;
pub mod repository;
pub mod rpc;
pub mod tombstone;

/// Deconstructed [`EventKey`].
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub(crate) struct TargetEventKey {
    pub(crate) collection: i16,
    pub(crate) identity: String,
    pub(crate) public_key_type: i16,
    pub(crate) public_key: Vec<u8>,
    pub(crate) sequence: i64,
}

impl TargetEventKey {
    pub(crate) fn of(event: &event::Model) -> TargetEventKey {
        TargetEventKey {
            collection: event.collection,
            identity: event.identity.clone(),
            public_key_type: event.public_key_type,
            public_key: event.public_key.clone(),
            sequence: event.sequence,
        }
    }

    /// Validate a request-supplied `EventKey` into its DB-shaped parts.
    /// `field` names the request field in error messages.
    pub(crate) fn from_request(
        key: Option<EventKey>,
        field: &str,
    ) -> Result<TargetEventKey, Status> {
        let key = key.ok_or_else(|| {
            Status::invalid_argument(format!("{field} is required"))
        })?;
        TargetEventKey::from_proto(key, field)
    }

    pub(crate) fn from_proto(
        key: EventKey,
        field: &str,
    ) -> Result<TargetEventKey, Status> {
        if key.identity.is_empty() {
            return Err(Status::invalid_argument(format!(
                "{field}.identity is required"
            )));
        }
        let signed_by = key.signed_by.ok_or_else(|| {
            Status::invalid_argument(format!("{field}.signed_by is required"))
        })?;
        let collection: i16 = key.collection.try_into().map_err(|_| {
            Status::invalid_argument(format!("{field}.collection out of range"))
        })?;
        let public_key_type: i16 =
            signed_by.key_type.try_into().map_err(|_| {
                Status::invalid_argument(format!(
                    "{field}.signed_by.key_type out of range"
                ))
            })?;
        let sequence: i64 = key.sequence.try_into().map_err(|_| {
            Status::invalid_argument(format!("{field}.sequence out of range"))
        })?;

        Ok(TargetEventKey {
            collection,
            identity: key.identity,
            public_key_type,
            public_key: signed_by.key,
            sequence,
        })
    }
}

/// Optional [`EventKey`].
///
/// Use [`TargetEventKey`] if the key is required.
pub struct OptionalEventKey {
    pub(crate) collection: Option<i16>,
    pub(crate) identity: Option<String>,
    pub(crate) public_key_type: Option<i16>,
    pub(crate) public_key: Option<Vec<u8>>,
    pub(crate) sequence: Option<i64>,
}

impl OptionalEventKey {
    pub(crate) const EMPTY: OptionalEventKey = OptionalEventKey {
        collection: None,
        identity: None,
        public_key_type: None,
        public_key: None,
        sequence: None,
    };

    /// If `key` is `None` this returns a key with all `None` values. Otherwise
    /// it expects `key` to be valid (see [`TargetEventKey::from_proto`]).
    pub(crate) fn from_proto(
        key: Option<EventKey>,
        field: &str,
    ) -> Result<OptionalEventKey, Status> {
        if let Some(key) = key {
            let key = TargetEventKey::from_proto(key, field)?;
            Ok(OptionalEventKey {
                collection: Some(key.collection),
                identity: Some(key.identity),
                public_key_type: Some(key.public_key_type),
                public_key: Some(key.public_key),
                sequence: Some(key.sequence),
            })
        } else {
            Ok(OptionalEventKey::EMPTY)
        }
    }
}
