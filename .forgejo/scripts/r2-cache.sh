#!/usr/bin/env bash
# Restore or save workspace paths as a tarball in the R2 cache bucket
# (cache/<scope>/<key>.tar.zst), immutable per key unless under 1 MiB. No-op
# without SCCACHE_R2_*.
#
# Caches are split by trust: runs on develop and tags write the trusted
# scope, everything else (pull requests) the pr scope. A PR restores the
# trusted entry first and its own scope's after it, and never writes where
# the trusted runs read, so what a PR built cannot end up in a release.
#
# Usage: r2-cache.sh restore|save <key> <path>...
#        R2_CACHE_LATEST=<key>: on a trusted save that uploads, also write the
#        tarball to that mutable key (the fallback rust-env restores).
#        r2-cache.sh scope    (prints trusted or pr)
set -euo pipefail

scope() {
  case "${GITHUB_REF:-}" in
    refs/heads/develop | refs/tags/*) echo trusted ;;
    *) echo pr ;;
  esac
}

mode=$1
if [ "$mode" = scope ]; then
  scope
  exit 0
fi
key=$2
shift 2

if [ -z "${SCCACHE_R2_BUCKET:-}" ]; then
  echo "r2-cache: no bucket configured"
  exit 0
fi
scope=$(scope)
base="$SCCACHE_R2_ENDPOINT/$SCCACHE_R2_BUCKET/cache"
# Credentials in a file, not on curl's command line.
auth=$(mktemp)
printf 'user = "%s:%s"\n' "$SCCACHE_R2_ACCESS_KEY_ID" "$SCCACHE_R2_SECRET_ACCESS_KEY" > "$auth"
sign=(--aws-sigv4 aws:amz:auto:s3 --config "$auth")
# S3 needs the payload hash header; the image's curl 7.88 does not add it.
empty=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
tarball=$(mktemp)
body=$(mktemp)
trap 'rm -f "$tarball" "$body" "$auth"' EXIT
cd "$GITHUB_WORKSPACE"

# request <object> <curl args...>: prints the status (000 on a transport
# error) and keeps the response in $body. Abort on a stalled transfer (under
# 100 KB/s for 30s), or a download that takes more than 5 minutes.
request() {
  local object=$1 status
  shift
  if status=$(curl -sS --connect-timeout 15 --speed-limit 102400 --speed-time 30 --max-time 300 \
    "${sign[@]}" -o "$body" -w '%{http_code}' "$@" "$base/$object.tar.zst"); then
    echo "$status"
  else
    echo 000
  fi
}

report() {
  echo "r2-cache: $1 $2 for $3" >&2
  head -c 1000 "$body" >&2
  echo >&2
}

# size <object>: the stored size in bytes, 0 when there is none.
size() {
  local status
  status=$(request "$1" -I -H "x-amz-content-sha256: $empty")
  case "$status" in
    200) tr -d '\r' < "$body" | awk 'tolower($1) == "content-length:" { print $2; found = 1 } END { if (!found) print 0 }' ;;
    404) echo 0 ;;
    *)
      report HEAD "$status" "$1"
      return 1
      ;;
  esac
}

case "$mode" in
  restore)
    candidates=("trusted/$key")
    [ "$scope" = trusted ] || candidates+=("$scope/$key")
    for object in "${candidates[@]}"; do
      status=$(request "$object" -H "x-amz-content-sha256: $empty")
      case "$status" in
        200)
          zstd -dc "$body" | tar x
          echo "r2-cache: restored $object ($(du -h "$body" | cut -f1))"
          exit 0
          ;;
        404) ;;
        *) report GET "$status" "$object" ;;
      esac
    done
    echo "r2-cache: no entry for $key"
    ;;
  save)
    object="$scope/$key"
    # A job cancelled before it built anything once saved a near-empty
    # tarball, which every later run restored. Replace those.
    if [ "$scope" != trusted ] && [ "$(size "trusted/$key")" -ge 1048576 ]; then
      echo "r2-cache: trusted/$key exists"
      exit 0
    fi
    existing=$(size "$object") || exit 1
    if [ "$existing" -ge 1048576 ]; then
      echo "r2-cache: $object exists"
      exit 0
    fi
    [ "$existing" -eq 0 ] || echo "r2-cache: replacing $object ($existing bytes)"
    tar c --ignore-failed-read "$@" | zstd -T0 -q -f -o "$tarball"
    sha=$(sha256sum "$tarball" | cut -d' ' -f1)
    status=$(request "$object" -T "$tarball" -H "content-type: application/zstd" -H "x-amz-content-sha256: $sha")
    if [ "$status" != 200 ]; then
      report PUT "$status" "$object"
      exit 1
    fi
    echo "r2-cache: saved $object ($(du -h "$tarball" | cut -f1))"
    if [ "$scope" = trusted ] && [ -n "${R2_CACHE_LATEST:-}" ]; then
      object="trusted/$R2_CACHE_LATEST"
      status=$(request "$object" -T "$tarball" -H "content-type: application/zstd" -H "x-amz-content-sha256: $sha")
      if [ "$status" != 200 ]; then
        report PUT "$status" "$object"
        exit 1
      fi
      echo "r2-cache: saved $object"
    fi
    ;;
  *)
    echo "r2-cache: mode must be restore, save or scope" >&2
    exit 2
    ;;
esac
