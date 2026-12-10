//! Our own records of what we file with NCMEC. See the neightboring [`xml`](super::xml) module
//! (`xml.rs`) for formatting the way NCMEC expects.

use time::OffsetDateTime;

/// The reporting person to be filed as NCMEC's contact.
pub struct Reporter {
    pub email: String,
    pub first_name: Option<String>,
    pub last_name: Option<String>,
}

/// The record we keep of a filed report to NCMEC.
pub struct Report {
    pub reporter: Reporter,
    /// When the offending content was published.
    pub incident_at: OffsetDateTime,
    /// Web URL the content would be available at, if we had not purged the image.
    pub url: Option<String>,
    pub reported_identity: String,
    pub additional_info: String,
}

/// Details of a file/blob we upload to CyberTipline.
pub struct FileDetails<'a> {
    pub report_id: i64,
    pub file_id: &'a str,
    pub sha256_hex: &'a str,
    pub additional_info: &'a str,
}
