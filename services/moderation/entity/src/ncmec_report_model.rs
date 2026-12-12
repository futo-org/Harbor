use sea_orm::entity::prelude::*;

/// A CSAM match incident details.
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "ncmec_report")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub digest_type: i32,

    #[sea_orm(primary_key, auto_increment = false)]
    pub digest_bytes: Vec<u8>,

    pub created_at: TimeDateTimeWithTimeZone,
    pub updated_at: TimeDateTimeWithTimeZone,

    /// Identity of the account that published the content.
    pub author_identity: String,
    /// Protobuf-encoded `EventKey` of the event carrying the content.
    pub event_key: Vec<u8>,
    /// When the content was published (the event's creation time).
    pub incident_at: TimeDateTimeWithTimeZone,
    /// Per-media details; one report may have many media files reported
    #[sea_orm(has_many)]
    pub media: HasMany<super::ncmec_report_media_model::Entity>,

    /// CyberTipline report ID of the attempt in progress. Set after
    /// `/submit`; an unfinished report is retracted before the next attempt.
    pub ncmec_report_id: Option<i64>,
    /// Number of failed filing attempts.
    pub attempts: i32,
    /// Error of the last failed attempt.
    pub last_error: Option<String>,
    /// A worker reserves this report to file until the allotted time.
    pub claimed_until: Option<TimeDateTimeWithTimeZone>,
    /// When NCMEC accepted the finished report.
    pub finished_at: Option<TimeDateTimeWithTimeZone>,
}

impl ActiveModelBehavior for ActiveModel {}
