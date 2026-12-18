use super::{DigestKey, digest_key, keys::EventKey};
use polycentric_common::models::{
    protos_v2 as Proto,
    protos_v2::{ContentDigest, Event, SignedEvent},
};
use prost::Message;
use std::{
    collections::{BTreeMap, BTreeSet, HashSet, btree_map::Entry},
    ops::Bound,
};

/// In-memory event store.
#[derive(Debug, Default)]
pub struct EventStore {
    events: BTreeMap<EventKey, SignedEvent>,

    /// Index from content digest to the keys of events referencing that content.
    by_content: BTreeMap<DigestKey, BTreeSet<EventKey>>,
}

impl EventStore {
    pub fn new() -> Self {
        Self::default()
    }

    /// Decode and insert an event.
    /// Returns whether an insertion was made.
    pub fn insert(&mut self, signed_event: SignedEvent) -> bool {
        let Ok(event) = Event::decode(signed_event.event_bytes.as_slice()) else {
            return false;
        };

        self.insert_with_decoded(signed_event, &event)
    }

    /// Insert an event using the decoded protobuf provided.
    /// No-op when an event with the same key is already present.
    /// Returns whether an insertion was made.
    pub fn insert_with_decoded(&mut self, signed_event: SignedEvent, decoded: &Event) -> bool {
        // Extract event key and content digest from decoded event
        let (Some(key), Some(digest)) = (decoded.key.clone(), decoded.content_digest.as_ref())
        else {
            return false;
        };

        let Ok(event_key) = EventKey::from_proto_key(key) else {
            return false;
        };

        // Insert if missing
        match self.events.entry(event_key.clone()) {
            Entry::Vacant(slot) => {
                slot.insert(signed_event);
            }
            Entry::Occupied(_) => return false,
        }

        // Update content digest index and return true
        self.by_content
            .entry(digest_key(digest))
            .or_default()
            .insert(event_key);

        true
    }

    /// Keys of the stored events that reference the content with `digest`.
    pub fn list_events_with_content(
        &self,
        digest: &ContentDigest,
    ) -> impl Iterator<Item = &EventKey> + use<'_> {
        self.by_content
            .get(&digest_key(digest))
            .into_iter()
            .flatten()
    }

    /// Point lookup by EventKey.
    pub fn get(&self, key: &EventKey) -> Option<&SignedEvent> {
        self.events.get(key)
    }

    /// Remove an event by its key, returning it if present.
    pub fn remove(&mut self, key: &EventKey) -> Option<SignedEvent> {
        // Remove the signed event or return `None`.
        let signed_event = self.events.remove(key)?;

        // Extract the content digest from the removed event.
        let digest = Event::decode(signed_event.event_bytes.as_slice())
            .ok()
            .and_then(|event| event.content_digest);

        // Remove the event from the content digest index.
        if let Some(digest) = digest
            && let Entry::Occupied(mut slot) = self.by_content.entry(digest_key(&digest))
        {
            slot.get_mut().remove(key);
            if slot.get().is_empty() {
                slot.remove();
            }
        }

        // Return the removed event.
        Some(signed_event)
    }

    /// Helper function to return the start of the key
    fn prefix_start(
        identity: &str,
        collection: Option<i32>,
        signer: Option<(i32, &[u8])>,
    ) -> EventKey {
        EventKey {
            identity: identity.to_string(),
            collection: collection.unwrap_or(i32::MIN),
            signed_by_key_type: signer.map(|(t, _)| t).unwrap_or(i32::MIN),
            signed_by_key: signer.map(|(_, k)| k.to_vec()).unwrap_or_default(),
            sequence: u64::MIN,
        }
    }

    /// All events for a given identity, ordered by (collection, signer, sequence).
    pub fn by_identity(
        &self,
        identity: &str,
    ) -> impl Iterator<Item = (&EventKey, &SignedEvent)> + use<'_> {
        let identity_owned = identity.to_string();
        self.events
            .range(Self::prefix_start(identity, None, None)..)
            .take_while(move |(k, _)| k.identity == identity_owned)
    }

    /// All events for (identity, collection), ordered by (signer, sequence).
    pub fn by_identity_and_collection(
        &self,
        identity: &str,
        collection: i32,
    ) -> impl Iterator<Item = (&EventKey, &SignedEvent)> + use<'_> {
        let identity_owned = identity.to_string();
        self.events
            .range(Self::prefix_start(identity, Some(collection), None)..)
            .take_while(move |(k, _)| k.identity == identity_owned && k.collection == collection)
    }

    /// All events for (identity, collection, signer), ordered by sequence, where `sequence` > `sequence_gt`.
    /// Pass in `0` for `sequence_gt` to get the full event stream.
    ///
    /// Returns a `DoubleEndedIterator` so callers can use `.next_back()` to
    /// get the stream's head (max sequence) in O(log n).
    pub fn by_identity_collection_signer(
        &self,
        identity: &str,
        collection: i32,
        signer_key_type: i32,
        signer_key: &[u8],
        sequence_gt: u64,
    ) -> impl DoubleEndedIterator<Item = (&EventKey, &SignedEvent)> + use<'_> {
        let lower = EventKey {
            identity: identity.to_string(),
            collection,
            signed_by_key_type: signer_key_type,
            signed_by_key: signer_key.to_vec(),
            sequence: sequence_gt,
        };
        let upper = EventKey {
            identity: identity.to_string(),
            collection,
            signed_by_key_type: signer_key_type,
            signed_by_key: signer_key.to_vec(),
            sequence: u64::MAX,
        };
        self.events
            .range((Bound::Excluded(lower), Bound::Included(upper)))
    }

    /// Find all collections and signers referenced by the local events.
    /// This does not necessarily include all the reserved collections
    /// one or more of them may be empty.
    /// The set of signers returned may also not match the set of valid
    /// signing keys.
    /// Both sets are derived purely from the collections and signers
    /// actually referenced by the local events for the given identity.
    pub fn find_collections_and_signers(
        &self,
        identity: &str,
    ) -> (Vec<i32>, Vec<Proto::PublicKey>) {
        // Set of collections that we have seen so far
        let mut collections = HashSet::<i32>::new();

        // Set of signers so far, but we do not use `PublicKey` here so that can
        // borrow the key vectors until we know we need to clone
        let mut keys = HashSet::<(i32, &Vec<u8>)>::new();

        // The events are sorted by (identity, collection, signer, sequence number).
        // We will stay within one identity and skip over all the contiguous
        // regions of events where everything is the same except sequence number.
        // Then, we want to record each collection and signer that we see.

        // Lowerbound to pass to the events b-tree to find the next relevant event
        // We start with the lowest event in the sort order for this identity.
        let mut lower = Self::prefix_start(identity, None, None);

        let mut cur_event_key = self.events.range(&lower..).next();

        while let Some((event_key, _)) = cur_event_key {
            // Once we have passed all the events for the specified identity, we are done.
            if event_key.identity != identity {
                break;
            }

            // Ensure the collection and signer in this event key are recorded.
            collections.insert(event_key.collection);
            keys.insert((event_key.signed_by_key_type, &event_key.signed_by_key));

            // Skip the rest of the sequence numbers and get a new signer or collection
            let mut new_event_key = event_key.clone();
            new_event_key.sequence = u64::MAX;
            lower = new_event_key;
            cur_event_key = self
                .events
                .range((Bound::Excluded(&lower), Bound::Unbounded))
                .next();
        }

        (
            collections.into_iter().collect(),
            keys.into_iter()
                .map(|(key_type, signer)| Proto::PublicKey {
                    key_type,
                    key: signer.clone(),
                })
                .collect(),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use polycentric_common::models::{
        collections,
        protos_v2::{ContentDigestType, EventKey as ProtoEventKey, KeyType, PublicKey},
    };

    fn digest(byte: u8) -> ContentDigest {
        ContentDigest {
            r#type: ContentDigestType::Sha256 as i32,
            value: vec![byte; 32],
        }
    }

    /// Build a signed event. Signatures are not checked by the store.
    fn event(
        identity: &str,
        sequence: u64,
        with_key: bool,
        content_digest: Option<ContentDigest>,
    ) -> SignedEvent {
        let event = Event {
            key: with_key.then(|| ProtoEventKey {
                collection: collections::FEED,
                identity: identity.to_string(),
                signed_by: Some(PublicKey {
                    key_type: KeyType::Ed25519 as i32,
                    key: vec![1; 32],
                }),
                sequence,
            }),
            content_digest,
            ..Default::default()
        };
        SignedEvent {
            signature: vec![sequence as u8; 64],
            event_bytes: event.encode_to_vec(),
        }
    }

    fn with_content(store: &EventStore, digest: &ContentDigest) -> Vec<(String, u64)> {
        store
            .list_events_with_content(digest)
            .map(|k| (k.identity.clone(), k.sequence))
            .collect()
    }

    #[test]
    fn insert_indexes_content() {
        let mut store = EventStore::new();

        assert!(store.insert(event("a", 1, true, Some(digest(1)))));
        assert_eq!(with_content(&store, &digest(1)), vec![("a".to_string(), 1)]);
        assert!(with_content(&store, &digest(2)).is_empty());
    }

    #[test]
    fn insert_is_a_noop_for_duplicates() {
        let mut store = EventStore::new();
        let signed = event("a", 1, true, Some(digest(1)));

        assert!(store.insert(signed.clone()));
        assert!(!store.insert(signed));
        assert_eq!(with_content(&store, &digest(1)), vec![("a".to_string(), 1)]);
    }

    #[test]
    fn insert_skips_events_without_key_or_digest() {
        let mut store = EventStore::new();

        assert!(!store.insert(event("a", 1, true, None)));
        assert!(!store.insert(event("a", 2, false, Some(digest(1)))));

        assert_eq!(store.by_identity("a").count(), 0);
        assert!(with_content(&store, &digest(1)).is_empty());
    }

    #[test]
    fn insert_skips_undecodable_events() {
        let mut store = EventStore::new();
        let undecodable = SignedEvent {
            signature: Vec::new(),
            event_bytes: vec![0xff; 8],
        };

        assert!(!store.insert(undecodable));
    }

    #[test]
    fn events_can_share_content() {
        let mut store = EventStore::new();

        assert!(store.insert(event("a", 1, true, Some(digest(1)))));
        assert!(store.insert(event("b", 3, true, Some(digest(1)))));
        assert!(store.insert(event("c", 1, true, Some(digest(2)))));

        assert_eq!(
            with_content(&store, &digest(1)),
            vec![("a".to_string(), 1), ("b".to_string(), 3)]
        );
        assert_eq!(with_content(&store, &digest(2)), vec![("c".to_string(), 1)]);
    }

    #[test]
    fn remove_updates_content_index() {
        let mut store = EventStore::new();
        let signed_a = event("a", 1, true, Some(digest(1)));
        let signed_b = event("b", 1, true, Some(digest(1)));
        let key_a = EventKey::from_signed_event(&signed_a).unwrap();
        let key_b = EventKey::from_signed_event(&signed_b).unwrap();
        store.insert(signed_a);
        store.insert(signed_b);

        assert!(store.remove(&key_a).is_some());
        assert_eq!(with_content(&store, &digest(1)), vec![("b".to_string(), 1)]);

        assert!(store.remove(&key_b).is_some());
        assert!(with_content(&store, &digest(1)).is_empty());
        assert!(store.by_content.is_empty());

        assert!(store.remove(&key_b).is_none());
    }
}
