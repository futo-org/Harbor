//! Client for the NCMEC CyberTipline reporting web service.
//!
//! See <https://report.cybertip.org/ispws/documentation/index.html>. A report is opened with
//! `/submit`, files are attached with `/upload`, with `/fileinfo` for details, and `/finish`
//! to complete. Request and response details are passed as XML.

use std::{
    error::Error,
    fmt::{self, Display, Formatter},
    time::Duration,
};

use reqwest::multipart::{Form, Part};

pub use records::{FileDetails, Report, Reporter};
use xml::Response;

mod records;
mod xml;

pub const CODE_SUCCESS: i64 = 0;
pub const CODE_REPORT_DOES_NOT_EXIST: i64 = 5001;
pub const CODE_REPORT_ALREADY_RETRACTED: i64 = 5101;
pub const CODE_REPORT_ALREADY_FINISHED: i64 = 5102;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(120);

#[derive(Debug)]
pub enum NcmecError {
    Http(reqwest::Error),
    /// Any error from a non-zero response code.
    Api {
        http_status: u16,
        code: i64,
        description: String,
        request_id: Option<String>,
    },
    /// The response was not a readable `responseCode` document.
    Malformed {
        http_status: u16,
        message: String,
        request_id: Option<String>,
    },
}

impl NcmecError {
    pub fn code(&self) -> Option<i64> {
        match self {
            NcmecError::Api { code, .. } => Some(*code),
            _ => None,
        }
    }
}

impl Display for NcmecError {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        match self {
            NcmecError::Http(e) => write!(f, "ncmec request failed: {e}"),
            NcmecError::Api {
                http_status,
                code,
                description,
                request_id,
            } => write!(
                f,
                "ncmec returned code {code} ({description}), http status {http_status}, \
                 request id {}",
                request_id.as_deref().unwrap_or("-")
            ),
            NcmecError::Malformed {
                http_status,
                message,
                request_id,
            } => write!(
                f,
                "ncmec response malformed (http status {http_status}, request id {}): {message}",
                request_id.as_deref().unwrap_or("-")
            ),
        }
    }
}

impl Error for NcmecError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            NcmecError::Http(e) => Some(e),
            _ => None,
        }
    }
}

impl From<reqwest::Error> for NcmecError {
    fn from(e: reqwest::Error) -> Self {
        NcmecError::Http(e)
    }
}

#[derive(Clone)]
pub struct NcmecClient {
    http: reqwest::Client,
    endpoint: String,
    username: String,
    password: String,
}

impl NcmecClient {
    pub fn new(
        endpoint: impl Into<String>,
        username: impl Into<String>,
        password: impl Into<String>,
    ) -> Self {
        NcmecClient {
            http: reqwest::Client::builder()
                .timeout(REQUEST_TIMEOUT)
                .build()
                .expect("reqwest client"),
            endpoint: endpoint.into().trim_end_matches('/').to_string(),
            username: username.into(),
            password: password.into(),
        }
    }

    /// Check connectivity and credentials.
    #[allow(dead_code)] // Used by the manual real-API test.
    pub async fn status(&self) -> Result<(), NcmecError> {
        let request = self.http.get(self.url("status"));
        self.send(request).await.map(|_| ())
    }

    /// Open a report and return its ID.
    pub async fn submit(&self, report: &Report) -> Result<i64, NcmecError> {
        let request = self.xml_post("submit", report.to_xml());
        let (response, http_status, request_id) = self.send_with_meta(request).await?;

        // Ensure that the response has the expected `/submit` fields, even if it had a success code
        response.report_id.ok_or_else(|| NcmecError::Malformed {
            http_status,
            message: "submit response has no reportId".to_string(),
            request_id,
        })
    }

    /// Attach a file to an open report and return its file ID.
    pub async fn upload(
        &self,
        report_id: i64,
        file_name: String,
        mime: &'static str,
        bytes: Vec<u8>,
    ) -> Result<String, NcmecError> {
        let file = Part::bytes(bytes).file_name(file_name).mime_str(mime)?;
        let request = self.form_post("upload", report_id, Some(file));
        let (response, http_status, request_id) = self.send_with_meta(request).await?;

        // Ensure that the response has the expected `/upload` fields, even if it returned a success
        // code
        response.file_id.ok_or_else(|| NcmecError::Malformed {
            http_status,
            message: "upload response has no fileId".to_string(),
            request_id,
        })
    }

    /// Add details to an uploaded file.
    pub async fn file_info(&self, details: &FileDetails<'_>) -> Result<(), NcmecError> {
        let request = self.xml_post("fileinfo", details.to_xml());
        self.send(request).await.map(|_| ())
    }

    /// Complete an open report.
    pub async fn finish(&self, report_id: i64) -> Result<(), NcmecError> {
        let request = self.form_post("finish", report_id, None);
        self.send(request).await.map(|_| ())
    }

    /// Cancel an unfinished report.
    pub async fn retract(&self, report_id: i64) -> Result<(), NcmecError> {
        let request = self.form_post("retract", report_id, None);
        self.send(request).await.map(|_| ())
    }

    fn url(&self, path: &str) -> String {
        format!("{}/{path}", self.endpoint)
    }

    fn xml_post(&self, path: &str, body: String) -> reqwest::RequestBuilder {
        self.http
            .post(self.url(path))
            .header("Content-Type", "text/xml; charset=utf-8")
            .body(body)
    }

    fn form_post(&self, path: &str, report_id: i64, file: Option<Part>) -> reqwest::RequestBuilder {
        let mut form = Form::new().text("id", report_id.to_string());
        if let Some(file) = file {
            form = form.part("file", file);
        }
        self.http.post(self.url(path)).multipart(form)
    }

    async fn send(&self, request: reqwest::RequestBuilder) -> Result<Response, NcmecError> {
        self.send_with_meta(request)
            .await
            .map(|(response, _, _)| response)
    }

    async fn send_with_meta(
        &self,
        request: reqwest::RequestBuilder,
    ) -> Result<(Response, u16, Option<String>), NcmecError> {
        let response = request
            .basic_auth(&self.username, Some(&self.password))
            .send()
            .await?;
        let http_status = response.status().as_u16();
        let request_id = response
            .headers()
            .get("Request-ID")
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);
        let body = response.text().await?;

        let parsed = Response::parse(&body).map_err(|message| NcmecError::Malformed {
            http_status,
            message: format!("{message}: {body}"),
            request_id: request_id.clone(),
        })?;
        match parsed.code {
            Some(CODE_SUCCESS) => Ok((parsed, http_status, request_id)),
            Some(code) => Err(NcmecError::Api {
                http_status,
                code,
                description: parsed.description,
                request_id,
            }),
            None => Err(NcmecError::Malformed {
                http_status,
                message: format!("no responseCode: {body}"),
                request_id,
            }),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;
    use time::macros::datetime;

    /// A filled-in report for tests.
    fn sample_report(url: Option<&str>, info: &str) -> Report {
        Report {
            reporter: Reporter {
                email: "safety@example.com".to_string(),
                first_name: Some("Trust".to_string()),
                last_name: None,
            },
            incident_at: datetime!(2025-01-15 12:00:00.123 UTC),
            url: url.map(str::to_string),
            reported_identity: "abc123".to_string(),
            additional_info: info.to_string(),
        }
    }

    /// File a report against the NCMEC test environment, then retract it.
    ///
    /// Needs `HARBOR_NCMEC_USERNAME`, `HARBOR_NCMEC_PASSWORD`, and
    /// `HARBOR_NCMEC_ENDPOINT` (which should be set to the test endpoint).
    #[tokio::test]
    #[ignore = "Requires NCMEC test environment credentials"]
    async fn ncmec_test_environment_report() {
        let (Ok(endpoint), Ok(username), Ok(password)) = (
            env::var("HARBOR_NCMEC_ENDPOINT"),
            env::var("HARBOR_NCMEC_USERNAME"),
            env::var("HARBOR_NCMEC_PASSWORD"),
        ) else {
            panic!("set HARBOR_NCMEC_ENDPOINT, HARBOR_NCMEC_USERNAME, HARBOR_NCMEC_PASSWORD");
        };

        // Just to be safe, refuse if it looks like the production endpoint
        assert!(
            !endpoint.contains("report.cybertip.org"),
            "refusing to file a test report against production"
        );

        let client = NcmecClient::new(endpoint, username, password);
        client.status().await.expect("status");

        let report_id = client
            .submit(&sample_report(
                Some("https://harbor.example/post"),
                "Harbor integration test report",
            ))
            .await
            .expect("submit");

        // Simple PNG bytes (1x1 and transparent)
        let png = hex::decode(
            "89504e470d0a1a0a0000000d4948445200000001000000010806000000\
             1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082",
        )
        .unwrap();
        let file_id = client
            .upload(report_id, "test.png".to_string(), "image/png", png)
            .await
            .expect("upload");
        client
            .file_info(&FileDetails {
                report_id,
                file_id: &file_id,
                sha256_hex: "00",
                additional_info: "Harbor integration test file",
            })
            .await
            .expect("fileinfo");

        client.retract(report_id).await.expect("retract");
    }
}
