# Polycentric Server

## Prerequisites

- Rust (edition 2024)
- Docker (for PostgreSQL and RustFS (Object storage))

## Getting Started

### 1. Start PostgreSQL

```sh
# In the root of the repo.
docker compose up -d postgres kafka valkey rustfs
docker compose run --rm --no-deps -T rustfs-init
```

This starts PostgreSQL on port 5432 with user `postgres` and password `testing`.

### 2. Run Migrations

```sh
cd migration
HARBOR_DATABASE_URL=postgres://postgres:testing@localhost:5432 cargo run -- fresh
```

### 3. Setup .env file

```sh
cp .env.example .env
```

### 4. Start the Server

```sh
cargo run -p server
```

The server listens on `0.0.0.0:3000`, multiplexing gRPC (h2c), gRPC-Web,
and plain HTTP routes on the same port.

## Operator Commands

The server binary also carries maintenance commands that run against
`HARBOR_DATABASE_URL` and exit. Each prints what it would change; add `--yes` to
apply it.

```sh
# Delete an identity, or every identity a key has signed events for,
# plus the cache rows, counts, notifications, and now-unreferenced content
# derived from them.
cargo run -p server -- delete-events --identity <hex>
cargo run -p server -- delete-events --public-key <hex> --yes

# Delete content rows no event references any more.
cargo run -p server -- prune-content --yes
```

Blob bodies nothing references any more are removed from the object store when the
`HARBOR_CONTENT_BLOB_OS_*` variables are set, and left in place otherwise. A running server
caches identity heads in memory, so restart it after deleting events.

## Environment Variables

All service variables are read and validated once at startup by
`src/config.rs`. A `.env` file in the working directory is loaded first.

| Variable | Default | Description |
|---|---|---|
| `HARBOR_DATABASE_URL` | `postgres://postgres:testing@localhost:5432` | Postgres connection URL. |
| `HARBOR_DATABASE_MAX_CONNECTIONS` | `100` | Maximum size of the Postgres connection pool. |
| `HARBOR_SERVER_NAME` | `http://localhost:3000` | Canonical URL of this server. Stamped as the source on produced Kafka events. |
| `HARBOR_ALLOW_HOSTS` | `HARBOR_SERVER_NAME` | Hosts clients may address this server as, comma-delimited — the audiences accepted on auth tokens. |
| `HARBOR_CDN_URL` | `http://localhost:3000` | Public URL clients use to fetch blob bodies. Reported by `ServerService.GetInfo`. |
| `HARBOR_SCRAPER_URL` | `http://localhost:8855` | Base URL of the internal scraper service (link-preview metadata and image proxy). |
| `HARBOR_SERVER_IDENTITY_EVENTS_PATH` | _(unset)_ | Path of the events of this server's own identity, as printed by `polycentric-identity export-events`. Its events are stored on startup, and the identity is reported by `ServerService.GetInfo`. Must be set together with the following variable. |
| `HARBOR_SERVER_SIGNING_KEY` | _(unset)_ | Hex-encoded 32-byte ed25519 seed of a signing key that identity authorizes. |
| `HARBOR_MODERATION_IDENTITY` | _(unset)_ | Hex identity string of the trusted moderation service, whose content labels are served along with the ones the server signs with its own identity. |
| `HARBOR_VALKEY_URL` | _(unset)_ | Valkey/Redis URL for live sync (`SubscribeHeads`), e.g. `redis://localhost:6379`. Unset turns live sync off. See `docs/content/developer/live-sync.md`. |

## Common Environment Variables

The shared `services/common` crates read their own variables.

### Object Store Client

| Variable | Default | Description |
|---|---|---|
| `HARBOR_CONTENT_BLOB_OS_BUCKET` | _(required)_ | S3 bucket holding uploaded blob bodies. |
| `HARBOR_CONTENT_BLOB_OS_REGION` | `us-east-1` | Bucket region. |
| `HARBOR_CONTENT_BLOB_OS_ENDPOINT` | _(unset)_ | Custom endpoint for S3-compatible stores; leave unset for AWS S3. |
| `HARBOR_CONTENT_BLOB_OS_FORCE_PATH_STYLE` | `false` | Set `true` for path-style addressing (required by RustFS). |
| `HARBOR_CONTENT_BLOB_OS_ACCESS_KEY` | _(unset)_ | Static credentials; unset uses the AWS SDK default chain. |
| `HARBOR_CONTENT_BLOB_OS_SECRET_KEY` | _(unset)_ | See above. |


### Kafka Client

| Variable | Default | Description |
|---|---|---|
| `HARBOR_KAFKA_BROKERS` | `localhost:9092` | Kafka bootstrap servers. |
| `HARBOR_KAFKA_CLUSTER_ID` | _(unset)_ | Prefix applied to topics and consumer group ids (`{id}.{name}`), so clusters can share a broker. |
| `HARBOR_KAFKA_SECURITY_PROTOCOL` | `PLAINTEXT` | Kafka `security.protocol`. |
| `HARBOR_KAFKA_SASL_MECHANISM` | _(unset)_ | Kafka SASL mechanism, e.g. `SCRAM-SHA-256`. |
| `HARBOR_KAFKA_SASL_USERNAME` | _(unset)_ | Kafka SASL username. |
| `HARBOR_KAFKA_SASL_PASSWORD` | _(unset)_ | Kafka SASL password. |
| `HARBOR_KAFKA_SSL_CA` | _(unset)_ | Kafka CA certificate, inline PEM. |
| `HARBOR_KAFKA_SSL_CERTIFICATE` | _(unset)_ | Kafka client certificate, inline PEM. |
| `HARBOR_KAFKA_SSL_KEY` | _(unset)_ | Kafka client key, inline PEM. |
| `HARBOR_KAFKA_BROKER_ADDRESS_FAMILY` | `any` | Kafka `broker.address.family`. |
| `HARBOR_KAFKA_AUTO_OFFSET_RESET` | `latest` | Consumer `auto.offset.reset` (used by the workers). |

### Telemetry

| Variable | Default | Description |
|---|---|---|
| `RUST_LOG` | `info` | Log filter. |
| `HARBOR_LOG_FORMAT` | _(auto)_ | `json` or `text`; defaults to text on a terminal, JSON otherwise. |
| `HARBOR_METRICS_PORT` | `9464` | Port serving Prometheus `GET /metrics`. |
| `HARBOR_TRACES_URL` | _(unset)_ | OTLP/HTTP collector base URL to export traces to; unset disables export. |
| `HARBOR_SERVICE_NAME` | _(binary name)_ | Service name on exported spans. |

## Running Integration Tests

The integration tests run against a live server, so the server must be running first.

Ensure that your environment uses the expected trusted moderator:

```
HARBOR_MODERATION_IDENTITY=020225a394cac01413ff43527f1644b1772d78d2cea873de1e8ae2f9c3c9f47b
```

```sh
# In one terminal, start the server
cargo run -p server

# In another terminal, run the tests
cargo test -p integration-tests
```

## Project Structure

```
protos/polycentric/v2/ - Protobuf definitions
services/server/
  src/            - Server source code
  entity/         - SeaORM entity models (shared by server and migration)
  migration/      - Database migrations
  tests/          - Integration tests (gRPC client tests)
```
