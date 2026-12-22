# polycentric-sdk

Rust client for the Polycentric protocol, for services and bots. It wraps
`polycentric-core` the way [`@polycentric/js-sdk`](../../js/js-sdk/README.md)
does.

```rust
use polycentric_sdk::proto::{Content, ProfileUpdate, content::ContentBody};
use polycentric_sdk::{
    KeyPair, MemoryEventRepository, PolycentricClient, SyncStrategy, collections,
};

let servers = vec!["https://srv.harbor.social".to_string()];
// The identity string and the hex seed of one of its keys, as
// `polycentric-identity show` and `private-key` print them.
let identity = "93598ec2…";
let seed = "f9cc2372…";

let client = PolycentricClient::new(MemoryEventRepository::default());

// Read from servers.
let profile = client
    .latest_content(identity, collections::PROFILE, &servers)
    .await?;

// Act as the identity.
let actor = client
    .actor(identity, KeyPair::from_seed_hex(seed)?, servers)
    .await?;
actor.sync(SyncStrategy::Pull).await?;

let content = Content {
    content_body: Some(ContentBody::ProfileUpdate(ProfileUpdate {
        name: Some("Alice".to_string()),
        ..Default::default()
    })),
};
actor.create_event(collections::PROFILE, &content).await?;
actor.sync(SyncStrategy::Push).await?;
```

Pull before creating events: an actor needs its identity chain and its earlier
events to place the next one.

Use one actor per key. Two processes creating events with the same key fork
its chain.

Events are kept in an `EventRepository`. `MemoryEventRepository` loses them on
restart, so pull again on startup.
