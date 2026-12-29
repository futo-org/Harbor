//! Model for the `attributed_to_reaction_summaries` table.

use sea_orm::entity::prelude::*;

/// Cache for counters of reactions attributed to an URL.
///
/// This table contains the number of positive and negative *not-deleted*
/// reactions per URL, based on the rows in the [`attributed_to_reaction`]
/// table.
///
/// This table purely serves as a cache. The source of truth is always the
/// `events` table and this table can be fully recreated based on it.
///
/// [`attributed_to_reaction`]: super::attributed_to_reaction
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "attributed_to_reaction_summaries")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub url: String,
    /// Total amount of positive reactions.
    pub upvote_count: i64,
    /// Total amount of negative reactions.
    pub downvote_count: i64,
}

impl ActiveModelBehavior for ActiveModel {}
