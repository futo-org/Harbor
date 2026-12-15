# polycentric-sdk

Rust client for the Polycentric protocol. While the core does protocol work
(signing and validating events, resolving identities, running queries and
talking to servers over gRPC), this crate manages logins, identities and
pairing sessions. It also manages keys and local storage, and syncs a
client's events and blobs with its servers.

## Architecture

1. **An app** connects storage implementations (for events and blobs) to
   the SDK, and calls methods defined by the SDK interface.
2. **polycentric-sdk** (this crate) manages key custody, persistent storage, and
   control flow such as initialization and sync.
3. **rs-core** manages sequences, Merkle anchors, vector clocks, validation, the
   query engine and gRPC transport. The SDK calls methods on the `Core` trait.
4. **rs-common** provides the protobuf types and protocol rules shared with the
   server.

Storage implementations are have a trait interface in `platform_interfaces`.
This crate only declares an in-memory storage implementation.

## Modules

| Module | Contents |
|---|---|
| `constants` | Key types, reserved collection IDs, `SyncStrategy` |
| `errors` | The crate's `Error` enum |
| `data_store` | Identity checking; event, login and storage stores |
| `platform_interfaces` | Storage and file-store driver interfaces |
| `utils` | Path validation, JSON query response decoding, digest keys |

## Status

Work in progress. No public interface yet.

## Development

```sh
cargo test -p polycentric-sdk
cargo clippy -p polycentric-sdk --all-targets -- -D warnings
```

## Docs

See our docs for more info:

- [Protocol overview](https://join.harbor.social/docs/protocol/overview)
- [Data model](https://join.harbor.social/docs/protocol/data-model)
- [Project structure](https://join.harbor.social/docs/developer/project-structure)
- [Live sync](https://join.harbor.social/docs/developer/live-sync)
- [Submitting events](https://join.harbor.social/docs/developer/submitting-events)
