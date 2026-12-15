//! Validation and splitting of file store paths.

use crate::platform_interfaces::file_store_driver::{
    FileStoreError, FileStoreErrorCode, MAX_PATH_BYTES, MAX_SEGMENT_BYTES,
};

/// Validate a path and split it into segments. Fails with
/// [`FileStoreErrorCode::InvalidPath`] for paths that don't
/// pass validation. Empty paths are only allowed if `allow_empty`
/// is set.
pub fn segments_from_path(path: &str, allow_empty: bool) -> Result<Vec<&str>, FileStoreError> {
    let segments: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();

    if segments.is_empty() && !allow_empty {
        return Err(invalid_path(path, "empty"));
    }

    for segment in &segments {
        if let Some(reason) = segment_error(segment) {
            return Err(invalid_path(path, reason));
        }
    }

    // Sum up total number of characters (plus slashes). Paths are in ASCII, so that will
    // be the number of bytes.
    let joined_len =
        segments.iter().map(|s| s.len()).sum::<usize>() + segments.len().saturating_sub(1);
    if joined_len > MAX_PATH_BYTES {
        return Err(invalid_path(path, "path is too long"));
    }

    Ok(segments)
}

pub fn is_valid_path_segment(segment: &str) -> bool {
    segment_error(segment).is_none()
}

fn segment_error(segment: &str) -> Option<&'static str> {
    let allowed = |b: u8| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'_' | b'.' | b'-');
    if segment.is_empty() || !segment.bytes().all(allowed) {
        Some("segments may only contain [a-z0-9_.-]")
    } else if segment == "." || segment == ".." {
        Some("contains '.' or '..'")
    } else if segment.len() > MAX_SEGMENT_BYTES {
        Some("contains a segment that is too long")
    } else {
        None
    }
}

fn invalid_path(path: &str, reason: &str) -> FileStoreError {
    FileStoreError::new(
        FileStoreErrorCode::InvalidPath,
        format!("file store error (invalid path) at {path}: {reason}"),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn code_of<T>(result: Result<T, FileStoreError>) -> Option<FileStoreErrorCode> {
        result.err().map(|err| err.code)
    }

    const DIGEST_KEY: &str = "1_e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    fn valid_segments() -> Vec<String> {
        let mut segments: Vec<String> = [
            "a",
            "b-c",
            "d_e.f",
            ".hidden",
            "0123",
            "trailing.",
            DIGEST_KEY,
        ]
        .map(String::from)
        .into();
        segments.push("a".repeat(MAX_SEGMENT_BYTES));
        segments
    }

    fn invalid_segments() -> Vec<(&'static str, String)> {
        let mut segments: Vec<(&str, String)> = [
            ("uppercase", "A"),
            ("space", "a b"),
            ("backslash", "a\\b"),
            ("null byte", "a\0b"),
            ("colon", "a:b"),
            ("non-ascii", "é"),
            ("dot", "."),
            ("dot-dot", ".."),
        ]
        .map(|(name, segment)| (name, segment.to_string()))
        .into();
        segments.push(("long", "a".repeat(MAX_SEGMENT_BYTES + 1)));
        segments
    }

    mod segments_from_path {
        use super::*;

        #[test]
        fn splits_valid_paths() {
            assert_eq!(segments_from_path("a", false).unwrap(), ["a"]);
            assert_eq!(
                segments_from_path("a/b-c/d_e.f", false).unwrap(),
                ["a", "b-c", "d_e.f"]
            );
            assert_eq!(
                segments_from_path(".hidden/0123", false).unwrap(),
                [".hidden", "0123"]
            );
            assert_eq!(
                segments_from_path("trailing.", false).unwrap(),
                ["trailing."]
            );
        }

        #[test]
        fn drops_empty_segments() {
            assert_eq!(segments_from_path("/a//b/", false).unwrap(), ["a", "b"]);
        }

        #[test]
        fn accepts_digest_keys() {
            assert_eq!(segments_from_path(DIGEST_KEY, false).unwrap(), [DIGEST_KEY]);
        }

        #[test]
        fn rejects_empty_paths() {
            for (name, path) in [("empty", ""), ("only separators", "///")] {
                assert_eq!(
                    code_of(segments_from_path(path, false)),
                    Some(FileStoreErrorCode::InvalidPath),
                    "{name}"
                );
            }
        }

        #[test]
        fn rejects_invalid_segments() {
            for (name, segment) in invalid_segments() {
                assert_eq!(
                    code_of(segments_from_path(&format!("a/{segment}/b"), false)),
                    Some(FileStoreErrorCode::InvalidPath),
                    "{name}"
                );
            }
        }

        #[test]
        fn allows_empty_paths_when_requested() {
            assert!(segments_from_path("", true).unwrap().is_empty());
            assert!(segments_from_path("///", true).unwrap().is_empty());
            assert_eq!(
                code_of(segments_from_path("A", true)),
                Some(FileStoreErrorCode::InvalidPath)
            );
        }

        #[test]
        fn enforces_segment_and_path_length_limits() {
            assert_eq!(
                code_of(segments_from_path(&"a".repeat(MAX_SEGMENT_BYTES), false)),
                None
            );

            let filler = format!("{}/", "a".repeat(MAX_SEGMENT_BYTES - 1))
                .repeat(MAX_PATH_BYTES.div_ceil(MAX_SEGMENT_BYTES));
            let at_limit = format!("{}b", &filler[..MAX_PATH_BYTES - 1]);

            assert_eq!(at_limit.len(), MAX_PATH_BYTES);
            assert_eq!(code_of(segments_from_path(&at_limit, false)), None);
            assert_eq!(
                code_of(segments_from_path(&format!("{at_limit}/c"), false)),
                Some(FileStoreErrorCode::InvalidPath)
            );
        }
    }

    mod is_valid_path_segment {
        use super::*;

        #[test]
        fn accepts_valid_segments() {
            for segment in valid_segments() {
                assert!(is_valid_path_segment(&segment), "{segment}");
            }
        }

        #[test]
        fn rejects_invalid_segments() {
            for (name, segment) in invalid_segments() {
                assert!(!is_valid_path_segment(&segment), "{name}");
            }
        }

        #[test]
        fn rejects_empty_and_separator() {
            for (name, segment) in [("empty", ""), ("separator", "a/b")] {
                assert!(!is_valid_path_segment(segment), "{name}");
            }
        }
    }
}
