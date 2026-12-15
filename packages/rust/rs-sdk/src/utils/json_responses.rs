//! Decoders for server queries whose results should be merged into a JSON
//! mapping from server URL to response. This is usually because there is not
//! a defined protobuf message for the merged response type.
//!
//! The relevant responses:
//! - `IsModerator` and `IsBanned` return booleans, the merged results become
//!   `{url: bool}`, see [`decode_status_by_server`].
//! - `ListReports` returns `ListReportsResponse`, which gets merged into
//!   `{url: base64(ListReportsResponse)}`, see [`decode_bytes_by_server`].

use crate::errors::{Error, Result};
use base64::Engine;
use base64::alphabet;
use base64::engine::DecodePaddingMode;
use base64::engine::general_purpose::{GeneralPurpose, GeneralPurposeConfig, STANDARD};
use std::collections::HashMap;

const STANDARD_INDIFFERENT_DECODER: GeneralPurpose = GeneralPurpose::new(
    &alphabet::STANDARD,
    GeneralPurposeConfig::new().with_decode_padding_mode(DecodePaddingMode::Indifferent),
);

/// Decode maps of the form `{server_url: bool}`
pub fn decode_status_by_server(data: &[u8]) -> Result<HashMap<String, bool>> {
    decode_json(data)
}

/// Invers of [`decode_status_by_server`]. This can be used to optimistically
/// update/replace cached server queries after an interaction.
pub fn encode_status_by_server(status_by_server: &HashMap<String, bool>) -> Vec<u8> {
    serde_json::to_vec(status_by_server).expect("a string-keyed map always serializes")
}

/// Decode maps of the form `{server_url: base64(response)}`
pub fn decode_bytes_by_server(data: &[u8]) -> Result<HashMap<String, Vec<u8>>> {
    let encoded: HashMap<String, String> = decode_json(data)?;
    encoded
        .into_iter()
        .map(|(server, encoded)| {
            let bytes = STANDARD_INDIFFERENT_DECODER
                .decode(encoded)
                .map_err(|err| query_error("invalid base64 in moderation response", err))?;
            Ok((server, bytes))
        })
        .collect()
}

/// Inverse of [`decode_bytes_by_server`]. This can be used to optimistically update/
/// replace cached server queries after an interaction.
pub fn encode_bytes_by_server(bytes_by_server: &HashMap<String, Vec<u8>>) -> Vec<u8> {
    let encoded: HashMap<&str, String> = bytes_by_server
        .iter()
        .map(|(server, bytes)| (server.as_str(), STANDARD.encode(bytes)))
        .collect();
    serde_json::to_vec(&encoded).expect("a string-keyed map always serializes")
}

fn decode_json<T: serde::de::DeserializeOwned + Default>(data: &[u8]) -> Result<T> {
    if data.is_empty() {
        return Ok(T::default());
    }
    serde_json::from_slice(data).map_err(|err| query_error("invalid moderation response", err))
}

fn query_error(message: &str, err: impl std::error::Error + Send + Sync + 'static) -> Error {
    Error::Query {
        message: message.to_string(),
        source: Some(Box::new(err)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    mod decode_status_by_server {
        use super::*;

        #[test]
        fn decodes_the_json_server_url_to_bool_map() {
            let data = br#"{"http://a":true,"http://b":false}"#;

            assert_eq!(
                decode_status_by_server(data).unwrap(),
                HashMap::from([("http://a".into(), true), ("http://b".into(), false)])
            );
        }

        #[test]
        fn decodes_an_empty_payload_to_an_empty_map() {
            assert!(decode_status_by_server(&[]).unwrap().is_empty());
        }

        #[test]
        fn round_trips_through_encode_status_by_server() {
            let status_by_server =
                HashMap::from([("http://a".into(), true), ("http://b".into(), false)]);

            assert_eq!(
                decode_status_by_server(&encode_status_by_server(&status_by_server)).unwrap(),
                status_by_server
            );
        }
    }

    mod decode_bytes_by_server {
        use super::*;

        #[test]
        fn decodes_the_json_server_url_to_base64_map() {
            use base64::engine::general_purpose::STANDARD_NO_PAD;

            let padded = STANDARD.encode([1, 2]);
            let unpadded = STANDARD_NO_PAD.encode([3]);
            let data = format!(r#"{{"http://a":"{padded}","http://b":"{unpadded}"}}"#);

            assert_eq!(
                decode_bytes_by_server(data.as_bytes()).unwrap(),
                HashMap::from([
                    ("http://a".into(), vec![1, 2]),
                    ("http://b".into(), vec![3])
                ])
            );
        }

        #[test]
        fn decodes_an_empty_payload_to_an_empty_map() {
            assert!(decode_bytes_by_server(&[]).unwrap().is_empty());
        }

        #[test]
        fn rejects_invalid_base64() {
            let data = br#"{"http://a":"not base64!"}"#;

            assert!(matches!(
                decode_bytes_by_server(data),
                Err(Error::Query { .. })
            ));
        }

        #[test]
        fn round_trips_through_encode_bytes_by_server() {
            let bytes_by_server =
                HashMap::from([("http://a".into(), vec![1, 2]), ("http://b".into(), vec![])]);

            assert_eq!(
                decode_bytes_by_server(&encode_bytes_by_server(&bytes_by_server)).unwrap(),
                bytes_by_server
            );
        }
    }
}
