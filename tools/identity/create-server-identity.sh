#!/usr/bin/env bash
#
# Creates the server's own identity for local development: writes its events
# to a file compose or Tilt mounts into the server, and its signing key into
# the env file. Run it before starting the server. Running it again keeps the
# identity, and its name.
#
# The identity's keys, rotation key included, stay in
# deploy/local/identity/store.
#
# Env:
#   ENV_FILE            env file to write (default: .env)
#   EVENTS_FILE         events file to write (default: the one compose mounts,
#                       deploy/local/identity/events/server.events)
#   IDENTITY_NAME       profile name of a new identity (default: Local Harbor
#                       server)
#   IDENTITY_TOOL       polycentric-identity command (default: cargo run, or
#                       the server image where there is no cargo)
set -euo pipefail

cd "$(dirname "$0")/../.."

ENV_FILE="${ENV_FILE:-.env}"
DIR=deploy/local/identity
EVENTS_FILE="${EVENTS_FILE:-$DIR/events/server.events}"

if [ -z "${IDENTITY_TOOL:-}" ]; then
  if command -v cargo >/dev/null; then
    IDENTITY_TOOL="cargo run -q -p polycentric-identity --"
  else
    IDENTITY_TOOL="docker compose run --rm --no-deps -T --user $(id -u):$(id -g) -v ./$DIR:/app/$DIR server /app/polycentric-identity"
  fi
fi

identity_tool() {
  $IDENTITY_TOOL --dir "$DIR/store" "$@"
}

if ! identity_tool show >/dev/null 2>&1; then
  echo "==> Creating the server identity"
  identity_tool create
  identity_tool add-signing-key
  identity_tool set-name "${IDENTITY_NAME:-Local Harbor server}"
fi

SUMMARY=$(identity_tool show)
SIGNING_PUBLIC=$(awk '/^Signing keys/{found=1; next} found && NF==1 {print $1; exit}' <<<"$SUMMARY")
if [ -z "$SIGNING_PUBLIC" ]; then
  echo "ERROR: could not read the signing key from:" >&2
  echo "$SUMMARY" >&2
  exit 1
fi
SIGNING_SEED=$(identity_tool private-key "$SIGNING_PUBLIC")
identity_tool export-events >"$EVENTS_FILE"

touch "$ENV_FILE"
{
  grep -v -E '^HARBOR_SERVER_(IDENTITY_EVENTS_PATH|SIGNING_KEY)=' "$ENV_FILE" || true
  # Where compose and Tilt mount the events file.
  echo "HARBOR_SERVER_IDENTITY_EVENTS_PATH=/identity/server.events"
  echo "HARBOR_SERVER_SIGNING_KEY=$SIGNING_SEED"
} >"$ENV_FILE.new"
mv "$ENV_FILE.new" "$ENV_FILE"

echo "==> Wrote the events to $EVENTS_FILE and the signing key to $ENV_FILE"
awk '/^Identity: /' <<<"$SUMMARY"
