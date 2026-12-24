//! Tests for the content service (`UploadBlob`) and the `/blob/{digest_id}`
//! HTTP route that serves uploaded bodies.

use polycentric_common::models::protos_v2::media::Media as MediaVariant;

use crate::*;

/// A fresh blob with a random body, so each test uploads a new digest.
fn random_blob() -> (Blob, Vec<u8>) {
    let body = format!("blob-{}", random_string()).into_bytes();
    let digest = content_digest(&body);
    let blob = Blob {
        digest: Some(digest),
        mime_type: "text/plain".to_owned(),
        size: body.len() as i64,
    };
    (blob, body)
}

fn blob_url(digest: &ContentDigest) -> String {
    format!("{}/blob/{}", grpc_addr(), digest.to_id())
}

async fn upload(blob: &Blob, body: &[u8]) -> Result<(), tonic::Status> {
    content_service()
        .await
        .upload_blob(UploadBlobRequest {
            blob: Some(blob.clone()),
            body: body.to_vec(),
        })
        .await
        .map(drop)
}

#[tokio::test]
async fn blob_route_serves_media_inline() {
    let (image, png) = post0();
    assert_blob_response(image.blob.unwrap(), png, "image/png", "inline").await;

    let (video, mp4) = random_video(16);
    assert_blob_response(video.blob.unwrap(), &mp4, "video/mp4", "inline")
        .await;
}

#[tokio::test]
async fn blob_route_downloads_untrusted_types() {
    for mime_type in ["text/html", "image/svg+xml", "text/plain"] {
        let (mut blob, body) = random_blob();
        blob.mime_type = mime_type.to_owned();
        assert_blob_response(
            blob,
            &body,
            "application/octet-stream",
            "attachment",
        )
        .await;
    }
}

async fn assert_blob_response(
    blob: Blob,
    body: &[u8],
    content_type: &str,
    disposition: &str,
) {
    upload(&blob, body).await.expect("upload_blob failed");

    let response = reqwest::get(blob_url(blob.digest.as_ref().unwrap()))
        .await
        .expect("GET /blob failed");
    assert_eq!(response.status(), reqwest::StatusCode::OK);
    let headers = response.headers();
    assert_eq!(headers["content-type"], content_type);
    assert_eq!(headers["content-disposition"], disposition);
    assert_eq!(headers["x-content-type-options"], "nosniff");
    let got = response.bytes().await.expect("failed to read body");
    assert_eq!(got.as_ref(), body);
}

#[tokio::test]
async fn upload_blob_twice_is_idempotent() {
    let (blob, body) = random_blob();
    upload(&blob, &body)
        .await
        .expect("first upload_blob failed");
    upload(&blob, &body)
        .await
        .expect("second upload_blob failed");

    let response = reqwest::get(blob_url(blob.digest.as_ref().unwrap()))
        .await
        .expect("GET /blob failed");
    assert_eq!(response.status(), reqwest::StatusCode::OK);
    let got = response.bytes().await.expect("failed to read body");
    assert_eq!(got.as_ref(), body.as_slice());
}

#[tokio::test]
async fn upload_blob_rejects_mismatched_digest() {
    let (blob, _) = random_blob();
    let (_, other_body) = random_blob();

    let err = upload(&blob, &other_body).await.expect_err(
        "upload_blob accepted a body that does not match its digest",
    );
    assert_eq!(err.code(), tonic::Code::InvalidArgument);

    let response = reqwest::get(blob_url(blob.digest.as_ref().unwrap()))
        .await
        .expect("GET /blob failed");
    assert_eq!(response.status(), reqwest::StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn upload_blob_rejects_size_mismatch() {
    let (mut blob, body) = random_blob();
    blob.size += 1;

    let err = upload(&blob, &body).await.expect_err(
        "upload_blob accepted a blob whose size does not match its body",
    );
    assert_eq!(err.code(), tonic::Code::InvalidArgument);
    assert_eq!(
        err.message(),
        "upload_blob: declared size 26 does not match body length 25"
    );
}

#[tokio::test]
async fn upload_blob_validation_blob_too_large() {
    let (mut blob, body) = random_blob();
    blob.size += (100 * 1024 * 1024) + 1;

    let err = upload(&blob, &body).await.unwrap_err();
    assert_eq!(err.code(), tonic::Code::InvalidArgument);
    assert_eq!(
        err.message(),
        "upload_blob: blob is invalid: size is too large (104857626), maximum is 104857600"
    );
}

#[tokio::test]
async fn upload_blob_validation_blob_digest_missing() {
    let (mut blob, body) = random_blob();
    blob.digest = None;

    let err = upload(&blob, &body).await.unwrap_err();
    assert_eq!(err.code(), tonic::Code::InvalidArgument);
    assert_eq!(
        err.message(),
        "upload_blob: blob is invalid: digest is missing",
    );
}

#[tokio::test]
async fn upload_blob_validation_blob_digest_invalid() {
    let (mut blob, body) = random_blob();
    blob.digest.as_mut().unwrap().r#type = 999;

    let err = upload(&blob, &body).await.unwrap_err();
    assert_eq!(err.code(), tonic::Code::InvalidArgument);
    assert_eq!(
        err.message(),
        "upload_blob: blob is invalid: digest type is invalid",
    );
}

#[tokio::test]
async fn upload_blob_validation_blob_mime_type_too_large() {
    let (mut blob, body) = random_blob();
    blob.mime_type = "m".repeat(51);

    let err = upload(&blob, &body).await.unwrap_err();
    assert_eq!(err.code(), tonic::Code::InvalidArgument);
    assert_eq!(
        err.message(),
        "upload_blob: blob is invalid: mime type is too long (51), maximum is 50",
    );
}

#[tokio::test]
async fn unknown_blob_is_not_found() {
    let (blob, _) = random_blob();

    let response = reqwest::get(blob_url(blob.digest.as_ref().unwrap()))
        .await
        .expect("GET /blob failed");
    assert_eq!(response.status(), reqwest::StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn malformed_blob_id_is_bad_request() {
    let response = reqwest::get(format!("{}/blob/not-a-digest", grpc_addr()))
        .await
        .expect("GET /blob failed");
    assert_eq!(response.status(), reqwest::StatusCode::BAD_REQUEST);
}

const PROFILE_NAME: &str = "blob uploader";

#[tokio::test]
async fn profile_update_avatar() {
    let (avatar_image, avatar) = avatar();
    let avatar_blob = avatar_image.blob.clone().unwrap();

    let mut client = TestClient::new().await;
    let profile_update = ProfileUpdate {
        name: Some(PROFILE_NAME.to_owned()),
        avatar: Some(ImageSet {
            images: vec![avatar_image],
        }),
        banner: None,
        description: None,
        alias: None,
    };
    client.profile_update(profile_update, current_timestamp());
    client.submit_events().await;

    test_blob_upload(&avatar_blob, avatar).await;
}

#[tokio::test]
async fn profile_update_banner() {
    let (banner_image, banner) = banner();
    let banner_blob = banner_image.blob.clone().unwrap();

    let mut client = TestClient::new().await;
    let profile_update = ProfileUpdate {
        name: Some(PROFILE_NAME.to_owned()),
        avatar: None,
        banner: Some(ImageSet {
            images: vec![banner_image],
        }),
        description: None,
        alias: None,
    };
    client.profile_update(profile_update, current_timestamp());
    client.submit_events().await;

    test_blob_upload(&banner_blob, banner).await;
}

#[tokio::test]
async fn profile_update_avatar_and_banner() {
    let (avatar_image, avatar) = avatar();
    let avatar_blob = avatar_image.blob.clone().unwrap();
    let (banner_image, banner) = banner();
    let banner_blob = banner_image.blob.clone().unwrap();

    let mut client = TestClient::new().await;
    let profile_update = ProfileUpdate {
        name: Some(PROFILE_NAME.to_owned()),
        avatar: Some(ImageSet {
            images: vec![avatar_image],
        }),
        banner: Some(ImageSet {
            images: vec![banner_image],
        }),
        description: None,
        alias: None,
    };
    client.profile_update(profile_update, current_timestamp());
    client.submit_events().await;

    test_blob_upload(&avatar_blob, avatar).await;
    test_blob_upload(&banner_blob, banner).await;
}

#[tokio::test]
async fn post_with_one_image() {
    let (post_image, post_image_bytes) = post0();
    let post_image_blob = post_image.blob.clone().unwrap();

    let mut client = TestClient::new().await;
    let post = Post {
        text: "Hello, World!".to_owned(),
        media: vec![media_image_set(vec![post_image])],
        ..Default::default()
    };
    client.post(post, current_timestamp());
    client.submit_events().await;

    test_blob_upload(&post_image_blob, post_image_bytes).await;
}

#[tokio::test]
async fn post_with_three_images() {
    let (post_image0, post_image_bytes0) = post0();
    let post_image_blob0 = post_image0.blob.clone().unwrap();
    let (post_image1, post_image_bytes1) = post1();
    let post_image_blob1 = post_image1.blob.clone().unwrap();
    let (post_image2, post_image_bytes2) = post2();
    let post_image_blob2 = post_image2.blob.clone().unwrap();

    let mut client = TestClient::new().await;
    let post = Post {
        text: "Hello, World!".to_owned(),
        media: vec![
            media_image_set(vec![post_image0, post_image1]),
            media_image_set(vec![post_image2]),
        ],
        ..Default::default()
    };
    client.post(post, current_timestamp());
    client.submit_events().await;

    test_blob_upload(&post_image_blob0, post_image_bytes0).await;
    test_blob_upload(&post_image_blob1, post_image_bytes1).await;
    test_blob_upload(&post_image_blob2, post_image_bytes2).await;
}

#[tokio::test]
async fn verification_claim_with_one_image() {
    let (verification_image, verification_image_bytes) = verification0();
    let verification_image_blob = verification_image.blob.clone().unwrap();

    let mut client = TestClient::new().await;
    let mut claim = github_verification_claim("test");
    claim.media = vec![media_image_set(vec![verification_image])];
    client.verification_claim(claim, current_timestamp());
    client.submit_events().await;

    test_blob_upload(&verification_image_blob, verification_image_bytes).await;
}

#[tokio::test]
async fn verification_claim_with_three_images() {
    let (verification_image0, verification_image_bytes0) = verification0();
    let verification_image_blob0 = verification_image0.blob.clone().unwrap();
    let (verification_image1, verification_image_bytes1) = verification1();
    let verification_image_blob1 = verification_image1.blob.clone().unwrap();
    let (verification_image2, verification_image_bytes2) = verification2();
    let verification_image_blob2 = verification_image2.blob.clone().unwrap();

    let mut client = TestClient::new().await;
    let mut claim = github_verification_claim("test");
    claim.media = vec![
        media_image_set(vec![verification_image0, verification_image1]),
        media_image_set(vec![verification_image2]),
    ];
    client.verification_claim(claim, current_timestamp());
    client.submit_events().await;

    test_blob_upload(&verification_image_blob0, verification_image_bytes0)
        .await;
    test_blob_upload(&verification_image_blob1, verification_image_bytes1)
        .await;
    test_blob_upload(&verification_image_blob2, verification_image_bytes2)
        .await;
}

#[tokio::test]
async fn post_with_video() {
    let (thumbnail, thumbnail_bytes) = random_image();
    // Larger than gRPC's default maximum message size of 4 MB.
    let (mut video, video_bytes) = random_video(5 * 1024 * 1024);
    video.thumbnails = Some(ImageSet {
        images: vec![thumbnail.clone()],
    });
    let blobs = vec![
        (thumbnail.blob.unwrap(), thumbnail_bytes),
        (video.blob.clone().unwrap(), video_bytes),
    ];
    let media = MediaVariant::VideoSet(VideoSet {
        videos: vec![video],
    });

    test_post_with_media(media, blobs).await;
}

#[tokio::test]
async fn post_with_animated_image() {
    let (image, image_bytes) = random_image();
    let (thumbnail, thumbnail_bytes) = random_image();
    let (mut video, video_bytes) = random_video(16);
    video.thumbnails = Some(ImageSet {
        images: vec![thumbnail.clone()],
    });
    let blobs = vec![
        (image.blob.clone().unwrap(), image_bytes),
        (thumbnail.blob.unwrap(), thumbnail_bytes),
        (video.blob.clone().unwrap(), video_bytes),
    ];
    let media = MediaVariant::AnimatedImageSet(AnimatedImageSet {
        images: vec![AnimatedImage {
            image: Some(image),
            transcoded: Some(video),
        }],
    });

    test_post_with_media(media, blobs).await;
}

#[tokio::test]
async fn post_with_link_thumbnails() {
    let (small, small_bytes) = random_image();
    let (large, large_bytes) = random_image();
    let blobs = vec![
        (small.blob.clone().unwrap(), small_bytes),
        (large.blob.clone().unwrap(), large_bytes),
    ];
    let post = Post {
        text: "Hello, link!".to_owned(),
        links: vec![Link {
            title: "Harbor".to_owned(),
            url: "https://harbor.social".to_owned(),
            image: Some("https://harbor.social/preview.jpg".to_owned()),
            thumbnails: Some(ImageSet {
                images: vec![small, large],
            }),
            ..Default::default()
        }],
        ..Default::default()
    };

    test_post_with_blobs(post, blobs).await;
}

async fn test_post_with_media(
    media: MediaVariant,
    blobs: Vec<(Blob, Vec<u8>)>,
) {
    let post = Post {
        text: "Hello, media!".to_owned(),
        media: vec![Media { media: Some(media) }],
        ..Default::default()
    };
    test_post_with_blobs(post, blobs).await;
}

async fn test_post_with_blobs(post: Post, blobs: Vec<(Blob, Vec<u8>)>) {
    let mut client = TestClient::new().await;
    client.post(post, current_timestamp());
    let event_bundles = client.take_pending_events();
    let request = client.request_with_auth(PutEventsRequest { event_bundles });
    let response = client
        .event_sync_client()
        .put_events(request)
        .await
        .unwrap()
        .into_inner();
    assert!(response.errors.is_empty(), "{response:?}");
    assert!(response.warnings.is_empty(), "{response:?}");

    for (blob, bytes) in &blobs {
        assert!(response.requested_blobs.contains(blob), "{response:?}");
        test_blob_upload(blob, bytes).await;
    }

    // Prune, the unused blob shows it ran.
    let (unused_blob, unused_bytes) = random_blob();
    upload(&unused_blob, &unused_bytes)
        .await
        .expect("failed to upload blob");
    crate::banning::prune_blob(vec![unused_blob]).await;

    for (blob, bytes) in &blobs {
        let got = get_blob(blob).await.expect("blob is pruned");
        assert_eq!(&got, bytes);
    }
}

#[tokio::test]
async fn upload_blob_again_after_prune() {
    let (image, bytes) = random_image();
    let blob = image.blob.clone().unwrap();

    // Unused, so it's pruned.
    upload(&blob, &bytes).await.expect("failed to upload blob");
    crate::banning::prune_blob(vec![blob.clone()]).await;

    // Now used, so it must be stored again.
    let mut client = TestClient::new().await;
    let media = MediaVariant::ImageSet(ImageSet {
        images: vec![image],
    });
    let post = Post {
        text: "Hello, again!".to_owned(),
        media: vec![Media { media: Some(media) }],
        ..Default::default()
    };
    client.post(post, current_timestamp());
    client.submit_events().await;

    test_blob_upload(&blob, &bytes).await;
}

#[tokio::test]
async fn upload_blob_rejects_non_h264_video() {
    let (mut video, mut bytes) = random_video(16);
    // The last one, the first is the brand in the `ftyp` box.
    let codec = bytes
        .windows(4)
        .rposition(|window| window == b"avc1".as_slice())
        .expect("missing codec");
    bytes[codec..codec + 4].copy_from_slice(b"hvc1");
    let blob = video.blob.as_mut().unwrap();
    blob.digest = Some(content_digest(&bytes));

    let err = upload(blob, &bytes).await.unwrap_err();
    assert_eq!(err.code(), tonic::Code::InvalidArgument);
    assert_eq!(
        err.message(),
        "upload_blob: video is invalid: unsupported video codec \"hvc1\", only H.264 is supported",
    );
}

/// Minimal (unplayable) H.264 MP4 with `size` bytes of random media data.
pub(crate) fn random_video(size: usize) -> (Video, Vec<u8>) {
    fn mp4_box(r#type: &[u8; 4], body: &[u8]) -> Vec<u8> {
        let mut out = ((body.len() + 8) as u32).to_be_bytes().to_vec();
        out.extend_from_slice(r#type);
        out.extend_from_slice(body);
        out
    }

    fn full_box(r#type: &[u8; 4], body: &[u8]) -> Vec<u8> {
        mp4_box(r#type, &[&[0u8; 4][..], body].concat())
    }

    let hdlr =
        full_box(b"hdlr", &[&[0u8; 4][..], b"vide", &[0u8; 12]].concat());
    let stsd =
        [&1u32.to_be_bytes()[..], &mp4_box(b"avc1", &[0u8; 78])].concat();
    let stbl = mp4_box(b"stbl", &full_box(b"stsd", &stsd));
    let minf = mp4_box(b"minf", &stbl);
    let trak = mp4_box(b"trak", &mp4_box(b"mdia", &[hdlr, minf].concat()));

    let mut rng = rand::rng();
    let data: Vec<u8> =
        StandardUniform.sample_iter(&mut rng).take(size).collect();
    let bytes = [
        mp4_box(b"ftyp", b"isom\0\0\0\0isomavc1"),
        mp4_box(b"moov", &trak),
        mp4_box(b"mdat", &data),
    ]
    .concat();

    let video = Video {
        blob: Some(Blob {
            digest: Some(content_digest(&bytes)),
            mime_type: "video/mp4".to_owned(),
            size: bytes.len() as _,
        }),
        thumbnails: None,
        duration_ms: 1500,
        width: 32,
        height: 32,
    };
    (video, bytes)
}

macro_rules! image_fn {
    ( $( $vis: vis $name: ident . $ext: ident: $width: expr, $height: expr $(;)* )+ ) => {
        $(
        $vis fn $name() -> (Image, &'static [u8]) {
            const BYTES: &[u8] = include_bytes!(concat!("../images/", stringify!($name), ".", stringify!($ext)));
            let image = Image {
                blob: Some(Blob {
                    digest: Some(content_digest(BYTES)),
                    mime_type: image_fn!(_mime_type $ext).to_owned(),
                    size: BYTES.len() as _,
                }),
                width: $width,
                height: $height,
            };
            (image, BYTES)
        }
        )+
    };
    (_mime_type png) => { "image/png" };
    (_mime_type jpg) => { "image/jpeg" };
    (_mime_type svg) => { "image/svg+xml" };
}

image_fn!(
    avatar.jpg: 100, 100;
    banner.svg: 100, 100;
    post0.png: 100, 100;
    post1.png: 100, 100;
    post2.png: 100, 100;
    verification0.png: 100, 100;
    verification1.png: 100, 100;
    verification2.png: 100, 100;
);

/// NOTE: image data is invalid.
pub(crate) fn random_image() -> (Image, Vec<u8>) {
    let bytes = crate::random_blob();
    let image = Image {
        blob: Some(Blob {
            digest: Some(content_digest(&bytes)),
            mime_type: "image/svg+xml".to_owned(),
            size: bytes.len() as _,
        }),
        width: 32,
        height: 32,
    };
    (image, bytes)
}

pub(crate) async fn test_blob_upload(blob: &Blob, bytes: &[u8]) {
    upload(blob, bytes).await.expect("failed to upload blob");
    let got = get_blob(&blob).await.expect("blob is missing");
    assert_eq!(got, bytes);
}

pub(crate) async fn get_blob(blob: &Blob) -> Option<Vec<u8>> {
    let response = reqwest::get(blob_url(blob.digest.as_ref().unwrap()))
        .await
        .expect("failed to get blob");
    if response.status() != reqwest::StatusCode::OK {
        return None;
    }
    Some(
        response
            .bytes()
            .await
            .expect("failed to read blob")
            .to_vec(),
    )
}
