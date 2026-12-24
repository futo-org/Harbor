//! CyberTipline's XML documents

use super::records::{FileDetails, Report};
use serde::{Deserialize, Serialize};
use std::time::Duration;
use time::{OffsetDateTime, format_description::well_known::Rfc3339};

const XSI_NAMESPACE: &str = "http://www.w3.org/2001/XMLSchema-instance";
const SCHEMA_LOCATION: &str = "https://report.cybertip.org/ispws/xsd";
const INCIDENT_TYPE_CSAM: &str = "Child Pornography (possession, manufacture, and distribution)";

/// Response from CyberTipline endpoint deserialized from XML.
#[derive(Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Response {
    #[serde(rename = "responseCode")]
    pub(super) code: Option<i64>,
    #[serde(rename = "responseDescription", default)]
    pub(super) description: String,
    pub(super) report_id: Option<i64>,
    /// Only returned by `/upload`.
    pub(super) file_id: Option<String>,
}

impl Response {
    pub(super) fn parse(xml: &str) -> Result<Response, String> {
        quick_xml::de::from_str(xml).map_err(|e| e.to_string())
    }
}

// Implement `to_xml` on `Report` and `FileDetails` in this file, so that serializeable structs can
// remain private to the file.
impl Report {
    /// Produce the `/submit` request document.
    pub fn to_xml(&self) -> String {
        to_xml_document(&ReportXml {
            xmlns_xsi: XSI_NAMESPACE,
            schema_location: SCHEMA_LOCATION,
            incident_summary: IncidentSummary {
                incident_type: INCIDENT_TYPE_CSAM,
                incident_date_time: format_past_time(self.incident_at),
            },
            internet_details: self.url.as_deref().map(|url| InternetDetails {
                web_page_incident: WebPageIncident { url },
            }),
            reporter: ReporterXml {
                reporting_person: ReportingPerson {
                    first_name: self.reporter.first_name.as_deref(),
                    last_name: self.reporter.last_name.as_deref(),
                    email: &self.reporter.email,
                },
            },
            person_or_user_reported: PersonOrUserReported {
                esp_identifier: &self.reported_identity,
            },
            additional_info: &self.additional_info,
        })
    }
}

impl FileDetails<'_> {
    /// Produce the `/fileinfo` request document.
    pub fn to_xml(&self) -> String {
        to_xml_document(&FileDetailsXml {
            xmlns_xsi: XSI_NAMESPACE,
            schema_location: SCHEMA_LOCATION,
            report_id: self.report_id,
            file_id: self.file_id,
            // We only use automated CSAM detection
            file_viewed_by_esp: false,
            // Every Harbor post is public.
            publicly_available: true,
            original_file_hash: OriginalFileHash {
                hash_type: "SHA256",
                value: self.sha256_hex,
            },
            additional_info: self.additional_info,
        })
    }
}

#[derive(Serialize)]
#[serde(rename = "report", rename_all = "camelCase")]
struct ReportXml<'a> {
    #[serde(rename = "@xmlns:xsi")]
    xmlns_xsi: &'static str,
    #[serde(rename = "@xsi:noNamespaceSchemaLocation")]
    schema_location: &'static str,
    incident_summary: IncidentSummary,
    #[serde(skip_serializing_if = "Option::is_none")]
    internet_details: Option<InternetDetails<'a>>,
    reporter: ReporterXml<'a>,
    person_or_user_reported: PersonOrUserReported<'a>,
    additional_info: &'a str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct IncidentSummary {
    incident_type: &'static str,
    incident_date_time: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InternetDetails<'a> {
    web_page_incident: WebPageIncident<'a>,
}

#[derive(Serialize)]
struct WebPageIncident<'a> {
    url: &'a str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ReporterXml<'a> {
    reporting_person: ReportingPerson<'a>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ReportingPerson<'a> {
    #[serde(skip_serializing_if = "Option::is_none")]
    first_name: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    last_name: Option<&'a str>,
    email: &'a str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PersonOrUserReported<'a> {
    esp_identifier: &'a str,
}

#[derive(Serialize)]
#[serde(rename = "fileDetails", rename_all = "camelCase")]
struct FileDetailsXml<'a> {
    #[serde(rename = "@xmlns:xsi")]
    xmlns_xsi: &'static str,
    #[serde(rename = "@xsi:noNamespaceSchemaLocation")]
    schema_location: &'static str,
    report_id: i64,
    file_id: &'a str,
    file_viewed_by_esp: bool,
    publicly_available: bool,
    original_file_hash: OriginalFileHash<'a>,
    additional_info: &'a str,
}

#[derive(Serialize)]
struct OriginalFileHash<'a> {
    #[serde(rename = "@hashType")]
    hash_type: &'static str,
    #[serde(rename = "$text")]
    value: &'a str,
}

fn to_xml_document(root: &impl Serialize) -> String {
    let mut xml = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
    quick_xml::se::to_writer(&mut xml, root).expect("request documents always serialize");
    xml
}

/// Reformat time to ISO 8601, and ensure that the time reported is at least a second in the past.
/// (CyberTipline only accepts incident times that have past.)
fn format_past_time(at: OffsetDateTime) -> String {
    let latest = OffsetDateTime::now_utc() - Duration::from_secs(1);
    at.min(latest)
        .replace_nanosecond(0)
        .expect("0 is a valid nanosecond")
        .format(&Rfc3339)
        .expect("RFC 3339 formatting of a UTC time")
}
