use std::collections::HashMap;

use entity::{
    attributed_to_reaction, attributed_to_reaction_summary, interaction_tally,
    reaction,
};
use polycentric_common::models::protos_v2::ReactionTally;
use sea_orm::sea_query::extension::postgres::PgExpr;
use sea_orm::sea_query::{Asterisk, Expr, ExprTrait, Func, SelectStatement};
use sea_orm::{ColumnTrait, DbErr};

use crate::data::EventId;
use crate::db::Connection;

pub struct Query;

impl Query {
    /// For each events in `events`, return the number of interactions it has as
    /// tallied by the [`interaction_tally`] table.
    #[tracing::instrument(skip_all)]
    pub async fn interactions<C: Connection>(
        db: &mut C,
        event_ids: impl ExactSizeIterator<Item = EventId>,
    ) -> Result<HashMap<EventId, InteractionTally>, DbErr> {
        if event_ids.len() == 0 {
            return Ok(HashMap::new());
        }

        let mut query = SelectStatement::new();
        query
            .columns([
                interaction_tally::Column::EventId,
                interaction_tally::Column::ReactionPositiveCount,
                interaction_tally::Column::ReactionNegativeCount,
                interaction_tally::Column::ReplyCount,
                interaction_tally::Column::RepostCount,
                interaction_tally::Column::QuoteCount,
            ])
            .cond_where(
                Expr::col(interaction_tally::Column::EventId.as_column_ref())
                    .eq_any(event_ids),
            )
            .from(interaction_tally::Entity);

        let rows = db.query_all(&query).await?;
        let map = rows
            .into_iter()
            .map(|row| -> Result<(EventId, InteractionTally), DbErr> {
                let event_id = row.try_get_by(0)?;
                let tally = InteractionTally {
                    reaction_positive: row.try_get_by(1)?,
                    reaction_negative: row.try_get_by(2)?,
                    replies: row.try_get_by(3)?,
                    reposts: row.try_get_by(4)?,
                    quotes: row.try_get_by(5)?,
                };
                Ok((event_id, tally))
            })
            .collect::<Result<HashMap<_, _>, _>>()?;
        Ok(map)
    }

    /// Get our estimate for the count of each `(emoji, positive)` reaction to
    /// the events specified by `event_keys`.
    /// Up to `limit` rows will be returned for each event key ordered by most
    /// popular to least.
    #[tracing::instrument(skip_all)]
    pub async fn tally_reactions<C: Connection>(
        db: &mut C,
        event_ids: impl ExactSizeIterator<Item = EventId>,
    ) -> Result<HashMap<EventId, Vec<ReactionTally>>, DbErr> {
        if event_ids.len() == 0 {
            return Ok(HashMap::new());
        }

        let mut query = SelectStatement::new();
        query
            .from(reaction::Entity)
            .expr_as(
                Expr::col(reaction::Column::OnPost.as_column_ref()),
                "on_post",
            )
            .expr_as(
                Expr::col(reaction::Column::Emoji.as_column_ref()),
                "emoji",
            )
            .expr_as(
                Expr::col(reaction::Column::Positive.as_column_ref()),
                "positive",
            )
            .expr_as(Expr::from(Func::count(Expr::col(Asterisk))), "count")
            .cond_where(
                Expr::col(reaction::Column::OnPost.as_column_ref())
                    .eq_any(event_ids),
            )
            .and_where(
                Expr::col(reaction::Column::Emoji.as_column_ref())
                    .is_not_null(),
            )
            .group_by_columns([
                reaction::Column::OnPost.as_column_ref(),
                reaction::Column::Emoji.as_column_ref(),
                reaction::Column::Positive.as_column_ref(),
            ]);

        let rows = db.query_all(&query).await?;
        let mut map = HashMap::new();
        for row in rows {
            let on_post = row.try_get_by(0)?;
            let tally = ReactionTally {
                emoji: row.try_get_by(1)?,
                positive: row.try_get_by(2)?,
                count: row.try_get_by::<i64, _>(3)? as i32,
            };
            let reactions: &mut Vec<ReactionTally> =
                map.entry(on_post).or_default();
            let idx = reactions.binary_search_by(|r| {
                (tally.count, &*tally.emoji, tally.positive)
                    .cmp(&(r.count, &*r.emoji, r.positive))
            });
            match idx {
                Ok(idx) | Err(idx) => reactions.insert(idx, tally),
            }
        }
        Ok(map)
    }

    /// Read the maintained `(upvote, downvote)` counts for a URL; `(0, 0)` if
    /// no reactions have been recorded for it yet.
    #[tracing::instrument(skip_all)]
    pub async fn get_attributed_reaction_summary<C: Connection>(
        db: &mut C,
        url: &str,
    ) -> Result<(i64, i64), DbErr> {
        let mut query = SelectStatement::new();
        query
            .column(attributed_to_reaction_summary::Column::UpvoteCount)
            .column(attributed_to_reaction_summary::Column::DownvoteCount)
            .from(attributed_to_reaction_summary::Entity)
            .cond_where(
                Expr::col(attributed_to_reaction_summary::Column::Url).eq(url),
            )
            .limit(1);
        db.query_one(&query).await.and_then(|row| match row {
            Some(row) => Ok((row.try_get_by(0)?, row.try_get_by(1)?)),
            None => Ok((0, 0)),
        })
    }

    #[tracing::instrument(skip_all)]
    pub async fn get_attributed_reactions<C: Connection>(
        db: &mut C,
        url: &str,
        limit: u64,
    ) -> Result<Vec<ReactionTally>, DbErr> {
        let mut query = SelectStatement::new();
        query
            .column(attributed_to_reaction::Column::Emoji)
            .column(attributed_to_reaction::Column::Positive)
            .expr(Expr::col(Asterisk).count())
            .from(attributed_to_reaction::Entity)
            .cond_where(
                Expr::col(attributed_to_reaction::Column::Url.as_column_ref())
                    .eq(url),
            )
            .group_by_columns([
                attributed_to_reaction::Column::Emoji,
                attributed_to_reaction::Column::Positive,
            ])
            .limit(limit);
        db.query_all(&query)
            .await?
            .into_iter()
            .map(|row| {
                Ok(ReactionTally {
                    emoji: row.try_get_by(0)?,
                    positive: row.try_get_by(1)?,
                    count: row.try_get_by::<i64, _>(2)? as i32,
                })
            })
            .collect()
    }
}

pub struct InteractionTally {
    pub reaction_positive: i64,
    pub reaction_negative: i64,
    pub replies: i64,
    pub reposts: i64,
    pub quotes: i64,
}
