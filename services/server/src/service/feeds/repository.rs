use ::entity::{
    application, attributed_to_post, attributed_to_reaction_summary, content,
    content_delete, content_label, content_post_attributed_url,
    content_reaction, event, follow, interaction_tally, profile, quote,
    reaction, reply, repost,
};
use polycentric_common::models::protos_v2::{SortAttributedToBy, SortPostsBy};
use polycentric_common::models::{collections, content_types};
use sea_orm::{
    Condition, FromQueryResult,
    entity::prelude::*,
    sea_query::{Expr, IntoCondition, PostgresQueryBuilder, Query as SeaQuery},
    *,
};
use sea_query::query::{CommonTableExpression, WithClause};
use sea_query::{Alias, Asterisk, Func, PgFunc, SelectStatement, UnionType};
use serde::{Deserialize, Serialize};
use tonic::Status;

use crate::config;
use crate::data::EventWithContentRow;
use crate::data::{Cursor, CursorFilter};
use crate::db::Connection;
use crate::service::events::TargetEventKey;
use crate::service::feeds::rpc::{get_post_quotes, get_post_reposts};
use crate::util::db::{CONTENT_PREFIX, EVENT_PREFIX, select_model_columns};

/// Application identifiers hidden from the global Explore feed.
///
/// TODO: temporary until there's a better way to keep Grayjay out of Explore.
const EXPLORE_HIDDEN_APPLICATIONS: &[&str] = &[
    "com.futo.platformplayer",
    "com.futo.platformplayer.d",
    "com.futo.platformplayer.playstore",
];

const FEED_COLLECTION: i16 = collections::FEED as i16;

/// Type used when ordering events by the create at column.
pub type EventCreatedAt = DateTimeWithTimeZone;

/// Number of interactions decayed over time (see the `reaction_count_decay` SQL
/// function).
///
/// NOTE: This is actually a `NUMERIC(20,11)`, but we don't have a big number
/// type and since we're not doing any arithmetic on it it doesn't really
/// matter.
pub type DecayedReactionCount = String;

// This type only exists to work around trying to get additional columns (e.g.
// the search rank) from SeaORM.
#[derive(Debug)]
pub struct ExploreEvent {
    pub event: event::Model,
    pub content: content::Model,
    /// Will default to zero if not returned.
    pub reactions: DecayedReactionCount,
}

impl TryGetableMany for ExploreEvent {
    fn try_get_many(
        res: &QueryResult,
        _: &str,
        _: &[String],
    ) -> Result<Self, TryGetError> {
        Self::try_get_many_by_index(res)
    }

    fn try_get_many_by_index(res: &QueryResult) -> Result<Self, TryGetError> {
        Ok(ExploreEvent {
            event: FromQueryResult::from_query_result(res, EVENT_PREFIX)?,
            content: FromQueryResult::from_query_result(res, CONTENT_PREFIX)?,
            // This column is only present if we order by top posts.
            reactions: res
                .try_get_by(REACTION_COUNT_COLUMN)
                .unwrap_or_else(|_| "0.0".to_owned()),
        })
    }
}

const REACTION_COUNT_COLUMN: &str = "reaction_count";

/// How to sort the post events.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum SortedBy {
    /// By created time.
    CreatedAt(DateTimeWithTimeZone),
    /// By the amount of reactions on it.
    ReactionCount(DecayedReactionCount),
}

impl SortedBy {
    fn matches(&self, sort_by: SortPostsBy) -> bool {
        match self {
            SortedBy::CreatedAt(_) => {
                sort_by == SortPostsBy::Default
                    || sort_by == SortPostsBy::Latest
            }
            SortedBy::ReactionCount(_) => sort_by == SortPostsBy::Top,
        }
    }

    fn as_db_value(&self) -> Expr {
        match self {
            SortedBy::CreatedAt(created_at) => Expr::from(*created_at),
            SortedBy::ReactionCount(count) => {
                Expr::cust_with_values("($1)::NUMERIC", [count])
            }
        }
    }
}

pub struct Query;

const CREATED_POSTS_ONLY: bool = true;
const ALL_INTERACTIONS: bool = false;

const OWN_POSTS: bool = true;
const NOT_OWN_POSTS: bool = false;

impl Query {
    /// Returns posts for the global Explore feed.
    #[tracing::instrument(skip_all)]
    pub async fn explore_feed<C: Connection>(
        db: &mut C,
        sort_by: SortPostsBy,
        limit: u64,
        cursor_filter: &CursorFilter<SortedBy>,
    ) -> Result<Vec<ExploreEvent>, Status> {
        Query::explore_posts(
            db,
            None,
            CREATED_POSTS_ONLY,
            OWN_POSTS,
            sort_by,
            limit,
            cursor_filter,
        )
        .await
    }

    /// Returns posts for the Following feed.
    #[tracing::instrument(skip_all)]
    pub async fn following_feed<C: Connection>(
        db: &mut C,
        for_identity: &str,
        sort_by: SortPostsBy,
        limit: u64,
        cursor_filter: &CursorFilter<SortedBy>,
    ) -> Result<Vec<ExploreEvent>, Status> {
        Query::explore_posts(
            db,
            Some(for_identity),
            CREATED_POSTS_ONLY,
            OWN_POSTS,
            sort_by,
            limit,
            cursor_filter,
        )
        .await
    }

    /// Returns posts for the Recommended / For You feed.
    #[tracing::instrument(skip_all)]
    pub async fn recommended_feed<C: Connection>(
        db: &mut C,
        for_identity: &str,
        sort_by: SortPostsBy,
        limit: u64,
        cursor_filter: &CursorFilter<SortedBy>,
    ) -> Result<Vec<ExploreEvent>, Status> {
        Query::explore_posts(
            db,
            Some(for_identity),
            ALL_INTERACTIONS,
            NOT_OWN_POSTS,
            sort_by,
            limit,
            cursor_filter,
        )
        .await
    }

    /// List post events for an explore feed.
    ///
    /// If `for_identity` is empty this will return the global Explore feed,
    /// otherwise a personal Following feed.
    ///
    /// If `posts_created_only` is true only posts created by an identity
    /// `for_identity` is following will be shown. If it's false any interaction
    /// (reaction, repost, etc.) by a followee will include the post.
    #[tracing::instrument(skip_all)]
    async fn explore_posts<C: Connection>(
        db: &mut C,
        for_identity: Option<&str>,
        posts_created_only: bool,
        include_own_posts: bool,
        sort_by: SortPostsBy,
        limit: u64,
        cursor_filter: &CursorFilter<SortedBy>,
    ) -> Result<Vec<ExploreEvent>, Status> {
        let mut query = SelectStatement::new();
        select_model_columns(&mut query, EVENT_PREFIX, event::Column::iter());
        select_model_columns(
            &mut query,
            CONTENT_PREFIX,
            content::Column::iter(),
        );

        if let Some(for_identity) = for_identity {
            // List of identities the `for_identity` is following and
            // themselves.
            let mut following_rows = SelectStatement::new();
            following_rows
                .column(follow::Column::Followee)
                .from(follow::Entity)
                .and_where(
                    Expr::col((follow::Entity, follow::Column::Follower))
                        .eq(for_identity),
                );
            if include_own_posts {
                following_rows.union(UnionType::All, {
                    let mut q = SelectStatement::new();
                    q.expr(Expr::value(for_identity));
                    q
                });
            }

            // Aggregated into a single array so it's computed once.
            const FOLLOWING_TABLE: &str = "following";
            const IDENTITIES_COLUMN: &str = "identities";
            let mut following = SelectStatement::new();
            following
                .expr_as(
                    PgFunc::array_agg(Expr::col(follow::Column::Followee)),
                    IDENTITIES_COLUMN,
                )
                .from_subquery(following_rows, "following_rows");

            let mut with = WithClause::new();
            let mut cte = CommonTableExpression::new();
            cte.table_name(FOLLOWING_TABLE).query(following);
            with.cte(cte);

            let mut select_following = SelectStatement::new();
            select_following
                .column(IDENTITIES_COLUMN)
                .from(FOLLOWING_TABLE);

            // `identity = ANY((SELECT identities FROM following)::TEXT[])`.
            let in_following = |identity: Expr| {
                identity.eq(PgFunc::any(Func::cast_as(
                    select_following.clone(),
                    "TEXT[]",
                )))
            };

            let mut relevant_events = SelectStatement::new();

            // Created by an identity the `for_identity` is following.
            relevant_events
                .column(event::Column::Id)
                .from(event::Entity)
                .cond_where(in_following(Expr::col((
                    event::Entity,
                    event::Column::Identity,
                ))))
                .and_where(
                    Expr::col(event::Column::Collection.as_column_ref())
                        .eq(Expr::Constant(collections::FEED.into())),
                );
            if include_own_posts {
                // But not the identity's own reposts.
                let content_type =
                    Expr::col((event::Entity, event::Column::ContentType));
                relevant_events.and_where(
                    Expr::col((event::Entity, event::Column::Identity))
                        .ne(for_identity)
                        .or(content_type.clone().is_null())
                        .or(content_type
                            .ne(Expr::Constant(content_types::REPOST.into()))),
                );
            }

            // Include additional interactions.
            if !posts_created_only {
                // Reacted on by an identity the `for_identity` is following.
                relevant_events.union(UnionType::Distinct, {
                    let mut q = SelectStatement::new();
                    q.column(reaction::Column::OnPost)
                        .from(reaction::Entity)
                        .and_where(in_following(Expr::col((
                            reaction::Entity,
                            reaction::Column::Identity,
                        ))));
                    q
                });
                // Reposted by an identity the `for_identity` is following.
                relevant_events.union(UnionType::Distinct, {
                    let mut q = SelectStatement::new();
                    q.column(repost::Column::Post)
                        .from(repost::Entity)
                        .and_where(in_following(Expr::col((
                            repost::Entity,
                            repost::Column::Identity,
                        ))));
                    q
                });
                // Quoted by an identity the `for_identity` is following.
                relevant_events.union(UnionType::Distinct, {
                    let mut q = SelectStatement::new();
                    q.column(quote::Column::Post)
                        .from(quote::Entity)
                        .and_where(in_following(Expr::col((
                            quote::Entity,
                            quote::Column::Identity,
                        ))));
                    q
                });
                // Replied to by an identity the `for_identity` is following.
                relevant_events.union(UnionType::Distinct, {
                    let mut q = SelectStatement::new();
                    q.column(reply::Column::Post)
                        .from(reply::Entity)
                        .and_where(in_following(Expr::col((
                            reply::Entity,
                            reply::Column::Identity,
                        ))));
                    q
                });
            }

            // Explicitly exclude any posts made by the user themselves.
            if !include_own_posts {
                query.cond_where(event::Column::Identity.ne(for_identity));
            }

            const RELEVANT_EVENT: &str = "relevant_event";
            let mut cte = CommonTableExpression::new();
            cte.table_name(RELEVANT_EVENT).query(relevant_events);
            with.cte(cte);
            query.with_cte(with);

            query.from(RELEVANT_EVENT).inner_join(
                event::Entity,
                Expr::col(event::Column::Id.as_column_ref())
                    .eq(Expr::col((RELEVANT_EVENT, "id"))),
            );
        } else {
            // Only posts, not reposts. Matches the `events_feed_posts_idx`
            // index.
            query
                .from(event::Entity)
                .cond_where(
                    Expr::col(event::Column::Collection.as_column_ref())
                        .eq(Expr::Constant(collections::FEED.into())),
                )
                .and_where(
                    Expr::col(event::Column::ContentType.as_column_ref())
                        .eq(Expr::Constant(content_types::POST.into())),
                );

            let application = application_join();
            query.left_join(application.to_tbl.clone(), application);
            let identifier =
                Expr::col(application::Column::Identifier.as_column_ref());
            // Temporary until we figure out a better way...
            query.and_where(
                identifier.clone().is_null().or(identifier
                    .is_not_in(EXPLORE_HIDDEN_APPLICATIONS.iter().copied())),
            );
        }

        let relation = content_join();
        query.inner_join(relation.to_tbl.clone(), relation);

        match sort_by {
            SortPostsBy::Default | SortPostsBy::Latest => {
                // For posts with a timestamp in the future we don't show them
                // in the feed as it can be exploited to always show at the top
                // of the latest feed.
                query.and_where(
                    Expr::col(event::Column::CreatedAt.as_column_ref())
                        .lte(Expr::current_timestamp()),
                );
            }
            SortPostsBy::Top => {
                query
                    .inner_join(
                        interaction_tally::Entity,
                        interaction_tally::Relation::Event.def().rev(),
                    )
                    // We can't decode numerics as we don't have a type for it,
                    // so we have to use floats, but those lose precision, so
                    // use a string instead.
                    .expr_as(
                        Func::cast_as(
                            Expr::col(
                                interaction_tally::Column::DecayedCount
                                    .as_column_ref(),
                            ),
                            "TEXT",
                        ),
                        REACTION_COUNT_COLUMN,
                    )
                    // Filter out posts that aren't relevant (anymore).
                    // Matches the `interaction_tally_decayed_count` index.
                    .cond_where(
                        Expr::col(
                            interaction_tally::Column::DecayedCount
                                .as_column_ref(),
                        )
                        .gt(Expr::Constant(0.0.into())),
                    );
            }
        }

        let order_column = sort_posts_by_column(sort_by);
        let forward = match cursor_filter {
            CursorFilter::Forward(cur) => {
                match cur {
                    Cursor::Start => { /* No filtering. */ }
                    Cursor::Mid(marker) => {
                        if !marker.sorted_by.matches(sort_by) {
                            return Err(Status::internal(
                                "wrong combination of sort_by and pagination parameters",
                            ));
                        }
                        query.cond_where(
                            Expr::tuple([
                                order_column.clone(),
                                Expr::col(event::Column::Id.as_column_ref()),
                            ])
                            .lt(Expr::tuple([
                                marker.sorted_by.as_db_value(),
                                Expr::from(marker.event_id),
                            ])),
                        );
                    }
                    Cursor::End => return Ok(Vec::new()),
                }
                true // Forwards.
            }
            CursorFilter::Backward(cur) => {
                match cur {
                    Cursor::Start => return Ok(Vec::new()),
                    Cursor::Mid(marker) => {
                        if !marker.sorted_by.matches(sort_by) {
                            return Err(Status::internal(
                                "wrong combination of sort_by and pagination parameters",
                            ));
                        }
                        query.cond_where(
                            Expr::tuple([
                                order_column.clone(),
                                Expr::col(event::Column::Id.as_column_ref()),
                            ])
                            .gt(Expr::tuple([
                                marker.sorted_by.as_db_value(),
                                Expr::from(marker.event_id),
                            ])),
                        );
                    }
                    Cursor::End => { /* No filtering. */ }
                }
                false // Backwards.
            }
        };
        let order = if forward { Order::Desc } else { Order::Asc };
        query
            .order_by_expr(order_column, order.clone())
            .order_by_expr(Expr::col(event::Column::Id.as_column_ref()), order)
            .limit(limit);

        db.query_all(&query)
            .await
            .and_then(|rows| {
                let rows = rows.into_iter().map(|row| {
                    ExploreEvent::try_get_many_by_index(&row)
                        .map_err(Into::into)
                });
                if forward {
                    rows.collect()
                } else {
                    rows.rev().collect()
                }
            })
            .map_err(|err| {
                tracing::warn!(error = %err, "failed to list feed events");
                Status::internal("internal server error")
            })
    }

    /// List events restricted to events authored by any of `identities`.
    /// Short-circuits with an empty Vec when the identity list is empty.
    #[tracing::instrument(skip_all)]
    pub async fn list_feed_events_by_identities<C: Connection>(
        db: &mut C,
        identities: Vec<String>,
        limit: u64,
        cursor_filter: &CursorFilter<EventCreatedAt>,
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        Self::do_list_feed_events(
            db,
            limit,
            Some(identities),
            None,
            cursor_filter,
        )
        .await
    }

    /// List events restricted to Feed posts attributed to `url` (via
    /// `Post.attributed_to[].link`). "Attributed to a URL" means an exact URL
    /// match, ignoring the other Link metadata.
    /// Short-circuits with an empty Vec when `url` is empty.
    #[tracing::instrument(skip_all)]
    pub async fn list_feed_events_by_attributed_url<C: Connection>(
        db: &mut C,
        url: String,
        limit: u64,
        cursor_filter: &CursorFilter<EventCreatedAt>,
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        Self::do_list_feed_events(db, limit, None, Some(url), cursor_filter)
            .await
    }

    #[tracing::instrument(skip_all)]
    async fn do_list_feed_events<C: Connection>(
        db: &mut C,
        limit: u64,
        only_identities: Option<Vec<String>>,
        only_attributed_url: Option<String>,
        cursor_filter: &CursorFilter<EventCreatedAt>,
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        let mut query = event::Entity::find()
            .select_also(content::Entity)
            .join(JoinType::LeftJoin, content_join())
            .filter(
                Expr::col(event::Column::Collection.as_column_ref())
                    .eq(Expr::Constant(FEED_COLLECTION.into())),
            );

        if let Some(identities) = only_identities {
            if identities.is_empty() {
                return Ok(Vec::new());
            }

            query = query.filter(event::Column::Identity.is_in(identities));
        }

        if let Some(url) = only_attributed_url {
            // Join content → content_post_attributed_url on content.id and
            // keep only events whose content is attributed to `url`.
            query = query
                .join(JoinType::InnerJoin, attributed_url_join())
                .filter(content_post_attributed_url::Column::Url.eq(url));
        }

        let columns = (event::Column::CreatedAt, event::Column::Id);
        let mut sea_cursor = query.cursor_by(columns);
        sea_cursor.desc();

        match cursor_filter {
            CursorFilter::Forward(cur) => {
                match cur {
                    Cursor::Start => {}
                    Cursor::Mid(marker) => {
                        sea_cursor.after(marker.values());
                    }
                    Cursor::End => return Ok(vec![]),
                }
                sea_cursor.first(limit);
            }
            CursorFilter::Backward(cur) => {
                match cur {
                    Cursor::Start => return Ok(vec![]),
                    Cursor::Mid(marker) => {
                        sea_cursor.before(marker.values());
                    }
                    Cursor::End => {}
                }
                sea_cursor.last(limit);
            }
        }

        sea_cursor.all(db).await
    }

    /// The URLs recent Feed posts are attributed to: most commenters first
    /// for `TopComments`, most net votes first for `TopVotes`, both decayed
    /// by age, otherwise latest post first.
    #[tracing::instrument(skip_all)]
    pub async fn attributed_urls<C: Connection>(
        db: &mut C,
        filter: AttributedUrlsFilter,
        sort_by: SortAttributedToBy,
        limit: u64,
        cursor_filter: &CursorFilter<AttributedUrlSortKey>,
    ) -> Result<Vec<AttributedUrl>, DbErr> {
        let AttributedUrlsFilter {
            within_days,
            only_applications,
            omit_applications,
        } = filter;
        let latest = Expr::from(Func::max(Expr::col("latest_event_id")));
        let url = Expr::col(("commenters", "url"));
        // Each commenter counts once, however much they post, and for less
        // as their latest post ages, as posts do on Explore.
        let decayed_commenter_count = match sort_by {
            SortAttributedToBy::TopComments => Some(Expr::from(Func::sum(
                Func::cust("decay_interaction_count")
                    .arg(Expr::Constant(0_i64.into()))
                    .arg(Expr::col("latest_at")),
            ))),
            SortAttributedToBy::Default
            | SortAttributedToBy::Latest
            | SortAttributedToBy::TopVotes => None,
        };
        // Net votes, decayed by the age of the URL's latest post.
        let decayed_vote_count = match sort_by {
            SortAttributedToBy::TopVotes => {
                let summary = attributed_to_reaction_summary::Entity;
                let net_votes = Expr::col((
                    summary,
                    attributed_to_reaction_summary::Column::UpvoteCount,
                ))
                .sub(Expr::col((
                    summary,
                    attributed_to_reaction_summary::Column::DownvoteCount,
                )));
                Some(Expr::from(
                    Func::cust("decay_interaction_count")
                        .arg(Func::coalesce([
                            Expr::from(Func::max(net_votes)),
                            Expr::Constant(0_i64.into()),
                        ]))
                        .arg(Func::max(Expr::col("latest_at"))),
                ))
            }
            SortAttributedToBy::Default
            | SortAttributedToBy::Latest
            | SortAttributedToBy::TopComments => None,
        };
        // A post can be attributed to several URLs, which then share their
        // latest event, so the URL is what makes the order unique.
        let key = decayed_commenter_count
            .iter()
            .chain(&decayed_vote_count)
            .cloned()
            .chain([latest.clone(), url.clone()]);
        let (forward, marker) = match cursor_filter {
            CursorFilter::Forward(Cursor::End)
            | CursorFilter::Backward(Cursor::Start) => return Ok(Vec::new()),
            CursorFilter::Forward(Cursor::Start) => (true, None),
            CursorFilter::Forward(Cursor::Mid(marker)) => (true, Some(marker)),
            CursorFilter::Backward(Cursor::Mid(marker)) => {
                (false, Some(marker))
            }
            CursorFilter::Backward(Cursor::End) => (false, None),
        };
        let since = chrono::Utc::now().fixed_offset()
            - chrono::Duration::days(within_days.into());
        let application = application_join();
        // One row for each identity posting about each URL.
        let attributed_url =
            Expr::col(attributed_to_post::Column::Url.as_column_ref());
        let created_at = Expr::col(event::Column::CreatedAt.as_column_ref());
        let mut commenters = SelectStatement::new();
        commenters
            .from(attributed_to_post::Entity)
            .inner_join(
                event::Entity,
                Expr::col(event::Column::Id.as_column_ref()).equals(
                    attributed_to_post::Column::EventId.as_column_ref(),
                ),
            )
            .expr_as(attributed_url.clone(), "url")
            .expr_as(Func::count(Expr::col(Asterisk)), "post_count")
            .expr_as(
                Func::max(Expr::col(event::Column::Id.as_column_ref())),
                "latest_event_id",
            )
            .expr_as(Func::max(created_at.clone()), "latest_at")
            .left_join(application.to_tbl.clone(), application)
            .and_where(created_at.gte(since))
            .add_group_by([
                attributed_url,
                Expr::col(event::Column::Identity.as_column_ref()),
            ]);

        let identifier =
            Expr::col(application::Column::Identifier.as_column_ref());
        if !only_applications.is_empty() {
            commenters.and_where(identifier.clone().is_in(only_applications));
        }
        if !omit_applications.is_empty() {
            commenters.and_where(
                identifier
                    .clone()
                    .is_null()
                    .or(identifier.is_not_in(omit_applications)),
            );
        }

        let mut query = SelectStatement::new();
        query
            .expr_as(url.clone(), "url")
            .expr_as(
                Func::cast_as(Func::sum(Expr::col("post_count")), "BIGINT"),
                "post_count",
            )
            .expr_as(latest, "latest_event_id")
            .expr_as(
                match &decayed_commenter_count {
                    Some(count) => {
                        Expr::from(Func::cast_as(count.clone(), "TEXT"))
                    }
                    None => Expr::Constant(None::<String>.into()),
                },
                "decayed_commenter_count",
            )
            .expr_as(
                match &decayed_vote_count {
                    Some(count) => {
                        Expr::from(Func::cast_as(count.clone(), "TEXT"))
                    }
                    None => Expr::Constant(None::<String>.into()),
                },
                "decayed_vote_count",
            )
            .from_subquery(commenters, "commenters")
            .add_group_by([url]);
        if decayed_vote_count.is_some() {
            query.left_join(
                attributed_to_reaction_summary::Entity,
                Expr::col((
                    attributed_to_reaction_summary::Entity,
                    attributed_to_reaction_summary::Column::Url,
                ))
                .equals(("commenters", "url")),
            );
        }

        if let Some(marker) = marker {
            let AttributedUrlSortKey {
                decayed_commenter_count: count_at,
                decayed_vote_count: votes_at,
                url: url_at,
            } = &marker.sorted_by;
            if count_at.is_some() != decayed_commenter_count.is_some()
                || votes_at.is_some() != decayed_vote_count.is_some()
            {
                return Err(DbErr::Custom(
                    "wrong combination of sort_by and pagination parameters"
                        .to_owned(),
                ));
            }
            let count_at = count_at
                .iter()
                .chain(votes_at)
                .map(|count| Expr::cust_with_values("($1)::NUMERIC", [count]));
            let at = Expr::tuple(count_at.chain([
                Expr::from(marker.event_id),
                Expr::from(url_at.as_str()),
            ]));
            let key = Expr::tuple(key.clone());
            query.and_having(if forward { key.lt(at) } else { key.gt(at) });
        }
        let order = if forward { Order::Desc } else { Order::Asc };
        for expr in key {
            query.order_by_expr(expr, order.clone());
        }
        query.limit(limit);

        let stmt = db.get_database_backend().build(&query);
        let mut rows = AttributedUrl::find_by_statement(stmt).all(db).await?;
        if !forward {
            rows.reverse();
        }
        Ok(rows)
    }

    /// The number of Feed posts attributed to `url`.
    #[tracing::instrument(skip_all)]
    pub async fn count_posts_attributed_to_url<C: Connection>(
        db: &mut C,
        url: String,
    ) -> Result<i64, DbErr> {
        let mut query = SelectStatement::new();
        query
            .expr(Func::count(Expr::col(Asterisk)))
            .from(attributed_to_post::Entity)
            .and_where(
                Expr::col(attributed_to_post::Column::Url.as_column_ref())
                    .eq(url),
            );
        let row = db.query_one(&query).await?;
        row.map_or(Ok(0), |row| row.try_get_by(0))
    }

    /// Bulk-fetch events (with joined content) by their EventKey
    /// tuples. Keys missing a `signed_by` are skipped. Used to hydrate
    /// referenced posts (quote / repost targets) as `event_hints`.
    #[tracing::instrument(skip_all)]
    pub async fn list_events_by_keys<C: Connection>(
        db: &mut C,
        keys: &[crate::service::proto::EventKey],
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        let mut filter = Condition::any();
        let mut any_added = false;
        for key in keys {
            let Some(signed_by) = key.signed_by.as_ref() else {
                continue;
            };
            filter = filter.add(
                Condition::all()
                    .add(event::Column::Collection.eq(key.collection as i16))
                    .add(event::Column::Identity.eq(key.identity.clone()))
                    .add(
                        event::Column::PublicKeyType
                            .eq(signed_by.key_type as i16),
                    )
                    .add(event::Column::PublicKey.eq(signed_by.key.clone()))
                    .add(event::Column::Sequence.eq(key.sequence as i64)),
            );
            any_added = true;
        }
        if !any_added {
            return Ok(Vec::new());
        }

        event::Entity::find()
            .select_also(content::Entity)
            .join(JoinType::LeftJoin, content_join())
            .filter(filter)
            .all(db)
            .await
    }

    /// Fetch label events that target any of `keys`. Only labels from
    /// the trusted moderator are returned, using a join through
    /// `content_label` → `content` → `events` to check the label
    /// author's identity. Returns empty when no moderator is configured.
    #[tracing::instrument(skip_all)]
    pub async fn list_labels_for_event_keys<C: Connection>(
        db: &mut C,
        keys: &[TargetEventKey],
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        let Some(moderator) = config::get().trusted_moderator.as_deref() else {
            return Ok(Vec::new());
        };

        if keys.is_empty() {
            return Ok(Vec::new());
        }

        // Create filtering clause for the relevant event keys
        let mut event_key_filter = Condition::any();
        for key in keys {
            event_key_filter = event_key_filter.add(
                Condition::all()
                    .add(
                        content_label::Column::EventKeyCollection
                            .eq(key.collection),
                    )
                    .add(
                        content_label::Column::EventKeyIdentity
                            .eq(key.identity.clone()),
                    )
                    .add(
                        content_label::Column::EventKeyPublicKeyType
                            .eq(key.public_key_type),
                    )
                    .add(
                        content_label::Column::EventKeyPublicKey
                            .eq(key.public_key.clone()),
                    )
                    .add(
                        content_label::Column::EventKeySequence
                            .eq(key.sequence),
                    ),
            );
        }

        // Join label information with the identity that signed the label,
        // then filter based on the event key filter constructed above. Also,
        // only select events from the trusted moderator identity
        let mut query = SeaQuery::select();
        query
            .column((content_label::Entity, content_label::Column::ContentId))
            .from(content_label::Entity)
            .inner_join(
                content::Entity,
                Expr::col((
                    content_label::Entity,
                    content_label::Column::ContentId,
                ))
                .equals((content::Entity, content::Column::Id)),
            )
            .inner_join(
                event::Entity,
                Expr::col((event::Entity, event::Column::ContentDigestType))
                    .equals((content::Entity, content::Column::DigestType))
                    .and(
                        Expr::col((
                            event::Entity,
                            event::Column::ContentDigestBytes,
                        ))
                        .equals((
                            content::Entity,
                            content::Column::DigestBytes,
                        )),
                    ),
            )
            .and_where(
                Expr::col((event::Entity, event::Column::Identity))
                    .eq(moderator.to_owned()),
            )
            .and_where(event_key_filter.into());

        // Build the query
        let (sql, values) = query.build(PostgresQueryBuilder);
        let stmt = Statement::from_sql_and_values(
            db.get_database_backend(),
            &sql,
            values,
        );

        // Collect the content IDs that match the query
        #[derive(Debug, FromQueryResult)]
        struct LabelContentId {
            content_id: i64,
        }
        let label_ids: Vec<LabelContentId> =
            LabelContentId::find_by_statement(stmt).all(db).await?;
        let mut content_ids: Vec<i64> =
            label_ids.into_iter().map(|r| r.content_id).collect();
        content_ids.sort_unstable();
        content_ids.dedup();

        if content_ids.is_empty() {
            return Ok(Vec::new());
        }

        // Return event entities that match the content IDs
        event::Entity::find()
            .select_also(content::Entity)
            .join(JoinType::LeftJoin, content_join())
            .filter(content::Column::Id.is_in(content_ids))
            .all(db)
            .await
    }

    /// Look up a single event (with joined content) by its EventKey tuple.
    #[tracing::instrument(skip_all)]
    pub async fn find_event_by_key<C: Connection>(
        db: &mut C,
        collection: i16,
        identity: String,
        public_key_type: i16,
        public_key: Vec<u8>,
        sequence: i64,
    ) -> Result<Option<EventWithContentRow>, DbErr> {
        event::Entity::find()
            .select_also(content::Entity)
            .join(JoinType::LeftJoin, content_join())
            .filter(event::Column::Collection.eq(collection))
            .filter(event::Column::Identity.eq(identity))
            .filter(event::Column::PublicKeyType.eq(public_key_type))
            .filter(event::Column::PublicKey.eq(public_key))
            .filter(event::Column::Sequence.eq(sequence))
            .one(db)
            .await
    }

    /// Return the latest PROFILE event per identity for each of `identities`.
    #[tracing::instrument(skip_all)]
    pub async fn list_latest_profiles_for_identities<C: Connection>(
        db: &mut C,
        identities: Vec<String>,
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        if identities.is_empty() {
            return Ok(Vec::new());
        }

        let mut query = profile::Entity::find().select_only();
        select_model_columns(
            QuerySelect::query(&mut query),
            "A_", // NOTE: required for typed_query below.
            event::Column::iter(),
        );
        select_model_columns(
            QuerySelect::query(&mut query),
            "B_", // NOTE: required for typed_query below.
            content::Column::iter(),
        );
        query = query
            .inner_join(event::Entity)
            .join(JoinType::InnerJoin, content_join())
            .filter(profile::Column::Identity.eq_any(identities));

        let mut typed_query =
            event::Entity::find().select_also(content::Entity);
        *QueryTrait::query(&mut typed_query) = query.into_query();
        typed_query.all(db).await
    }

    /// Bulk-fetch event rows by primary key, joining content. Order of the
    /// returned Vec is unspecified — caller reorders against the input list.
    #[tracing::instrument(skip_all)]
    pub async fn list_events_by_ids<C: Connection>(
        db: &mut C,
        ids: Vec<i64>,
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        event::Entity::find()
            .select_also(content::Entity)
            .join(JoinType::LeftJoin, content_join())
            .filter(event::Column::Id.is_in(ids))
            .all(db)
            .await
    }

    /// Return ids (and height) of ancestors
    #[tracing::instrument(skip_all)]
    pub async fn list_ancestor_refs<C: Connection>(
        db: &mut C,
        subject_event_id: i64,
        max_height: i32,
    ) -> Result<Vec<AncestorRef>, DbErr> {
        let stmt = Statement::from_sql_and_values(
            db.get_database_backend(),
            r#"
            WITH RECURSIVE ancestor(event_id, height) AS (
                SELECT pe.id, 1
                FROM events sub_e
                INNER JOIN content sub_c
                    ON sub_c.digest_type = sub_e.content_digest_type
                    AND sub_c.digest_bytes = sub_e.content_digest_bytes
                INNER JOIN content_post sub_cp
                    ON sub_cp.content_id = sub_c.id
                INNER JOIN events pe
                    ON pe.collection = sub_cp.reply_parent_collection
                    AND pe.identity = sub_cp.reply_parent_identity
                    AND pe.public_key_type = sub_cp.reply_parent_public_key_type
                    AND pe.public_key = sub_cp.reply_parent_public_key
                    AND pe.sequence = sub_cp.reply_parent_sequence
                WHERE sub_e.id = $1
                    -- Filter out self-referencing events (see #2705).
                    AND pe.id != $1

                UNION ALL

                SELECT npe.id, a.height + 1
                FROM ancestor a
                INNER JOIN events ae ON ae.id = a.event_id
                INNER JOIN content ac
                    ON ac.digest_type = ae.content_digest_type
                    AND ac.digest_bytes = ae.content_digest_bytes
                INNER JOIN content_post acp
                    ON acp.content_id = ac.id
                INNER JOIN events npe
                    ON npe.collection = acp.reply_parent_collection
                    AND npe.identity = acp.reply_parent_identity
                    AND npe.public_key_type = acp.reply_parent_public_key_type
                    AND npe.public_key = acp.reply_parent_public_key
                    AND npe.sequence = acp.reply_parent_sequence
                WHERE a.height < $2
                    -- Filter out self-referencing events (see #2705).
                    AND npe.id != $1
            )
            SELECT DISTINCT ON (event_id) event_id, height
            FROM ancestor
            ORDER BY event_id, height DESC
            "#,
            vec![subject_event_id.into(), max_height.into()],
        );
        AncestorRef::find_by_statement(stmt).all(db).await
    }

    /// Return every descendant of the subject as `(event_id, parent_event_id,
    /// depth)`, ordered (depth ASC, created_at DESC) so per-parent groupings
    /// come newest-first. Caller applies branching/sort/flatten.
    #[tracing::instrument(skip_all)]
    pub async fn list_descendant_refs<C: Connection>(
        db: &mut C,
        subject_event_id: i64,
        max_depth: i32,
        limit: u64,
    ) -> Result<Vec<DescendantRef>, DbErr> {
        let stmt = Statement::from_sql_and_values(
            db.get_database_backend(),
            r#"
            WITH RECURSIVE descendant(event_id, parent_event_id, depth, created_at) AS (
                SELECT reply.id, events.id, 1, reply.created_at
                FROM events
                INNER JOIN content_post ON
                        content_post.reply_parent_collection = events.collection
                    AND content_post.reply_parent_identity = events.identity
                    AND content_post.reply_parent_public_key_type = events.public_key_type
                    AND content_post.reply_parent_public_key = events.public_key
                    AND content_post.reply_parent_sequence = events.sequence
                INNER JOIN content ON content.id = content_post.content_id
                INNER JOIN events AS reply ON
                        reply.content_digest_type = content.digest_type
                    AND reply.content_digest_bytes = content.digest_bytes
                WHERE events.id = $1
                    -- Filter out self-referencing events (see #2705).
                    AND reply.id != $1

                UNION ALL

                SELECT reply.id, descendant.event_id, descendant.depth + 1, reply.created_at
                FROM descendant
                INNER JOIN events ON events.id = descendant.event_id
                INNER JOIN content_post ON
                        content_post.reply_parent_collection = events.collection
                    AND content_post.reply_parent_identity = events.identity
                    AND content_post.reply_parent_public_key_type = events.public_key_type
                    AND content_post.reply_parent_public_key = events.public_key
                    AND content_post.reply_parent_sequence = events.sequence
                INNER JOIN content ON content.id = content_post.content_id
                INNER JOIN events AS reply ON
                        reply.content_digest_type = content.digest_type
                    AND reply.content_digest_bytes = content.digest_bytes
                WHERE descendant.depth < $2
                    -- Filter out self-referencing events (see #2705).
                    AND reply.id != $1
            )
            SELECT DISTINCT ON (event_id) event_id, parent_event_id
            FROM descendant
            ORDER BY event_id, depth ASC, created_at DESC
            LIMIT $3
            "#,
            vec![
                subject_event_id.into(),
                max_depth.into(),
                (limit as i64).into(),
            ],
        );
        DescendantRef::find_by_statement(stmt).all(db).await
    }

    /// List feed events at a given sequence by a given identity.
    /// This is useful when we don't know the full signing key.
    #[tracing::instrument(skip_all)]
    pub(super) async fn list_events_at_sequence<C: Connection>(
        db: &mut C,
        identity: &str,
        sequence: u64,
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        event::Entity::find()
            .select_also(content::Entity)
            .join(JoinType::InnerJoin, content_join())
            // Apply the requested filters.
            .filter(event::Column::Collection.eq(FEED_COLLECTION))
            .filter(event::Column::Identity.eq(identity))
            .filter(event::Column::Sequence.eq(sequence))
            // We should only be returning at most a couple candidates, but
            // we'll add a bound just in case.
            .limit(50)
            .all(db)
            .await
    }

    /// Get up to `limit` reaction events for the target post.
    /// Fetches in order of most-recent to least-recent so that we don't fetch
    /// outdated reactions from a user that have been superseded without also
    /// getting the newest one.
    /// Optionally, filter events to only include reactions with `emoji`.
    #[tracing::instrument(skip_all)]
    pub async fn get_reactions<C: Connection>(
        db: &mut C,
        target: &TargetEventKey,
        emoji: Option<&str>,
        limit: u64,
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        let mut query = event::Entity::find()
            .select_also(content::Entity)
            // Include content and reaction information:
            .join(JoinType::InnerJoin, content_join())
            .join(
                JoinType::InnerJoin,
                content::Entity::belongs_to(content_reaction::Entity)
                    .from(content::Column::Id)
                    .to(content_reaction::Column::ContentId)
                    .into(),
            )
            // Keep only reactions targetting the requested post:
            .filter(
                content_reaction::Column::EventKeyCollection
                    .eq(target.collection),
            )
            .filter(
                content_reaction::Column::EventKeyIdentity
                    .eq(target.identity.clone()),
            )
            .filter(
                content_reaction::Column::EventKeyPublicKeyType
                    .eq(target.public_key_type),
            )
            .filter(
                content_reaction::Column::EventKeyPublicKey
                    .eq(target.public_key.clone()),
            )
            .filter(
                content_reaction::Column::EventKeySequence.eq(target.sequence),
            )
            // Deterministically sort by newest
            .order_by_desc(event::Column::CreatedAt)
            .order_by_desc(event::Column::Id);

        // TODO: this is currently buggy when a user creates a new reaction
        // without deleting the old one.
        // We may filter out the newest reaction and send back an outdated reaction.
        // With no tombstone, it will be rendered as active.
        if let Some(emoji) = emoji {
            query = query.filter(content_reaction::Column::Emoji.eq(emoji));
        }

        query.limit(limit).all(db).await
    }

    #[tracing::instrument(skip_all)]
    pub async fn quotes<C: Connection>(
        db: &mut C,
        post: &TargetEventKey,
        cursor: &CursorFilter<get_post_quotes::SortedBy>,
        limit: u64,
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        let mut query = event::Entity::find()
            .select_also(content::Entity)
            .join(JoinType::InnerJoin, content_join())
            .join(
                JoinType::InnerJoin,
                event::Entity::belongs_to(quote::Entity)
                    .from(event::Column::Id)
                    .to(quote::Column::EventId)
                    .into(),
            )
            // Filter quote to the specific post.
            .filter(
                Expr::col(quote::Column::Post.as_column_ref()).eq(
                    Expr::SubQuery(
                        None,
                        Box::new(
                            event::Entity::find_by_event_key((
                                post.collection,
                                post.identity.clone(),
                                post.public_key_type,
                                post.public_key.clone(),
                                post.sequence,
                            ))
                            .select_only()
                            .column(event::Column::Id)
                            .into_query()
                            .into(),
                        ),
                    ),
                ),
            );

        let forward = match cursor {
            CursorFilter::Forward(cur) => {
                match cur {
                    Cursor::Start => { /* No filtering. */ }
                    Cursor::Mid(marker) => {
                        query = query.filter(
                            Expr::col(quote::Column::EventId.as_column_ref())
                                .lt(Expr::from(marker.event_id)),
                        );
                    }
                    Cursor::End => return Ok(Vec::new()),
                }
                true // Forwards.
            }
            CursorFilter::Backward(cur) => {
                match cur {
                    Cursor::Start => return Ok(Vec::new()),
                    Cursor::Mid(marker) => {
                        query = query.filter(
                            Expr::col(quote::Column::EventId.as_column_ref())
                                .gt(Expr::from(marker.event_id)),
                        );
                    }
                    Cursor::End => { /* No filtering. */ }
                }
                false // Backwards.
            }
        };
        let order = if forward { Order::Desc } else { Order::Asc };
        query = query
            .order_by(Expr::col(quote::Column::EventId.as_column_ref()), order)
            .limit(limit);

        let mut results = query.all(db).await?;
        if !forward {
            results.reverse()
        };
        Ok(results)
    }

    #[tracing::instrument(skip_all)]
    pub async fn reposts<C: Connection>(
        db: &mut C,
        post: &TargetEventKey,
        cursor: &CursorFilter<get_post_reposts::SortedBy>,
        limit: u64,
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        let mut query = event::Entity::find()
            .select_also(content::Entity)
            .join(JoinType::InnerJoin, content_join())
            .join(
                JoinType::InnerJoin,
                event::Entity::belongs_to(repost::Entity)
                    .from(event::Column::Id)
                    .to(repost::Column::EventId)
                    .into(),
            )
            // Filter repost to the specific post.
            .filter(
                Expr::col(repost::Column::Post.as_column_ref()).eq(
                    Expr::SubQuery(
                        None,
                        Box::new(
                            event::Entity::find_by_event_key((
                                post.collection,
                                post.identity.clone(),
                                post.public_key_type,
                                post.public_key.clone(),
                                post.sequence,
                            ))
                            .select_only()
                            .column(event::Column::Id)
                            .into_query()
                            .into(),
                        ),
                    ),
                ),
            );

        let forward = match cursor {
            CursorFilter::Forward(cur) => {
                match cur {
                    Cursor::Start => { /* No filtering. */ }
                    Cursor::Mid(marker) => {
                        query = query.filter(
                            Expr::col(repost::Column::EventId.as_column_ref())
                                .lt(Expr::from(marker.event_id)),
                        );
                    }
                    Cursor::End => return Ok(Vec::new()),
                }
                true // Forwards.
            }
            CursorFilter::Backward(cur) => {
                match cur {
                    Cursor::Start => return Ok(Vec::new()),
                    Cursor::Mid(marker) => {
                        query = query.filter(
                            Expr::col(repost::Column::EventId.as_column_ref())
                                .gt(Expr::from(marker.event_id)),
                        );
                    }
                    Cursor::End => { /* No filtering. */ }
                }
                false // Backwards.
            }
        };
        let order = if forward { Order::Desc } else { Order::Asc };
        query = query
            .order_by(Expr::col(repost::Column::EventId.as_column_ref()), order)
            .limit(limit);

        let mut results = query.all(db).await?;
        if !forward {
            results.reverse()
        };
        Ok(results)
    }
}

/// Relation joining a content row to its attributed-URL rows on content.id.
/// Used to filter feed events down to those attributed to a given URL.
pub(crate) fn attributed_url_join() -> RelationDef {
    content::Entity::has_many(content_post_attributed_url::Entity)
        .from(content::Column::Id)
        .to(content_post_attributed_url::Column::ContentId)
        .into()
}

/// Relation joining an event to the application that created it.
pub(crate) fn application_join() -> RelationDef {
    event::Entity::belongs_to(application::Entity)
        .from(event::Column::ApplicationId)
        .to(application::Column::Id)
        .into()
}

/// Relation joining an event to its content row on (digest_type, digest_bytes).
pub(crate) fn content_join() -> RelationDef {
    event::Entity::belongs_to(content::Entity)
        .from(event::Column::ContentDigestType)
        .to(content::Column::DigestType)
        .on_condition(|event_tbl, content_tbl| {
            Expr::col((event_tbl, event::Column::ContentDigestBytes))
                .equals((content_tbl, content::Column::DigestBytes))
                .into_condition()
        })
        .into()
}

fn sort_posts_by_column(sort_by: SortPostsBy) -> Expr {
    match sort_by {
        SortPostsBy::Default | SortPostsBy::Latest => {
            Expr::col(event::Column::CreatedAt.as_column_ref())
        }
        SortPostsBy::Top => {
            Expr::col(interaction_tally::Column::DecayedCount.as_column_ref())
        }
    }
}

/// Subquery of the deletes of the outer query's event by its own identity.
pub(crate) fn deletes_by_author() -> SelectStatement {
    let delete_content = Alias::new("delete_content");
    let delete_event = Alias::new("delete_event");

    let mut query = SelectStatement::new();
    query
        .expr(Expr::Constant(true.into()))
        .from(content_delete::Entity)
        .join_as(
            JoinType::InnerJoin,
            content::Entity,
            delete_content.clone(),
            Expr::col((delete_content.clone(), content::Column::Id)).equals((
                content_delete::Entity,
                content_delete::Column::ContentId,
            )),
        )
        .join_as(
            JoinType::InnerJoin,
            event::Entity,
            delete_event.clone(),
            Expr::col((delete_event.clone(), event::Column::ContentDigestType))
                .equals((delete_content.clone(), content::Column::DigestType))
                .and(
                    Expr::col((
                        delete_event.clone(),
                        event::Column::ContentDigestBytes,
                    ))
                    .equals((delete_content, content::Column::DigestBytes)),
                ),
        )
        .and_where(
            Expr::col((delete_event, event::Column::Identity))
                .equals((event::Entity, event::Column::Identity)),
        );
    for (key, of_event) in [
        (
            content_delete::Column::EventKeyCollection,
            event::Column::Collection,
        ),
        (
            content_delete::Column::EventKeyIdentity,
            event::Column::Identity,
        ),
        (
            content_delete::Column::EventKeyPublicKeyType,
            event::Column::PublicKeyType,
        ),
        (
            content_delete::Column::EventKeyPublicKey,
            event::Column::PublicKey,
        ),
        (
            content_delete::Column::EventKeySequence,
            event::Column::Sequence,
        ),
    ] {
        query.and_where(
            Expr::col((content_delete::Entity, key))
                .equals((event::Entity, of_event)),
        );
    }
    query
}

/// What [`Query::attributed_urls`] sorts by, next to the event id of each
/// URL's latest post.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AttributedUrlSortKey {
    /// Only when sorted by `SortAttributedToBy::TopComments`.
    pub decayed_commenter_count: Option<DecayedReactionCount>,
    /// Only when sorted by `SortAttributedToBy::TopVotes`.
    #[serde(default)]
    pub decayed_vote_count: Option<DecayedReactionCount>,
    pub url: String,
}

/// Which posts count towards [`Query::attributed_urls`].
#[derive(Clone)]
pub struct AttributedUrlsFilter {
    /// How far back posts count.
    pub within_days: i32,
    /// Application identifiers. Empty allows every application.
    pub only_applications: Vec<String>,
    pub omit_applications: Vec<String>,
}

#[derive(Debug, FromQueryResult)]
pub struct AttributedUrl {
    pub url: String,
    pub post_count: i64,
    /// The latest post attributed to the URL.
    pub latest_event_id: i64,
    /// Only when sorted by `SortAttributedToBy::TopComments`.
    pub decayed_commenter_count: Option<DecayedReactionCount>,
    /// Only when sorted by `SortAttributedToBy::TopVotes`.
    pub decayed_vote_count: Option<DecayedReactionCount>,
}

#[derive(Debug, FromQueryResult)]
pub struct AncestorRef {
    pub event_id: i64,
}

#[derive(Debug, FromQueryResult)]
pub struct DescendantRef {
    pub event_id: i64,
    pub parent_event_id: i64,
}
