//! Minimal MP4 reading to check the video codec of an uploaded video. Steps through MP4 box headers
//! until the header that contains the codec string is found, and compares against the expected
//! H.264 strings.

const H264_ENTRIES: [[u8; 4]; 2] = [*b"avc1", *b"avc3"];

#[derive(Debug, PartialEq, Eq)]
pub enum VideoCodecError {
    Malformed,
    NoVideoTrack,
    UnsupportedCodec([u8; 4]),
}

impl std::fmt::Display for VideoCodecError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            VideoCodecError::Malformed => write!(f, "not a valid MP4 file"),
            VideoCodecError::NoVideoTrack => {
                write!(f, "MP4 has no video track")
            }
            VideoCodecError::UnsupportedCodec(fourcc) => write!(
                f,
                "unsupported video codec {:?}, only H.264 is supported",
                String::from_utf8_lossy(fourcc)
            ),
        }
    }
}

/// Ensure that an MP4's video tracks are encoded as H.264. If they are not, return an error.
pub fn check_mp4_h264(body: &[u8]) -> Result<(), VideoCodecError> {
    let moov = find_box(body, b"moov").ok_or(VideoCodecError::Malformed)?;
    let mut found_video = false;
    for trak in boxes(moov).filter(|(t, _)| t == b"trak").map(|(_, b)| b) {
        let mdia = find_box(trak, b"mdia").ok_or(VideoCodecError::Malformed)?;
        let hdlr = find_box(mdia, b"hdlr").ok_or(VideoCodecError::Malformed)?;
        let handler_type = hdlr.get(8..12).ok_or(VideoCodecError::Malformed)?;
        if handler_type != b"vide" {
            continue;
        }
        found_video = true;

        let stsd = find_box(mdia, b"minf")
            .and_then(|minf| find_box(minf, b"stbl"))
            .and_then(|stbl| find_box(stbl, b"stsd"))
            .ok_or(VideoCodecError::Malformed)?;

        let entries = stsd.get(8..).ok_or(VideoCodecError::Malformed)?;
        let mut any_entry = false;
        for (entry_type, _) in boxes(entries) {
            any_entry = true;
            if !H264_ENTRIES.contains(&entry_type) {
                return Err(VideoCodecError::UnsupportedCodec(entry_type));
            }
        }

        if !any_entry {
            return Err(VideoCodecError::Malformed);
        }
    }
    if found_video {
        Ok(())
    } else {
        Err(VideoCodecError::NoVideoTrack)
    }
}

/// Body of the first child box of type `ty` in `data`.
fn find_box<'a>(data: &'a [u8], ty: &[u8; 4]) -> Option<&'a [u8]> {
    boxes(data).find(|(t, _)| t == ty).map(|(_, body)| body)
}

/// Iterate over the boxes in `data` as `(type, body)`. Stops at the first
/// malformed header.
fn boxes(mut data: &[u8]) -> impl Iterator<Item = ([u8; 4], &[u8])> {
    std::iter::from_fn(move || {
        let size = u32::from_be_bytes(data.get(0..4)?.try_into().ok()?) as u64;
        let ty: [u8; 4] = data.get(4..8)?.try_into().ok()?;
        let (header_len, size) = match size {
            // Box extends to the end of the data.
            0 => (8, data.len() as u64),
            // 64-bit size follows the type.
            1 => (16, u64::from_be_bytes(data.get(8..16)?.try_into().ok()?)),
            size => (8, size),
        };
        let size = usize::try_from(size).ok()?;
        if size < header_len || size > data.len() {
            data = &[];
            return None;
        }
        let body = &data[header_len..size];
        data = &data[size..];
        Some((ty, body))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mp4_box(ty: &[u8; 4], body: &[u8]) -> Vec<u8> {
        let mut out = ((body.len() + 8) as u32).to_be_bytes().to_vec();
        out.extend_from_slice(ty);
        out.extend_from_slice(body);
        out
    }

    fn full_box(ty: &[u8; 4], body: &[u8]) -> Vec<u8> {
        mp4_box(ty, &[&[0u8; 4][..], body].concat())
    }

    fn trak(handler: &[u8; 4], entries: &[&[u8; 4]]) -> Vec<u8> {
        let hdlr =
            full_box(b"hdlr", &[&[0u8; 4][..], handler, &[0u8; 12]].concat());
        let mut stsd_body = (entries.len() as u32).to_be_bytes().to_vec();
        for e in entries {
            stsd_body.extend(mp4_box(e, &[0u8; 78]));
        }
        let stbl = mp4_box(b"stbl", &full_box(b"stsd", &stsd_body));
        let minf = mp4_box(b"minf", &stbl);
        mp4_box(b"trak", &mp4_box(b"mdia", &[hdlr, minf].concat()))
    }

    fn mp4(traks: &[Vec<u8>]) -> Vec<u8> {
        [
            mp4_box(b"ftyp", b"isom\0\0\0\0isomavc1"),
            mp4_box(b"moov", &traks.concat()),
            mp4_box(b"mdat", &[0u8; 16]),
        ]
        .concat()
    }

    #[test]
    fn accepts_h264() {
        assert_eq!(check_mp4_h264(&mp4(&[trak(b"vide", &[b"avc1"])])), Ok(()));
        assert_eq!(check_mp4_h264(&mp4(&[trak(b"vide", &[b"avc3"])])), Ok(()));
    }

    #[test]
    fn ignores_non_video_tracks() {
        let file = mp4(&[trak(b"soun", &[b"mp4a"]), trak(b"vide", &[b"avc1"])]);
        assert_eq!(check_mp4_h264(&file), Ok(()));
    }

    #[test]
    fn rejects_other_codecs() {
        for codec in [b"hvc1", b"hev1", b"av01", b"vp09"] {
            assert_eq!(
                check_mp4_h264(&mp4(&[trak(b"vide", &[codec])])),
                Err(VideoCodecError::UnsupportedCodec(*codec))
            );
        }
    }

    #[test]
    fn rejects_mixed_entries() {
        let file = mp4(&[trak(b"vide", &[b"avc1", b"hvc1"])]);
        assert_eq!(
            check_mp4_h264(&file),
            Err(VideoCodecError::UnsupportedCodec(*b"hvc1"))
        );
    }

    #[test]
    fn rejects_no_video_track() {
        let file = mp4(&[trak(b"soun", &[b"mp4a"])]);
        assert_eq!(check_mp4_h264(&file), Err(VideoCodecError::NoVideoTrack));
    }

    #[test]
    fn rejects_malformed() {
        assert_eq!(check_mp4_h264(b""), Err(VideoCodecError::Malformed));
        assert_eq!(
            check_mp4_h264(b"GIF89a..."),
            Err(VideoCodecError::Malformed)
        );
        let mut truncated = mp4(&[trak(b"vide", &[b"avc1"])]);
        truncated.truncate(40);
        assert_eq!(check_mp4_h264(&truncated), Err(VideoCodecError::Malformed));
    }
}
