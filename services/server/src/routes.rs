use axum::{
    Router,
    body::Body,
    extract::{Path, Query, State},
    http::{Method, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use http_body_util::Limited;
use sea_orm::DatabaseConnection;
use std::collections::HashMap;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tracing::Instrument;

use crate::db::DbConn;
use crate::grpc::reflection_ui::reflection_ui;
use crate::service::content::content_filestore::ContentFilestore;
use crate::service::content::content_repository as ContentRepository;
use crate::service::proto::ContentDigest;
use crate::util::{http_client, scraper};

#[derive(Clone)]
struct AppState {
    ro_db: DatabaseConnection,
    filestore: ContentFilestore,
}

const CACHE_CONTROL: &str = "public, max-age=604800, stale-while-revalidate=604800, stale-if-error=604800";
const MAX_IMAGE_BYTES: usize = 10 * 1024 * 1024;

/// Routes defined here for the polycentric server
pub fn build_routes(
    db: DatabaseConnection,
    ro_db: DatabaseConnection,
    filestore: ContentFilestore,
) -> Router {
    _ = db; // Currently unused.
    let state = AppState { ro_db, filestore };

    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::any())
        .allow_methods([Method::GET, Method::OPTIONS])
        .max_age(std::time::Duration::from_secs(86400));

    Router::new()
        .route("/", get(|| async { "Hello, World!" }))
        .route("/status", get(|| async { "OK." }))
        .route("/version", get(get_version))
        .route("/docs", get(reflection_ui))
        .route("/blob/{digest_id}", get(get_blob))
        .route("/image_proxy", get(image_proxy))
        .with_state(state)
        .layer(cors)
}

async fn get_version() -> Result<String, StatusCode> {
    crate::config::get()
        .commit
        .clone()
        .ok_or(StatusCode::NOT_FOUND)
}

/// Serve a blob body by its content digest. `digest_id` is encoded as
/// `{digest_type}_{hex(digest_value)}`, e.g. `1_<64 hex chars>` for
/// SHA256. This matches the on-disk key format.
async fn get_blob(
    State(state): State<AppState>,
    Path(digest_id): Path<String>,
) -> Result<Response, StatusCode> {
    let digest =
        ContentDigest::from_id(&digest_id).ok_or(StatusCode::BAD_REQUEST)?;

    let mut db = DbConn::from_pool(&state.ro_db)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let row = ContentRepository::Query::find_blob_by_digest(
        &mut db,
        digest.r#type as i16,
        &digest.value,
    )
    .await
    .map_err(|e| {
        tracing::error!(error = %e, "get_blob db error");
        StatusCode::INTERNAL_SERVER_ERROR
    })?
    .ok_or(StatusCode::NOT_FOUND)?;
    drop(db);

    let body = state.filestore.read_blob(&digest).await.map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            StatusCode::NOT_FOUND
        } else {
            tracing::error!(error = %e, "get_blob filestore error");
            StatusCode::INTERNAL_SERVER_ERROR
        }
    })?;

    Ok((
        [
            (header::CONTENT_TYPE, row.mime_type),
            (header::CACHE_CONTROL, CACHE_CONTROL.to_string()),
        ],
        body,
    )
        .into_response())
}

async fn image_proxy(
    Query(params): Query<HashMap<String, String>>,
) -> Result<Response, StatusCode> {
    let url = params.get("url").ok_or(StatusCode::BAD_REQUEST)?;

    // Keep untrusted URLs behind the scraper's SSRF protections. Proxying also
    // hides readers' IPs from image hosts and avoids mixed-content and CORS issues.
    let resp = http_client::client()
        .get(scraper::image_url())
        .query(&[("url", url.as_str())])
        .headers(http_client::trace_headers())
        .send()
        .instrument(tracing::info_span!(
            "scraper.image",
            otel.kind = "client",
            http.request.method = "GET",
        ))
        .await
        .map_err(|_| StatusCode::BAD_GATEWAY)?;

    build_image_response(resp)
}

fn build_image_response(
    resp: reqwest::Response,
) -> Result<Response, StatusCode> {
    if !resp.status().is_success()
        || resp
            .content_length()
            .is_some_and(|len| len > MAX_IMAGE_BYTES as u64)
    {
        return Err(StatusCode::BAD_GATEWAY);
    }

    let content_type = resp
        .headers()
        .get(header::CONTENT_TYPE)
        .filter(|value| value.as_bytes().starts_with(b"image/"))
        .ok_or(StatusCode::BAD_GATEWAY)?
        .clone();

    let body = Body::from_stream(resp.bytes_stream());

    Ok((
        [
            (header::CONTENT_TYPE, content_type),
            (
                header::CACHE_CONTROL,
                header::HeaderValue::from_static(CACHE_CONTROL),
            ),
        ],
        Body::new(Limited::new(body, MAX_IMAGE_BYTES)),
    )
        .into_response())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Bytes;
    use http_body_util::BodyExt;
    use tokio::sync::mpsc::{Sender, channel};
    use tokio_stream::wrappers::ReceiverStream;

    #[tokio::test]
    async fn streams_images_and_cancels_on_disconnect() {
        let (sender, response) = create_stream();
        let response = build_image_response(response).unwrap();
        assert_eq!(response.headers()[header::CONTENT_TYPE], "image/png");
        assert_eq!(response.headers()[header::CACHE_CONTROL], CACHE_CONTROL);

        let mut body = response.into_body();
        sender.send(Ok(Bytes::from_static(b"first"))).await.unwrap();
        let chunk = body.frame().await.unwrap().unwrap().into_data().unwrap();
        assert_eq!(chunk, "first");
        drop(body);
        assert!(sender.is_closed());
    }

    #[tokio::test]
    async fn stops_an_unknown_length_image_after_ten_mib() {
        let (sender, response) = create_stream();
        let mut body = build_image_response(response).unwrap().into_body();
        let chunk = Bytes::from(vec![0; MAX_IMAGE_BYTES / 2]);
        for _ in 0..2 {
            sender.send(Ok(chunk.clone())).await.unwrap();
            assert!(body.frame().await.unwrap().is_ok());
        }
        sender.send(Ok(Bytes::from_static(b"x"))).await.unwrap();
        assert!(body.frame().await.unwrap().is_err());
    }

    fn create_stream() -> (Sender<std::io::Result<Bytes>>, reqwest::Response) {
        let (sender, receiver) = channel(1);
        let body = reqwest::Body::wrap_stream(ReceiverStream::new(receiver));
        let response = http::Response::builder()
            .header(header::CONTENT_TYPE, "image/png")
            .body(body)
            .unwrap();
        (sender, response.into())
    }
}
