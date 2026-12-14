//! Scanning videos and animated images for moderation, using ffmpeg/ffprobe.
//! We take frames at random points on the video timeline, encode them to
//! JPEG, and send them to either PhotoDNA/Azure

use common_object_store::ObjectStore;
use polycentric_common::models::protos_v2::Blob;
use std::{fmt, io, ops::ControlFlow, process::Stdio, time::Duration};
use tokio::{fs, process::Command, time::timeout};

/// Max frames sampled per video or animated image blob
pub const MAX_FRAMES_PER_VIDEO: usize = 2;
/// Max size we will decode for animated images or videos
pub const MAX_SOURCE_BYTES: usize = 256 * 1024 * 1024;
/// Timeout for sampling from a video (using ffmpeg subprocess)
pub const FFMPEG_TIMEOUT: Duration = Duration::from_secs(30);
/// MIME type of the sampled frames that we send to PhotoDNA/Azure
pub const FRAME_MIME: &str = "image/jpeg";
/// Allowed input formats into ffmpeg
const INPUT_FORMATS: &str = "mp4,gif";

/// We limit the number of requests we send to PhotoDNA/Azure, which we call our
/// "budget". The budget needs to be split between images and video frames.
#[derive(Debug, PartialEq, Eq)]
pub struct Budget {
    pub images: usize,
    /// Number of frames to sample from each video, in order.
    pub frames: Vec<usize>,
}

/// Split `total` budget across `images` and `videos`.
/// Images are reserved first, and remainder is divided between the videos.
pub fn budget(total: usize, images: usize, videos: usize) -> Budget {
    let images = images.min(total);
    let remaining = total - images;
    let (base, remainder) = match videos {
        0 => (0, 0),
        n => (remaining / n, remaining % n),
    };
    let frames = (0..videos)
        .map(|i| (base + usize::from(i < remainder)).min(MAX_FRAMES_PER_VIDEO))
        .collect();
    Budget { images, frames }
}

/// "Scanning" is the process of sending an image/frame to PhotoDNA/Azure.
#[derive(Debug)]
pub enum ScanError<E> {
    /// Blob is larger than [`MAX_SOURCE_BYTES`]
    TooLarge(u64),
    /// Blob has no digest, or could not be read from the object store.
    Fetch(io::Error),
    /// ffmpeg/ffprobe could not decode any frame.
    Decode(io::Error),
    /// Scan function failed
    Scan(E),
}

impl<E: fmt::Display> fmt::Display for ScanError<E> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::TooLarge(size) => write!(f, "video too large to sample ({size} bytes)"),
            Self::Fetch(e) => write!(f, "failed to fetch video: {e}"),
            Self::Decode(e) => write!(f, "failed to decode video: {e}"),
            Self::Scan(e) => write!(f, "scan failed: {e}"),
        }
    }
}

/// Fetch a video or animated image blob, sample a number of frames at random
/// points on the video timeline, and pass each to the `scan` closure. Returns a
/// [`ControlFlow::Break`] if the `scan` function returns one.
pub async fn scan_video<B, E>(
    store: &ObjectStore,
    blob: &Blob,
    frames: usize,
    scan: impl AsyncFnMut(&[u8], &str) -> Result<ControlFlow<B>, E>,
) -> Result<ControlFlow<B>, ScanError<E>> {
    if frames == 0 {
        return Ok(ControlFlow::Continue(()));
    }

    if usize::try_from(blob.size).is_ok_and(|size| size > MAX_SOURCE_BYTES) {
        return Err(ScanError::TooLarge(blob.size as u64));
    }
    let digest = blob
        .digest
        .as_ref()
        .ok_or_else(|| ScanError::Fetch(io::Error::other("blob has no digest")))?;
    let bytes = store.read_blob(digest).await.map_err(ScanError::Fetch)?;
    // Double check that the bytes are actually under the limit
    if bytes.len() > MAX_SOURCE_BYTES {
        return Err(ScanError::TooLarge(bytes.len() as u64));
    }

    scan_bytes(bytes, frames, random_unit, scan).await
}

/// Helper for `scan_video`: once bytes are fetched, sample frames and call
/// `scan` on each one. `random` should be a random distribution function
/// over the range [0, 1).
async fn scan_bytes<B, E>(
    bytes: Vec<u8>,
    frames: usize,
    mut random: impl FnMut() -> f64,
    mut scan: impl AsyncFnMut(&[u8], &str) -> Result<ControlFlow<B>, E>,
) -> Result<ControlFlow<B>, ScanError<E>> {
    let file = tempfile::Builder::new()
        .prefix("moderation-media-")
        .tempfile()
        .map_err(ScanError::Decode)?
        .into_temp_path();
    fs::write(&file, bytes).await.map_err(ScanError::Decode)?;
    let path = file
        .to_str()
        .ok_or_else(|| ScanError::Decode(io::Error::other("non-UTF-8 temp path")))?;

    let duration = probe_duration(path).await.map_err(ScanError::Decode)?;
    let timestamps: Vec<f64> = match duration {
        Some(duration) => (0..frames).map(|_| random() * duration).collect(),
        None => vec![0.0], // If no duration, take first frame.
    };

    let mut last_error = None;
    let mut decoded = 0;
    for timestamp in timestamps {
        let frame = match extract_frame(path, timestamp).await {
            Ok(frame) => frame,
            Err(e) => {
                tracing::warn!(error = %e, timestamp, "failed to sample frame");
                last_error = Some(e);
                continue;
            }
        };
        decoded += 1;
        if let ControlFlow::Break(found) =
            scan(&frame, FRAME_MIME).await.map_err(ScanError::Scan)?
        {
            return Ok(ControlFlow::Break(found));
        }
    }
    match (decoded, last_error) {
        (0, Some(e)) => Err(ScanError::Decode(e)),
        _ => Ok(ControlFlow::Continue(())),
    }
}

/// Uniform random in `[0, 1)`. If the OS random generator errors, falls back to 0.5.
fn random_unit() -> f64 {
    match getrandom::u64() {
        // 53 bits for mantissa
        Ok(bits) => (bits >> 11) as f64 / (1u64 << 53) as f64,
        Err(e) => {
            tracing::warn!(error = %e, "random number generator failed, sampling segment midpoints");
            0.5
        }
    }
}

/// Get media duration using ffprobe.
async fn probe_duration(path: &str) -> io::Result<Option<f64>> {
    let mut cmd = Command::new("ffprobe");
    cmd.args(["-v", "error"])
        .args([
            "-protocol_whitelist",
            "file",
            "-format_whitelist",
            INPUT_FORMATS,
        ])
        .args([
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            "-i",
            path,
        ]);
    let stdout = run(cmd).await?;
    let duration = String::from_utf8_lossy(&stdout).trim().parse::<f64>().ok();
    Ok(duration.filter(|d| d.is_finite() && *d > 0.0))
}

/// Decode frame at a timestamp of a video, and encode as JPEG, using ffmpeg.
async fn extract_frame(path: &str, at: f64) -> io::Result<Vec<u8>> {
    let mut cmd = Command::new("ffmpeg");
    cmd.args(["-nostdin", "-v", "error"])
        .args([
            "-protocol_whitelist",
            "file",
            "-format_whitelist",
            INPUT_FORMATS,
        ])
        .args(["-ss", &format!("{at:.3}"), "-i", path])
        .args(["-frames:v", "1", "-an", "-sn", "-dn"])
        .args(["-f", "image2pipe", "-c:v", "mjpeg", "-q:v", "3", "pipe:1"]);
    let frame = run(cmd).await?;
    if frame.is_empty() {
        return Err(io::Error::other("ffmpeg produced no frame"));
    }
    Ok(frame)
}

/// Run a command using a timeout, and return either stdout or stderr if there
/// was an error.
async fn run(mut cmd: Command) -> io::Result<Vec<u8>> {
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let output = timeout(FFMPEG_TIMEOUT, cmd.output())
        .await
        .map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "ffmpeg timed out"))??;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(io::Error::other(format!(
            "{}: {}",
            output.status,
            stderr.chars().take(500).collect::<String>().trim()
        )));
    }
    Ok(output.stdout)
}

#[cfg(test)]
mod tests {
    use super::*;

    const TEST_VIDEO_SEGMENTS: [(&str, [u8; 3]); 4] = [
        ("red", [255, 0, 0]),
        ("lime", [0, 255, 0]),
        ("blue", [0, 0, 255]),
        ("white", [255, 255, 255]),
    ];

    /// Encode a test file with ffmpeg in `format`. The file shows each of
    /// [`TEST_VIDEO_SEGMENTS`] for one second.
    async fn generate(format: &str) -> io::Result<Vec<u8>> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join(format!("source.{format}"));
        let mut graph = String::new();
        for (i, (color, _)) in TEST_VIDEO_SEGMENTS.iter().enumerate() {
            graph.push_str(&format!("color=c={color}:s=64x64:r=5:d=1[s{i}];"));
        }
        for i in 0..TEST_VIDEO_SEGMENTS.len() {
            graph.push_str(&format!("[s{i}]"));
        }
        graph.push_str(&format!("concat=n={}[out0]", TEST_VIDEO_SEGMENTS.len()));
        let mut cmd = Command::new("ffmpeg");
        cmd.args([
            "-nostdin", "-v", "error", "-f", "lavfi", "-i", &graph, "-pix_fmt",
        ])
        .arg(if format == "gif" { "rgb8" } else { "yuv420p" })
        .arg(&path);
        run(cmd).await?;
        fs::read(&path).await
    }

    /// Generate a test file in `format` and collect `count` sampled frames.
    async fn sample_generated(format: &str, count: usize) -> Vec<(Vec<u8>, String)> {
        let mut frames = Vec::new();
        // Sample evenly spaced midpoints in order. Passed as the `random` function
        // for testing purposes.
        let mut next = 0;
        let positions = || {
            let position = (next as f64 + 0.5) / count as f64;
            next += 1;
            position
        };
        let flow = scan_bytes(
            generate(format).await.unwrap(),
            count,
            positions,
            async |frame: &[u8], mime: &str| {
                frames.push((frame.to_vec(), mime.to_string()));
                Ok::<_, ()>(ControlFlow::<()>::Continue(()))
            },
        )
        .await
        .unwrap();
        assert_eq!(flow, ControlFlow::Continue(()));
        frames
    }

    /// The mean RGB color of an encoded image, decoded with ffmpeg.
    async fn mean_color(image: &[u8]) -> io::Result<[u8; 3]> {
        let file = tempfile::NamedTempFile::new()?.into_temp_path();
        fs::write(&file, image).await?;
        let mut cmd = Command::new("ffmpeg");
        cmd.args(["-nostdin", "-v", "error", "-i"])
            .arg(&*file)
            .args(["-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"]);
        let pixels = run(cmd).await?;
        let count = (pixels.len() / 3).max(1);
        let mut sum = [0usize; 3];
        for pixel in pixels.as_chunks::<3>().0 {
            for (total, value) in sum.iter_mut().zip(pixel) {
                *total += usize::from(*value);
            }
        }
        Ok(sum.map(|total| (total / count) as u8))
    }

    /// Whether every channel is within `tolerance` of the expected color
    fn close_to(actual: [u8; 3], expected: [u8; 3], tolerance: u8) -> bool {
        actual
            .iter()
            .zip(expected)
            .all(|(a, e)| a.abs_diff(e) <= tolerance)
    }

    #[tokio::test]
    #[ignore = "requires ffmpeg"]
    async fn sampled_expected_frames_from_test_media() {
        for format in ["mp4", "gif"] {
            let count = TEST_VIDEO_SEGMENTS.len();
            let frames = sample_generated(format, count).await;
            assert_eq!(frames.len(), count, "{format}");

            for (i, (frame, _)) in frames.iter().enumerate() {
                let (name, expected) = TEST_VIDEO_SEGMENTS[i];
                let actual = mean_color(frame).await.unwrap();
                assert!(
                    close_to(actual, expected, 32),
                    "{format}, frame {i} of {count}: expected {name} {expected:?}, got {actual:?}"
                );
            }
        }
    }

    #[tokio::test]
    #[ignore = "requires ffmpeg"]
    async fn samples_jpeg() {
        for format in ["mp4", "gif"] {
            let frames = sample_generated(format, 3).await;
            assert_eq!(frames.len(), 3, "{format}");
            assert!(
                frames
                    .iter()
                    .all(|(f, mime)| f.starts_with(&[0xFF, 0xD8, 0xFF]) && mime == FRAME_MIME),
                "{format}"
            );
        }
    }

    #[tokio::test]
    #[ignore = "requires ffmpeg"]
    async fn stops_at_first_break() {
        let mut seen = 0;
        let flow = scan_bytes(
            generate("mp4").await.unwrap(),
            4,
            || 0.0,
            async |_: &[u8], _: &str| {
                seen += 1;
                Ok::<_, ()>(if seen == 2 {
                    ControlFlow::Break(seen)
                } else {
                    ControlFlow::Continue(())
                })
            },
        )
        .await
        .unwrap();
        assert_eq!(flow, ControlFlow::Break(2));
        assert_eq!(seen, 2);
    }

    #[tokio::test]
    #[ignore = "requires ffmpeg"]
    async fn scan_errors_are_returned() {
        let result = scan_bytes(
            generate("mp4").await.unwrap(),
            4,
            || 0.0,
            async |_: &[u8], _: &str| Err::<ControlFlow<()>, _>("endpoint down"),
        )
        .await;
        assert!(matches!(result, Err(ScanError::Scan("endpoint down"))));
    }

    #[tokio::test]
    async fn undecodable_input_is_a_decode_error() {
        let result = scan_bytes(
            b"not a video".to_vec(),
            2,
            || 0.0,
            async |_: &[u8], _: &str| Ok::<_, ()>(ControlFlow::<()>::Continue(())),
        )
        .await;
        assert!(matches!(result, Err(ScanError::Decode(_))));
    }
}
