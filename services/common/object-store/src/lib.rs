//! S3-compatible blob store shared by the services. Works against AWS
//! S3, Cloudflare R2, RustFS, and other S3-compatible backends.

use std::error::Error;
use std::fmt::Write;
use std::task::Poll;
use std::time::Duration;
use std::{env, io};

use aws_config::{BehaviorVersion, Region};
use aws_sdk_s3::Client;
use aws_sdk_s3::config::Credentials;
use aws_sdk_s3::config::timeout::TimeoutConfig;
use aws_sdk_s3::error::SdkError;
use aws_sdk_s3::primitives::ByteStream;
use aws_sdk_s3::types::Object;
use futures_util::stream::Stream;
use polycentric_common::models::protos_v2::ContentDigest;

// Types reexported to make the users not have to import the AWS S3 sdk.
pub use aws_sdk_s3::primitives::DateTime;

fn err_chain<E: Error>(e: &E) -> String {
    let mut out = e.to_string();
    let mut src = e.source();
    while let Some(cur) = src {
        let _ = write!(out, ": {cur}");
        src = cur.source();
    }
    out
}

fn sdk_err<E: Error>(e: E) -> io::Error {
    io::Error::other(err_chain(&e))
}

const CONNECT_TIMEOUT: Duration = Duration::from_secs(1);

const OPERATION_TIMEOUT: Duration = Duration::from_secs(5);

/// Write timeout: the default plus a second per MiB.
fn write_timeout(size: usize) -> Duration {
    OPERATION_TIMEOUT + Duration::from_secs((size / (1024 * 1024)) as u64)
}

/// Storage key for a blob in the object store. Layout:
/// `{digest_type}_{hex(digest_value)}`.
pub fn blob_key(digest: &ContentDigest) -> String {
    digest.to_id()
}

/// S3-backed blob store config. When `access_key`/`secret_key` are
/// unset, the AWS SDK's default credential chain is used (shared
/// config, container/EC2 metadata, etc.).
#[derive(Debug, Clone)]
pub struct ObjectStoreConfig {
    pub bucket: String,
    pub region: String,
    pub endpoint: Option<String>,
    /// RustFS and other S3-compatible stores require path-style
    pub force_path_style: bool,
    pub access_key: Option<String>,
    pub secret_key: Option<String>,
    /// Prepended to every blob key (used for CSAM quarantine store). May be empty.
    pub key_prefix: String,
}

impl ObjectStoreConfig {
    pub fn from_env() -> Result<Self, String> {
        let bucket = env::var("HARBOR_CONTENT_BLOB_OS_BUCKET")
            .map_err(|_| "HARBOR_CONTENT_BLOB_OS_BUCKET is required".to_string())?;
        let region =
            env::var("HARBOR_CONTENT_BLOB_OS_REGION").unwrap_or_else(|_| "us-east-1".to_string());
        let endpoint = env::var("HARBOR_CONTENT_BLOB_OS_ENDPOINT").ok();
        let force_path_style = env::var("HARBOR_CONTENT_BLOB_OS_FORCE_PATH_STYLE")
            .map(|v| matches!(v.as_str(), "true" | "1"))
            .unwrap_or(false);
        let access_key = env::var("HARBOR_CONTENT_BLOB_OS_ACCESS_KEY").ok();
        let secret_key = env::var("HARBOR_CONTENT_BLOB_OS_SECRET_KEY").ok();
        Ok(Self {
            bucket,
            region,
            endpoint,
            force_path_style,
            access_key,
            secret_key,
            key_prefix: String::new(),
        })
    }

    /// Creates a separate object store which keeps blobs flagged as CSAM
    /// such that they can be retained for a year after reporting to NCMEC,
    /// as required by US federal law. Uses the same environment variables as
    /// a normal object store, except replacing the
    /// `HARBOR_CONTENT_BLOB_OS_*` prefix with `HARBOR_CSAM_QUARANTINE_OS_*`.
    ///
    /// `HARBOR_CSAM_QUARANTINE_OS_KEY_PREFIX` puts quarantined blobs under a
    /// "folder" by using a key prefix. The prefix should end with `/`. A
    /// prefix is required required when both the quarantine store and the
    /// normal store share a bucket.
    pub fn csam_quarantine_from_env() -> Result<Self, String> {
        let bucket = env::var("HARBOR_CSAM_QUARANTINE_OS_BUCKET")
            .map_err(|_| "HARBOR_CSAM_QUARANTINE_OS_BUCKET is required".to_string())?;
        let default = Self::from_env()?;
        let region =
            env::var("HARBOR_CSAM_QUARANTINE_OS_REGION").unwrap_or_else(|_| default.region.clone());
        let endpoint = env::var("HARBOR_CSAM_QUARANTINE_OS_ENDPOINT")
            .ok()
            .or_else(|| default.endpoint.clone());
        let force_path_style = env::var("HARBOR_CSAM_QUARANTINE_OS_FORCE_PATH_STYLE")
            .map(|v| matches!(v.as_str(), "true" | "1"))
            .unwrap_or(default.force_path_style);
        let access_key = env::var("HARBOR_CSAM_QUARANTINE_OS_ACCESS_KEY")
            .ok()
            .or_else(|| default.access_key.clone());
        let secret_key = env::var("HARBOR_CSAM_QUARANTINE_OS_SECRET_KEY")
            .ok()
            .or_else(|| default.secret_key.clone());
        let key_prefix = env::var("HARBOR_CSAM_QUARANTINE_OS_KEY_PREFIX").unwrap_or_default();
        if !key_prefix.is_empty() && !key_prefix.ends_with('/') {
            return Err("HARBOR_CSAM_QUARANTINE_OS_KEY_PREFIX must end in '/'".to_string());
        }
        let cfg = Self {
            bucket,
            region,
            endpoint,
            force_path_style,
            access_key,
            secret_key,
            key_prefix,
        };
        if cfg.bucket == default.bucket
            && cfg.endpoint == default.endpoint
            && cfg.key_prefix.is_empty()
        {
            return Err(
                "CSAM quarantine store shares keys with the content blob store: set \
                 HARBOR_CSAM_QUARANTINE_OS_KEY_PREFIX or use a different \
                 HARBOR_CSAM_QUARANTINE_OS_BUCKET"
                    .to_string(),
            );
        }
        Ok(cfg)
    }
}

/// S3-backed blob store. Each body is stored under the configured
/// bucket keyed by `{digest_type}_{hex(digest_value)}`.
#[derive(Debug, Clone)]
pub struct ObjectStore {
    client: Client,
    bucket: String,
    key_prefix: String,
}

impl ObjectStore {
    pub async fn new(cfg: ObjectStoreConfig) -> Self {
        let mut loader =
            aws_config::defaults(BehaviorVersion::latest()).region(Region::new(cfg.region));
        if let Some(endpoint) = &cfg.endpoint {
            loader = loader.endpoint_url(endpoint);
        }
        if let (Some(access), Some(secret)) = (cfg.access_key.as_deref(), cfg.secret_key.as_deref())
        {
            loader = loader.credentials_provider(Credentials::new(
                access,
                secret,
                None,
                None,
                "content-blob-os",
            ));
        }
        let aws = loader.load().await;

        let timeout_config = TimeoutConfig::builder()
            .connect_timeout(CONNECT_TIMEOUT)
            .operation_timeout(OPERATION_TIMEOUT)
            .build();
        let s3_cfg = aws_sdk_s3::config::Builder::from(&aws)
            .force_path_style(cfg.force_path_style)
            .timeout_config(timeout_config)
            .build();

        Self {
            client: Client::from_conf(s3_cfg),
            bucket: cfg.bucket,
            key_prefix: cfg.key_prefix,
        }
    }

    fn key(&self, digest: &ContentDigest) -> String {
        format!("{}{}", self.key_prefix, blob_key(digest))
    }

    /// Upload `body` under the digest's key. Re-uploading the same
    /// body overwrites the existing object.
    #[tracing::instrument(name = "object_store.write_blob", skip_all)]
    pub async fn write_blob(&self, digest: &ContentDigest, body: Vec<u8>) -> io::Result<()> {
        let key = self.key(digest);
        let timeout_config = TimeoutConfig::builder()
            .connect_timeout(CONNECT_TIMEOUT)
            .operation_timeout(write_timeout(body.len()))
            .build();
        self.client
            .put_object()
            .bucket(&self.bucket)
            .key(key)
            .body(ByteStream::from(body))
            .customize()
            .config_override(aws_sdk_s3::config::Config::builder().timeout_config(timeout_config))
            .send()
            .await
            .map_err(sdk_err)?;
        Ok(())
    }

    /// Delete a blob by its digest. Deleting an absent blob is a no-op.
    #[tracing::instrument(name = "object_store.delete_blob", skip_all)]
    pub async fn delete_blob(&self, digest: &ContentDigest) -> io::Result<()> {
        let key = self.key(digest);
        self.client
            .delete_object()
            .bucket(&self.bucket)
            .key(key)
            .send()
            .await
            .map_err(sdk_err)?;
        Ok(())
    }

    /// Read a blob body by its digest. Returns `NotFound` when the
    /// object does not exist in the bucket.
    #[tracing::instrument(name = "object_store.read_blob", skip_all)]
    pub async fn read_blob(&self, digest: &ContentDigest) -> io::Result<Vec<u8>> {
        let key = self.key(digest);
        let resp = self
            .client
            .get_object()
            .bucket(&self.bucket)
            .key(key)
            .send()
            .await
            .map_err(|e| match e {
                SdkError::ServiceError(svc) if svc.err().is_no_such_key() => {
                    io::Error::new(io::ErrorKind::NotFound, "blob not found")
                }
                other => sdk_err(other),
            })?;
        let bytes = resp
            .body
            .collect()
            .await
            .map_err(sdk_err)?
            .into_bytes()
            .to_vec();
        Ok(bytes)
    }

    /// List objects in the bucket. Skip any blobs that are in a "subdirectory", meaning a
    /// a prefix followed by a `/`--used for the CSAM quarantine store).
    #[tracing::instrument(name = "object_store.list_objects", skip_all)]
    pub fn list_objects(&self) -> impl Stream<Item = io::Result<Object>> + Unpin {
        let mut stream = self
            .client
            .list_objects_v2()
            .bucket(&self.bucket)
            .prefix(&self.key_prefix)
            .delimiter("/")
            .into_paginator()
            .send();
        let mut page_objects = Vec::new();
        futures_util::stream::poll_fn(move |ctx| {
            loop {
                if let Some(object) = page_objects.pop() {
                    return Poll::Ready(Some(Ok(object)));
                }

                let page = match stream.poll_next(ctx) {
                    Poll::Ready(Some(Ok(page))) => page,
                    Poll::Ready(Some(Err(err))) => return Poll::Ready(Some(Err(sdk_err(err)))),
                    Poll::Ready(None) => return Poll::Ready(None),
                    Poll::Pending => return Poll::Pending,
                };
                page_objects = page.contents.unwrap_or_default();
                page_objects.reverse(); // We pop from the end, so reverse the order.
                // Return the objects on the next iteration.
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blob_key_formats_sha256_digest() {
        let digest = ContentDigest {
            r#type: 1,
            value: vec![0xab, 0xcd, 0xef],
        };
        assert_eq!(blob_key(&digest), "1_abcdef");
    }

    #[test]
    fn blob_key_handles_empty_value() {
        let digest = ContentDigest {
            r#type: 1,
            value: vec![],
        };
        assert_eq!(blob_key(&digest), "1_");
    }

    #[test]
    fn blob_key_includes_full_32_byte_digest() {
        let digest = ContentDigest {
            r#type: 1,
            value: (0u8..32).collect(),
        };
        let key = blob_key(&digest);
        assert!(key.starts_with("1_"));
        assert_eq!(key.len(), 2 + 64);
    }
}
