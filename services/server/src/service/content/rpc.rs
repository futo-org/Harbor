//! gRPC `ContentService` impl. Each method delegates to a dedicated
//! handler under `content/rpc/`.

use std::sync::Arc;

use polycentric_common::models::blob;
use tonic::{Request, Response, Status};

use crate::service::content::content_filestore::ContentFilestore;
use crate::service::context::ServiceContext;
use crate::service::proto::content_service_server::{
    ContentService, ContentServiceServer,
};
use crate::service::proto::{
    SyncContentRequest, SyncContentResponse, UploadBlobRequest,
    UploadBlobResponse, UrlInfoRequest, UrlInfoResponse,
};

pub mod sync_content;
pub mod upload_blob;
pub mod url_info;

/// Largest blob plus room for the `Blob` describing it.
const MAX_UPLOAD_BLOB_REQUEST_SIZE: usize = blob::MAX_SIZE as usize + 1024;

pub struct ContentServiceImpl {
    ctx: Arc<ServiceContext>,
    filestore: ContentFilestore,
}

#[tonic::async_trait]
impl ContentService for ContentServiceImpl {
    async fn sync_content(
        &self,
        request: Request<SyncContentRequest>,
    ) -> Result<Response<SyncContentResponse>, Status> {
        Ok(Response::new(
            sync_content::handle(&self.filestore, request.into_inner()).await?,
        ))
    }

    async fn upload_blob(
        &self,
        request: Request<UploadBlobRequest>,
    ) -> Result<Response<UploadBlobResponse>, Status> {
        let ctx = self.ctx.public_rw(&request).await?;
        Ok(Response::new(
            upload_blob::handle(ctx, &self.filestore, request.into_inner())
                .await?,
        ))
    }

    async fn url_info(
        &self,
        request: Request<UrlInfoRequest>,
    ) -> Result<Response<UrlInfoResponse>, Status> {
        Ok(Response::new(
            url_info::handle(&self.ctx, request.into_inner()).await?,
        ))
    }
}

pub fn build_content_service(
    ctx: Arc<ServiceContext>,
    filestore: ContentFilestore,
) -> ContentServiceServer<ContentServiceImpl> {
    ContentServiceServer::new(ContentServiceImpl { ctx, filestore })
        // The default of 4 MB is too small for videos.
        .max_decoding_message_size(MAX_UPLOAD_BLOB_REQUEST_SIZE)
}
