use ::entity::{
    application, block, calendar_event_rsvp, content, content_calendar_event,
    content_calendar_event_host, content_delete, event, follow,
    interaction_tally, notification, profile, quote, reaction, reply, repost,
};
use polycentric_common::models::protos_v2::content::ContentBody;
use polycentric_common::models::protos_v2::{
    Application, Block, CalendarEventRsvp, CalendarEventRsvpStatus, Content,
    ContentDigest, Delete, EventKey, Follow, Post, ProfileUpdate, Reaction,
    Repost,
};
use polycentric_common::models::{collections, content_types};
use sea_orm::sea_query::{
    CommonTableExpression, DeleteStatement, Expr, Func, InsertStatement,
    IntoCondition, IntoTableRef, OnConflict, ReturningClause, SelectExpr,
    SelectStatement, SubQueryStatement, UnionType, UpdateStatement, WithClause,
};
use sea_orm::*;
use tonic::Status;

use crate::db::Connection;
use crate::db::fns::{decay_interaction_count, decay_interaction_count1};
use crate::service::calendar::repository::ends_at;
use crate::service::content::content_repository::Mutation as ContentRepository;
use crate::service::content::repository::Mutation as ContentChildRepository;
use crate::service::content::repository::{EventKeyParts, split_event_key};

const COLLECTION_FEED: i16 = collections::FEED as i16;
const COLLECTION_PROFILE: i16 = collections::PROFILE as i16;
const COLLECTION_SOCIAL: i16 = collections::SOCIAL_GRAPH as i16;
const COLLECTION_INTERACTIONS: i16 = collections::INTERACTIONS as i16;
const COLLECTION_CALENDAR: i16 = collections::CALENDAR as i16;

pub struct Query;

impl Query {
    #[allow(clippy::too_many_arguments)]
    #[tracing::instrument(skip_all)]
    pub async fn list_events<C: Connection>(
        db: &mut C,
        mut limit: Option<u64>,
        collection: Option<i32>,
        identity: String,
        signed_by: Option<crate::service::proto::PublicKey>,
        sequence_gt: Option<i64>,
        sequence_lt: Option<i64>,
        heads: Vec<EventKey>,
    ) -> Result<Vec<(event::Model, Option<content::Model>)>, DbErr> {
        if limit > Some(200) || limit.is_none() {
            limit = Some(200);
        }

        let mut query = event::Entity::find()
            .select_also(content::Entity)
            .join(
                JoinType::LeftJoin,
                event::Entity::belongs_to(content::Entity)
                    .from(event::Column::ContentDigestType)
                    .to(content::Column::DigestType)
                    .on_condition(|event_tbl, content_tbl| {
                        Expr::col((
                            event_tbl,
                            event::Column::ContentDigestBytes,
                        ))
                        .equals((content_tbl, content::Column::DigestBytes))
                        .into_condition()
                    })
                    .into(),
            )
            .filter(event::Column::Identity.eq(identity));

        if let Some(c) = collection {
            query = query.filter(event::Column::Collection.eq(c as i16));
        }

        if let Some(pk) = signed_by {
            query = query.filter(
                Condition::all()
                    .add(event::Column::PublicKeyType.eq(pk.key_type as i16))
                    .add(event::Column::PublicKey.eq(pk.key)),
            );
        }

        if let Some(gt) = sequence_gt {
            query = query.filter(event::Column::Sequence.gt(gt));
        }

        if let Some(lt) = sequence_lt {
            query = query.filter(event::Column::Sequence.lt(lt));
        }

        for head in heads {
            let Some(signer) = head.signed_by else {
                continue;
            };

            // Require the event to either
            // (1) mismatch the head's collection, signer, or identity
            // (2) have a larger sequence number than the head
            query = query.filter(
                Condition::any()
                    .add(event::Column::Collection.ne(head.collection as i16))
                    .add(event::Column::Identity.ne(head.identity))
                    .add(
                        event::Column::PublicKeyType.ne(signer.key_type as i16),
                    )
                    .add(event::Column::PublicKey.ne(signer.key))
                    .add(event::Column::Sequence.gt(head.sequence as i64)),
            )
        }

        query
            .order_by_desc(event::Column::Sequence)
            .limit(limit)
            .all(db)
            .await
    }

    /// Find the latest sequence numbers for an identity
    #[tracing::instrument(skip_all)]
    pub async fn list_heads<C: Connection>(
        db: &mut C,
        identity: &str,
    ) -> Result<Vec<HeadInfoRow>, DbErr> {
        event::Entity::find()
            .select_only()
            .filter(event::Column::Identity.eq(identity))
            .column(event::Column::PublicKeyType)
            .column(event::Column::PublicKey)
            .column(event::Column::Collection)
            .column_as(event::Column::Sequence.max(), "max_seq")
            .group_by(event::Column::PublicKeyType)
            .group_by(event::Column::PublicKey)
            .group_by(event::Column::Collection)
            .into_model::<HeadInfoRow>()
            .all(db)
            .await
    }
}

#[derive(Debug, FromQueryResult)]
pub struct HeadInfoRow {
    pub public_key_type: i16,
    pub public_key: Vec<u8>,
    pub collection: i16,
    pub max_seq: i64,
}

pub struct Mutation;

impl Mutation {
    /// Find or create the `application` for `app`, returning its id.
    #[tracing::instrument(skip_all)]
    pub async fn application_id<C: Connection>(
        db: &mut C,
        app: &Application,
    ) -> Result<i32, DbErr> {
        // NOTE: this query is carefully optimised for the common case where the
        // application is known and we just need the id.

        let mut with = WithClause::new();

        // Common case where the application already exists and we simply
        // retrieve the id.
        let mut select_existing_app = SelectStatement::new();
        select_existing_app
            .column(application::Column::Id)
            .from(application::Entity)
            .and_where(
                Expr::col(application::Column::Name.as_column_ref())
                    .eq(&*app.name),
            )
            .and_where(
                Expr::col(application::Column::Identifier.as_column_ref())
                    .eq(&*app.id),
            )
            .and_where(
                Expr::col(application::Column::Version.as_column_ref())
                    .eq(&*app.version),
            )
            .and_where(
                Expr::col(application::Column::Url.as_column_ref())
                    .eq(&*app.url),
            );
        let mut cte = CommonTableExpression::new();
        const EXISTING_APP: &str = "existing_app";
        cte.table_name(EXISTING_APP).query(select_existing_app);
        with.cte(cte);

        // Uncommon case where we need to insert the application data.
        let mut insert_new_app = InsertStatement::new();
        insert_new_app
            .into_table(application::Entity)
            .columns([
                application::Column::Name,
                application::Column::Identifier,
                application::Column::Version,
                application::Column::Url,
            ])
            // Don't (try to) insert when we found an existing app.
            .select_from({
                let mut q = SelectStatement::new();
                q
                    // Reuse the variables from above.
                    .expr(Expr::cust("$1"))
                    .expr(Expr::cust("$2"))
                    .expr(Expr::cust("$3"))
                    .expr(Expr::cust("$4"))
                    .cond_where(Expr::not_exists({
                        let mut q = SelectStatement::new();
                        q.expr(Expr::Constant(true.into())).from(EXISTING_APP);
                        q
                    }));
                q
            })
            .map_err(|err| {
                DbErr::Custom(format!("incorrect amount of values: {err}"))
            })?
            .on_conflict({
                let mut c = OnConflict::new();
                c.do_nothing();
                c
            })
            .returning_col(application::Column::Id);
        let mut cte = CommonTableExpression::new();
        const NEW_APP: &str = "new_app";
        cte.table_name(NEW_APP).query(insert_new_app);
        with.cte(cte);

        let mut query = SelectStatement::new();
        query
            .column(application::Column::Id)
            .from(EXISTING_APP)
            .union(UnionType::Distinct, {
                let mut q = SelectStatement::new();
                q.column(application::Column::Id).from(NEW_APP);
                q
            });
        let query = query.with(with);

        match db.query_one(&query).await? {
            Some(row) => row.try_get_by(0),
            None => {
                // Due to the use of Read Committed transaction isolation level
                // (the default) it is possible to not SELECT the application id
                // and also conflict when inserting it, resulting in hitting
                // this branch where we don't have an id.
                // We simply try the query again, which fixes this unlikely race
                // condition.
                if let Some(row) = db.query_one(&query).await? {
                    return row.try_get_by(0);
                }

                Err(DbErr::Custom(
                    "failed to get or insert application".to_owned(),
                ))
            }
        }
    }

    /// Store an event and it's content.
    ///
    /// Returns `None` if the event was already stored. Returns `Some` with a
    /// vector of identities who will receive a notification and will need to be
    /// notified.
    #[tracing::instrument(skip_all)]
    pub async fn add_event<C: Connection>(
        db: &mut C,
        event: event::ActiveModel,
        decoded_content: Option<(&[u8], Content, &ContentDigest)>,
    ) -> Result<Option<Vec<String>>, Status> {
        // We're going to build one big query using Common Table Expressions
        // (CTE) store everything related to a single event in one query. We do
        // this for performance reasons.
        //
        // NOTE: data-modifying statement must be at the top level for Postgres,
        // so various sub-queries add to this.
        let mut with = WithClause::new();
        with.recursive(false);

        // Store the event itself into the `events` table.
        const INSERTED_EVENT: &str = "inserted_event";
        let mut insert_event = event::Entity::insert(event).into_query();
        insert_event.returning_all();
        let mut cte = CommonTableExpression::new();
        cte.table_name(INSERTED_EVENT).query(insert_event);
        with.cte(cte);

        // Query for identities we need to notify about notifications. Starts as
        // an empty list, UNIONed by event specific queries to extend it.
        let mut identities_to_notify = SelectStatement::new();
        identities_to_notify
            .expr(Func::cust("UNNEST").arg(Expr::cust("ARRAY[]::TEXT[]")));

        if let Some((serialized_bytes, content, digest)) = decoded_content {
            // Store the content of the event, if not already stored (for an
            // event with the same content).
            const INSERTED_CONTENT: &str = "inserted_content";
            let insert_content =
                ContentRepository::add_content_query(serialized_bytes, digest);
            let mut cte = CommonTableExpression::new();
            cte.table_name(INSERTED_CONTENT).query(insert_content);
            with.cte(cte);

            if let Some(content_body) = content.content_body {
                // Update cache tables.
                let event_id_identity = (
                    INSERTED_EVENT.into(),
                    event::Column::Id.into(),
                    event::Column::Identity.into(),
                );
                let maybe_query = Mutation::update_cache_query(
                    &mut with,
                    &mut identities_to_notify,
                    &content_body,
                    event_id_identity,
                ).map_err(|err| {
                    tracing::error!(error = %err, "failed to create query to update cache tables");
                    Status::internal("internal server error")
                })?;
                if let Some(query) = maybe_query {
                    let mut cte = CommonTableExpression::new();
                    cte.table_name("inserted_cache").query(query);
                    with.cte(cte);
                }

                // Store the decoded body of the content.
                let content_id =
                    (INSERTED_CONTENT.into(), content::Column::Id.into());
                let event_identity =
                    (INSERTED_EVENT.into(), event::Column::Identity.into());
                if let Some(query) =
                    ContentChildRepository::save_content_body_query(
                        &mut with,
                        content_body,
                        content_id,
                        event_identity,
                    )?
                {
                    let mut cte = CommonTableExpression::new();
                    cte.table_name("inserted_content_body").query(query);
                    with.cte(cte);
                }
            }
        }

        let query = identities_to_notify.with(with);
        match db.query_all(&query).await {
            Ok(rows) => {
                let mut identities = Vec::with_capacity(rows.len());
                for row in rows {
                    let identity = row.try_get_by(0)
                        .map_err(|error| {
                            tracing::error!(%error, "failed to get identity from results");
                            Status::internal("internal server error")
                        })?;
                    if !identities.contains(&identity) {
                        identities.push(identity);
                    }
                }
                Ok(Some(identities))
            }
            Err(ref err)
                if is_unique_violation(err, "idx-events-event_key") =>
            {
                Ok(None)
            }
            Err(err) => {
                tracing::error!(error = %err, "failed to store event");
                Err(Status::internal("internal server error"))
            }
        }
    }

    /// Returns a query to update the cache tables.
    ///
    /// Caller must ensure that the event is authorised, i.e. not an event
    /// created by identity A that is deleting an event of identity B.
    pub fn update_cache_query(
        with: &mut WithClause,
        identities_to_notify: &mut SelectStatement,
        content_body: &ContentBody,
        event_id_identity: (DynIden, DynIden, DynIden),
    ) -> Result<Option<SubQueryStatement>, DbErr> {
        match content_body {
            ContentBody::Post(post) => {
                Mutation::post_query(with, post, event_id_identity)
                    .map(|q| Some(q.into()))
            }
            ContentBody::Follow(follow) => {
                Mutation::follow_query(follow, event_id_identity)
                    .map(|q| Some(q.into()))
            }
            ContentBody::Block(block) => {
                Mutation::block_query(block, event_id_identity)
                    .map(|q| Some(q.into()))
            }
            ContentBody::Reaction(reaction) => {
                Mutation::reaction_query(with, reaction, event_id_identity)
                    .map(|q| Some(q.into()))
            }
            ContentBody::ProfileUpdate(update) => {
                Mutation::profile_update_query(with, update, event_id_identity)
                    .map(|q| Some(q.into()))
            }
            ContentBody::Repost(repost) => {
                Mutation::repost_query(with, repost, event_id_identity)
                    .map(|q| Some(q.into()))
            }
            ContentBody::CalendarEventRsvp(rsvp) => {
                Mutation::calendar_event_rsvp_query(rsvp, event_id_identity)
                    .map(|q| Some(q.into()))
            }
            ContentBody::Delete(delete) => {
                Mutation::delete_query(with, identities_to_notify, delete)?;
                Ok(None)
            }
            _ => Ok(None),
        }
    }

    fn post_query(
        with: &mut WithClause,
        post: &Post,
        (event_table, event_id, identity): (DynIden, DynIden, DynIden),
    ) -> Result<InsertStatement, DbErr> {
        let mut query = InsertStatement::new();
        query
            .into_table(interaction_tally::Entity)
            .columns([
                interaction_tally::Column::EventId,
                interaction_tally::Column::ReactionPositiveCount,
                interaction_tally::Column::ReactionNegativeCount,
                interaction_tally::Column::ReplyCount,
                interaction_tally::Column::RepostCount,
                interaction_tally::Column::QuoteCount,
                interaction_tally::Column::DecayedCount,
            ])
            .select_from({
                let mut q = SelectStatement::new();
                q.from(event_table.clone())
                    .expr(Expr::col((event_table.clone(), event_id.clone())))
                    .expr(Expr::Constant(0.into())) // Reaction positive.
                    .expr(Expr::Constant(0.into())) // Reaction negative.
                    .expr(Expr::Constant(0.into())) // Reply.
                    .expr(Expr::Constant(0.into())) // Repost.
                    .expr(Expr::Constant(0.into())) // Quote.
                    .expr(decay_interaction_count1(
                        Expr::Constant(0.into()), // Total interaction count.
                        Expr::col((
                            event_table.clone(),
                            event::Column::CreatedAt,
                        )),
                    ));
                q
            })
            .map_err(|err| {
                DbErr::Custom(format!("incorrect amount of values: {err}"))
            })?;

        if let Some(quote) = post.quote.as_ref() {
            let key = split_event_key(Some(quote.clone()), "quote")
                .map_err(|err| DbErr::Custom(err.message().into()))?;
            let mut post_event_id = select_not_deleted_event_id(key);

            let mut insert_quote = InsertStatement::new();
            insert_quote
                .into_table(quote::Entity)
                .columns([
                    quote::Column::EventId,
                    quote::Column::Identity,
                    quote::Column::Post,
                ])
                .select_from({
                    post_event_id
                        .clear_selects() // Need to rename.
                        .from(event_table.clone())
                        .expr(SelectExpr {
                            expr: Expr::col((
                                event_table.clone(),
                                event_id.clone(),
                            )),
                            alias: Some(quote::Column::EventId.into()),
                            window: None,
                        })
                        .expr(SelectExpr {
                            expr: Expr::col((
                                event_table.clone(),
                                identity.clone(),
                            )),
                            alias: Some(quote::Column::Identity.into()),
                            window: None,
                        })
                        .expr(SelectExpr {
                            expr: Expr::col(event::Column::Id.as_column_ref()),
                            alias: Some(quote::Column::Post.into()),
                            window: None,
                        });
                    post_event_id
                })
                .map_err(|err| {
                    DbErr::Custom(format!("incorrect amount of values: {err}"))
                })?
                .returning_col(quote::Column::Post);

            let mut cte = CommonTableExpression::new();
            const INSERTED_QUOTE: &str = "inserted_quote";
            cte.table_name(INSERTED_QUOTE).query(insert_quote);
            with.cte(cte);

            let mut update_interaction_tally = UpdateStatement::new();
            update_interaction_tally
                .table(interaction_tally::Entity)
                .value(
                    interaction_tally::Column::QuoteCount,
                    Expr::col(interaction_tally::Column::QuoteCount)
                        .add(Expr::Constant(1.into())),
                )
                .value(
                    interaction_tally::Column::DecayedCount,
                    decay_interaction_count(
                        Expr::col(
                            interaction_tally::Column::ReactionPositiveCount
                                .as_column_ref(),
                        ),
                        Expr::col(
                            interaction_tally::Column::ReplyCount
                                .as_column_ref(),
                        ),
                        Expr::col(
                            interaction_tally::Column::RepostCount
                                .as_column_ref(),
                        ),
                        Expr::col(
                            interaction_tally::Column::QuoteCount
                                .as_column_ref(),
                        )
                        .add(Expr::Constant(1.into())),
                        Expr::col(event::Column::CreatedAt.as_column_ref()),
                    ),
                )
                .value(
                    interaction_tally::Column::UpdatedAt,
                    Expr::current_timestamp(),
                )
                // This should be an inner join, but SeaORM doesn't support this,
                // see <https://github.com/SeaQL/sea-query/issues/608>.
                .from(event::Entity)
                .and_where(Expr::col(event::Column::Id.as_column_ref()).eq(
                    Expr::col(
                        interaction_tally::Column::EventId.as_column_ref(),
                    ),
                ))
                .cond_where(Expr::col(interaction_tally::Column::EventId).eq(
                    {
                        let mut q = SelectStatement::new();
                        q.column(quote::Column::Post).from(INSERTED_QUOTE);
                        Expr::from(q)
                    },
                ));

            let mut cte = CommonTableExpression::new();
            cte.table_name("update_interaction_tally_quote")
                .query(update_interaction_tally);
            with.cte(cte);
        }

        if let Some(reply) = post.reply.as_ref()
            && let Some(reply) = &reply.parent
        {
            // NOTE: only adding a reply to the parent, not for the root.
            let key = split_event_key(Some(reply.clone()), "reply")
                .map_err(|err| DbErr::Custom(err.message().into()))?;
            let mut post_event_id = select_not_deleted_event_id(key);

            let mut insert_reply = InsertStatement::new();
            insert_reply
                .into_table(reply::Entity)
                .columns([
                    reply::Column::EventId,
                    reply::Column::Identity,
                    reply::Column::Post,
                ])
                .select_from({
                    post_event_id
                        .clear_selects()
                        .from(event_table.clone())
                        .expr(SelectExpr {
                            expr: Expr::col((event_table.clone(), event_id)),
                            alias: Some(reply::Column::EventId.into()),
                            window: None,
                        })
                        .expr(SelectExpr {
                            expr: Expr::col((
                                event_table.clone(),
                                identity.clone(),
                            )),
                            alias: Some(reply::Column::Identity.into()),
                            window: None,
                        })
                        .expr(SelectExpr {
                            expr: Expr::col(event::Column::Id.as_column_ref()),
                            alias: Some(reply::Column::Post.into()),
                            window: None,
                        });
                    post_event_id
                })
                .map_err(|err| {
                    DbErr::Custom(format!("incorrect amount of values: {err}"))
                })?
                .returning_col(reply::Column::Post);

            let mut cte = CommonTableExpression::new();
            const INSERTED_REPLY: &str = "inserted_reply";
            cte.table_name(INSERTED_REPLY).query(insert_reply);
            with.cte(cte);

            let mut update_interaction_tally = UpdateStatement::new();
            update_interaction_tally
                .table(interaction_tally::Entity)
                .value(
                    interaction_tally::Column::ReplyCount,
                    Expr::col(interaction_tally::Column::ReplyCount)
                        .add(Expr::Constant(1.into())),
                )
                .value(
                    interaction_tally::Column::DecayedCount,
                    decay_interaction_count(
                        Expr::col(
                            interaction_tally::Column::ReactionPositiveCount
                                .as_column_ref(),
                        ),
                        Expr::col(
                            interaction_tally::Column::ReplyCount
                                .as_column_ref(),
                        )
                        .add(Expr::Constant(1.into())),
                        Expr::col(
                            interaction_tally::Column::RepostCount
                                .as_column_ref(),
                        ),
                        Expr::col(
                            interaction_tally::Column::QuoteCount
                                .as_column_ref(),
                        ),
                        Expr::col(event::Column::CreatedAt.as_column_ref()),
                    ),
                )
                .value(
                    interaction_tally::Column::UpdatedAt,
                    Expr::current_timestamp(),
                )
                // This should be an inner join, but SeaORM doesn't support this,
                // see <https://github.com/SeaQL/sea-query/issues/608>.
                .from(event::Entity)
                .and_where(Expr::col(event::Column::Id.as_column_ref()).eq(
                    Expr::col(
                        interaction_tally::Column::EventId.as_column_ref(),
                    ),
                ))
                .cond_where(Expr::col(interaction_tally::Column::EventId).eq(
                    {
                        let mut q = SelectStatement::new();
                        q.column(reply::Column::Post).from(INSERTED_REPLY);
                        Expr::from(q)
                    },
                ));

            let mut cte = CommonTableExpression::new();
            cte.table_name("update_interaction_tally_reply")
                .query(update_interaction_tally);
            with.cte(cte);
        }

        Ok(query)
    }

    fn follow_query(
        follow: &Follow,
        (event_table, event_id, identity): (DynIden, DynIden, DynIden),
    ) -> Result<InsertStatement, DbErr> {
        let mut query = InsertStatement::new();
        query
            .into_table(follow::Entity)
            .columns([
                follow::Column::EventId,
                follow::Column::Follower,
                follow::Column::Followee,
            ])
            .select_from({
                let mut q = SelectStatement::new();
                q.from(event_table.clone())
                    .expr(Expr::col((event_table.clone(), event_id)))
                    .expr(Expr::col((event_table, identity)))
                    .expr(Expr::from(follow.identity.clone()));
                q
            })
            .map_err(|err| {
                DbErr::Custom(format!("incorrect amount of values: {err}"))
            })?;
        Ok(query)
    }

    fn block_query(
        block: &Block,
        (event_table, event_id, identity): (DynIden, DynIden, DynIden),
    ) -> Result<InsertStatement, DbErr> {
        let mut query = InsertStatement::new();
        query
            .into_table(block::Entity)
            .columns([
                block::Column::EventId,
                block::Column::Blocker,
                block::Column::Blocked,
            ])
            .select_from({
                let mut q = SelectStatement::new();
                q.from(event_table.clone())
                    .expr(Expr::col((event_table.clone(), event_id)))
                    .expr(Expr::col((event_table, identity)))
                    .expr(Expr::from(block.identity.clone()));
                q
            })
            .map_err(|err| {
                DbErr::Custom(format!("incorrect amount of values: {err}"))
            })?;
        Ok(query)
    }

    fn reaction_query(
        with: &mut WithClause,
        reaction: &Reaction,
        (event_table, event_id, identity): (DynIden, DynIden, DynIden),
    ) -> Result<UpdateStatement, DbErr> {
        let key = split_event_key(reaction.event_key.clone(), "reaction")
            .map_err(|err| DbErr::Custom(err.message().into()))?;
        let mut post_event_id = select_not_deleted_event_id(key);

        let mut insert_reaction = InsertStatement::new();
        insert_reaction
            .into_table(reaction::Entity)
            .columns([
                reaction::Column::EventId,
                reaction::Column::Identity,
                reaction::Column::OnPost,
                reaction::Column::Emoji,
                reaction::Column::Positive,
            ])
            .select_from({
                let event_table_id =
                    Expr::col((event_table.clone(), event_id.clone()));
                post_event_id
                    .clear_selects()
                    .expr(SelectExpr {
                        expr: event_table_id.clone(),
                        alias: Some("event_id".into()),
                        window: None,
                    })
                    .expr(SelectExpr {
                        expr: Expr::col((event_table.clone(), identity)),
                        alias: Some("identity".into()),
                        window: None,
                    })
                    .expr(SelectExpr {
                        expr: Expr::col(event::Column::Id.as_column_ref()),
                        alias: Some("on_post".into()),
                        window: None,
                    })
                    .expr(SelectExpr {
                        expr: Expr::from(reaction.emoji.clone()),
                        alias: Some("emoji".into()),
                        window: None,
                    })
                    .expr(SelectExpr {
                        expr: Expr::from(reaction.positive),
                        alias: Some("positive".into()),
                        window: None,
                    })
                    .from(event_table.clone())
                    // Ensure the event the reaction is on is a post.
                    .cond_where(
                        Expr::col(event::Column::ContentType.as_column_ref())
                            .eq(Expr::Constant(content_types::POST.into())),
                    );
                post_event_id
            })
            .map_err(|err| {
                DbErr::Custom(format!("incorrect amount of values: {err}"))
            })?
            // If the user already reacted to the post overwrite it with the new
            // reaction.
            .on_conflict({
                let mut c = OnConflict::columns([
                    reaction::Column::OnPost,
                    reaction::Column::Identity,
                ]);
                c.update_columns([
                    reaction::Column::EventId,
                    reaction::Column::Emoji,
                    reaction::Column::Positive,
                ]);
                c
            })
            .returning(ReturningClause::Exprs(vec![
                Expr::cust("WITH (NEW AS NEW, OLD AS OLD) NEW.on_post"),
                // Map old positive -> new positive transition to a tuple of
                // positive and negative count changes.
                Expr::cust(
                    "
                    CASE (OLD.positive, NEW.positive)
                      WHEN (NULL::BOOLEAN, true) THEN ARRAY[1, 0]
                      WHEN (NULL::BOOLEAN, false) THEN ARRAY[0, 1]
                      WHEN (true, true) THEN ARRAY[0, 0]
                      WHEN (true, false) THEN ARRAY[-1, 1]
                      WHEN (false, true) THEN ARRAY[1, -1]
                      WHEN (false, false) THEN ARRAY[0, 0]
                      ELSE ARRAY[0, 0]
                    END AS count_diffs",
                ),
            ]));

        let mut cte = CommonTableExpression::new();
        const INSERTED_REACTION: &str = "inserted_reaction";
        cte.table_name(INSERTED_REACTION).query(insert_reaction);
        with.cte(cte);

        let mut query = UpdateStatement::new();
        query
            .table(interaction_tally::Entity)
            .values([
                (
                    interaction_tally::Column::ReactionPositiveCount,
                    Expr::col(
                        interaction_tally::Column::ReactionPositiveCount
                            .as_column_ref(),
                    )
                    .add(Expr::cust("inserted_reaction.count_diffs[1]")),
                ),
                (
                    interaction_tally::Column::ReactionNegativeCount,
                    Expr::col(
                        interaction_tally::Column::ReactionNegativeCount
                            .as_column_ref(),
                    )
                    .add(Expr::cust("inserted_reaction.count_diffs[2]")),
                ),
                (
                    interaction_tally::Column::UpdatedAt,
                    Expr::current_timestamp(),
                ),
                (
                    interaction_tally::Column::DecayedCount,
                    decay_interaction_count(
                        Expr::col(
                            interaction_tally::Column::ReactionPositiveCount
                                .as_column_ref(),
                        )
                        .add(Expr::cust("inserted_reaction.count_diffs[1]")),
                        Expr::col(
                            interaction_tally::Column::ReplyCount
                                .as_column_ref(),
                        ),
                        Expr::col(
                            interaction_tally::Column::RepostCount
                                .as_column_ref(),
                        ),
                        Expr::col(
                            interaction_tally::Column::QuoteCount
                                .as_column_ref(),
                        ),
                        Expr::col(event::Column::CreatedAt.as_column_ref()),
                    ),
                ),
            ])
            .from(INSERTED_REACTION)
            // This should be an inner join, but SeaORM doesn't support this,
            // see <https://github.com/SeaQL/sea-query/issues/608>.
            .from(event::Entity)
            .and_where(
                Expr::col(event::Column::Id.as_column_ref()).eq(Expr::col((
                    INSERTED_REACTION,
                    reaction::Column::OnPost,
                ))),
            )
            .and_where(
                Expr::col(interaction_tally::Column::EventId.as_column_ref())
                    .eq(Expr::col((
                        INSERTED_REACTION,
                        reaction::Column::OnPost,
                    ))),
            );

        Ok(query)
    }

    fn calendar_event_rsvp_query(
        rsvp: &CalendarEventRsvp,
        (event_table, event_id, identity): (DynIden, DynIden, DynIden),
    ) -> Result<InsertStatement, DbErr> {
        let key =
            split_event_key(rsvp.event_key.clone(), "calendar event rsvp")
                .map_err(|err| DbErr::Custom(err.message().into()))?;
        let status = i16::try_from(rsvp.status).map_err(|_| {
            DbErr::Custom("calendar event rsvp status out of range".into())
        })?;

        // The calendar event's content, if it lets this RSVP count.
        let mut allowed = SelectStatement::new();
        allowed
            .expr(Expr::Constant(true.into()))
            .from(content::Entity)
            .and_where(
                Expr::col(content::Column::DigestType.as_column_ref()).eq(
                    Expr::col(event::Column::ContentDigestType.as_column_ref()),
                ),
            )
            .and_where(
                Expr::col(content::Column::DigestBytes.as_column_ref()).eq(
                    Expr::col(
                        event::Column::ContentDigestBytes.as_column_ref(),
                    ),
                ),
            );
        if rsvp.status == CalendarEventRsvpStatus::Hosting as i32 {
            // Only identities the calendar event names can host it.
            allowed
                .inner_join(
                    content_calendar_event_host::Entity,
                    Expr::col(
                        content_calendar_event_host::Column::ContentId
                            .as_column_ref(),
                    )
                    .eq(Expr::col(content::Column::Id.as_column_ref())),
                )
                .and_where(
                    Expr::col(
                        content_calendar_event_host::Column::Identity
                            .as_column_ref(),
                    )
                    .eq(Expr::col((event_table.clone(), identity.clone()))),
                );
        } else {
            // No RSVPs once the calendar event has finished.
            allowed
                .inner_join(
                    content_calendar_event::Entity,
                    Expr::col(
                        content_calendar_event::Column::ContentId
                            .as_column_ref(),
                    )
                    .eq(Expr::col(content::Column::Id.as_column_ref())),
                )
                .and_where(ends_at().gte(Expr::col((
                    event_table.clone(),
                    event::Column::CreatedAt,
                ))));
        }

        let mut calendar_event_id = select_not_deleted_event_id(key);
        calendar_event_id
            .clear_selects()
            .expr(Expr::col((event_table.clone(), event_id)))
            .expr(Expr::col((event_table.clone(), identity)))
            .expr(Expr::col(event::Column::Id.as_column_ref()))
            .expr(Expr::from(status))
            .from(event_table)
            .and_where(Expr::exists(allowed));

        let mut query = InsertStatement::new();
        query
            .into_table(calendar_event_rsvp::Entity)
            .columns([
                calendar_event_rsvp::Column::EventId,
                calendar_event_rsvp::Column::Identity,
                calendar_event_rsvp::Column::OnEvent,
                calendar_event_rsvp::Column::Status,
            ])
            .select_from(calendar_event_id)
            .map_err(|err| {
                DbErr::Custom(format!("incorrect amount of values: {err}"))
            })?
            // A new RSVP overwrites the identity's old one.
            .on_conflict({
                let mut c = OnConflict::columns([
                    calendar_event_rsvp::Column::OnEvent,
                    calendar_event_rsvp::Column::Identity,
                ]);
                c.update_columns([
                    calendar_event_rsvp::Column::EventId,
                    calendar_event_rsvp::Column::Status,
                ]);
                c
            });
        Ok(query)
    }

    fn profile_update_query(
        with: &mut WithClause,
        update: &ProfileUpdate,
        (event_table, event_id, identity): (DynIden, DynIden, DynIden),
    ) -> Result<InsertStatement, DbErr> {
        // Delete the previous profile.
        let mut delete_old_profile = DeleteStatement::new();
        delete_old_profile.from_table(profile::Entity).cond_where(
            profile::Column::Identity.in_subquery({
                let mut q = SelectStatement::new();
                q.from(event_table.clone())
                    .expr(Expr::col((event_table.clone(), identity.clone())));
                q
            }),
        );
        let mut cte = CommonTableExpression::new();
        cte.table_name("delete_old_profile")
            .query(delete_old_profile);
        with.cte(cte);

        // Insert the new profile.
        let mut query = InsertStatement::new();
        query
            .into_table(profile::Entity)
            .columns([
                profile::Column::EventId.unquoted(),
                profile::Column::Identity.unquoted(),
                profile::Column::Name.unquoted(),
                "search_data",
            ])
            .select_from({
                let mut q = SelectStatement::new();
                q.from(event_table.clone())
                    .expr(Expr::col((event_table.clone(), event_id)))
                    .expr(Expr::col((event_table.clone(), identity.clone())))
                    .expr(Expr::from(update.name.clone()))
                    .expr(Expr::cust_with_exprs(
                        "  COALESCE(create_tsvector($1), ''::TSVECTOR)
                        || COALESCE(create_tsvector($2), ''::TSVECTOR)
                        || COALESCE(create_tsvector($3), ''::TSVECTOR)",
                        [
                            Expr::from(update.alias.clone()),
                            Expr::col((event_table, identity)),
                            Expr::from(update.name.clone()),
                        ],
                    ));
                q
            })
            .map_err(|err| {
                DbErr::Custom(format!("incorrect amount of values: {err}"))
            })?;

        Ok(query)
    }

    fn repost_query(
        with: &mut WithClause,
        repost: &Repost,
        (event_table, event_id, identity): (DynIden, DynIden, DynIden),
    ) -> Result<UpdateStatement, DbErr> {
        let key = split_event_key(repost.post.clone(), "repost")
            .map_err(|err| DbErr::Custom(err.message().into()))?;
        let mut post_event_id = select_not_deleted_event_id(key);

        let mut insert_repost = InsertStatement::new();
        insert_repost
            .into_table(repost::Entity)
            .columns([
                repost::Column::EventId,
                repost::Column::Identity,
                repost::Column::Post,
            ])
            .select_from({
                post_event_id
                    .clear_selects() // Need to rename.
                    .from(event_table.clone())
                    .expr(SelectExpr {
                        expr: Expr::col((event_table.clone(), event_id)),
                        alias: Some(repost::Column::EventId.into()),
                        window: None,
                    })
                    .expr(SelectExpr {
                        expr: Expr::col((event_table.clone(), identity)),
                        alias: Some(repost::Column::Identity.into()),
                        window: None,
                    })
                    .expr(SelectExpr {
                        expr: Expr::col(event::Column::Id.as_column_ref()),
                        alias: Some(repost::Column::Post.into()),
                        window: None,
                    })
                    // Ensure the event the repost is of is a post.
                    .and_where(
                        Expr::col(event::Column::ContentType.as_column_ref())
                            .eq(Expr::Constant(content_types::POST.into())),
                    );
                post_event_id
            })
            .map_err(|err| {
                DbErr::Custom(format!("incorrect amount of values: {err}"))
            })?
            .returning_col(repost::Column::Post);

        let mut cte = CommonTableExpression::new();
        const INSERTED_REPOST: &str = "inserted_repost";
        cte.table_name(INSERTED_REPOST).query(insert_repost);
        with.cte(cte);

        let mut update_interaction_tally = UpdateStatement::new();
        update_interaction_tally
            .table(interaction_tally::Entity)
            .value(
                interaction_tally::Column::RepostCount,
                Expr::col(interaction_tally::Column::RepostCount)
                    .add(Expr::Constant(1.into())),
            )
            .value(
                interaction_tally::Column::DecayedCount,
                decay_interaction_count(
                    Expr::col(
                        interaction_tally::Column::ReactionPositiveCount
                            .as_column_ref(),
                    ),
                    Expr::col(
                        interaction_tally::Column::ReplyCount.as_column_ref(),
                    ),
                    Expr::col(
                        interaction_tally::Column::RepostCount.as_column_ref(),
                    )
                    .add(Expr::Constant(1.into())),
                    Expr::col(
                        interaction_tally::Column::QuoteCount.as_column_ref(),
                    ),
                    Expr::col(event::Column::CreatedAt.as_column_ref()),
                ),
            )
            .value(
                interaction_tally::Column::UpdatedAt,
                Expr::current_timestamp(),
            )
            // This should be an inner join, but SeaORM doesn't support this,
            // see <https://github.com/SeaQL/sea-query/issues/608>.
            .from(event::Entity)
            .and_where(Expr::col(event::Column::Id.as_column_ref()).eq(
                Expr::col(interaction_tally::Column::EventId.as_column_ref()),
            ))
            .cond_where(Expr::col(interaction_tally::Column::EventId).eq({
                let mut q = SelectStatement::new();
                q.column(repost::Column::Post).from(INSERTED_REPOST);
                Expr::from(q)
            }));

        Ok(update_interaction_tally)
    }

    fn delete_query(
        with: &mut WithClause,
        identities_to_notify: &mut SelectStatement,
        delete: &Delete,
    ) -> Result<(), DbErr> {
        let key = split_event_key(delete.event_key.clone(), "delete content")
            .map_err(|err| DbErr::Custom(err.message().into()))?;
        let mut cte = CommonTableExpression::new();
        const DELETED_EVENT: &str = "deleted_event";
        cte.table_name(DELETED_EVENT)
            .query(select_event(key.clone()));
        with.cte(cte);

        match key.collection {
            // Deletion of a post or repost.
            COLLECTION_FEED => {
                // Since we don't know at this point if the event that is being
                // deleted is a post or repost we attempt delete data for both
                // types.

                // Delete the tally for the post.
                let mut delete_interaction_tally = DeleteStatement::new();
                delete_interaction_tally
                    .from_table(interaction_tally::Entity)
                    .cond_where(
                        Expr::col(interaction_tally::Column::EventId)
                            .in_subquery({
                                let mut q = SelectStatement::new();
                                q.column("id").from(DELETED_EVENT);
                                q
                            }),
                    );
                let mut cte = CommonTableExpression::new();
                cte.table_name("deleted_interaction_tally")
                    .query(delete_interaction_tally);
                with.cte(cte);

                // Delete quotes from the posts itself and quoting the deleted
                // post.
                let mut delete_quotes = DeleteStatement::new();
                delete_quotes
                    .from_table(quote::Entity)
                    .cond_where(
                        Condition::any()
                            // The now deleted post qouting another post.
                            .add(Expr::col(quote::Column::EventId).in_subquery(
                                {
                                    let mut q = SelectStatement::new();
                                    q.column("id").from(DELETED_EVENT);
                                    q
                                },
                            ))
                            // The now deleted post being qouted.
                            .add(Expr::col(quote::Column::Post).in_subquery({
                                let mut q = SelectStatement::new();
                                q.column("id").from(DELETED_EVENT);
                                q
                            })),
                    )
                    .returning_col(quote::Column::Post);
                let mut cte = CommonTableExpression::new();
                const DELETED_QUOTES: &str = "deleted_quotes";
                cte.table_name(DELETED_QUOTES).query(delete_quotes);
                with.cte(cte);

                // Delete replies from the posts itself and replying to the
                // deleted post.
                let mut delete_replies = DeleteStatement::new();
                delete_replies
                    .from_table(reply::Entity)
                    .cond_where(
                        Condition::any()
                            // The now deleted post replying to another post.
                            .add(Expr::col(reply::Column::EventId).in_subquery(
                                {
                                    let mut q = SelectStatement::new();
                                    q.column("id").from(DELETED_EVENT);
                                    q
                                },
                            ))
                            // The now deleted post being replied to.
                            .add(Expr::col(reply::Column::Post).in_subquery({
                                let mut q = SelectStatement::new();
                                q.column("id").from(DELETED_EVENT);
                                q
                            })),
                    )
                    .returning_col(reply::Column::Post);
                let mut cte = CommonTableExpression::new();
                const DELETED_REPLIES: &str = "deleted_replies";
                cte.table_name(DELETED_REPLIES).query(delete_replies);
                with.cte(cte);

                // Delete all reactions to the post.
                let mut delete_reaction_to_post = DeleteStatement::new();
                delete_reaction_to_post
                    .from_table(reaction::Entity)
                    .cond_where(
                        Expr::col(reaction::Column::OnPost).in_subquery({
                            let mut q = SelectStatement::new();
                            q.column("id").from(DELETED_EVENT);
                            q
                        }),
                    );

                // Delete the repost.
                let mut delete_repost = DeleteStatement::new();
                delete_repost
                    .from_table(repost::Entity)
                    .cond_where(
                        Condition::any()
                            // The now deleted repost replying to another post.
                            .add(Expr::col(reply::Column::EventId).in_subquery(
                                {
                                    let mut q = SelectStatement::new();
                                    q.column("id").from(DELETED_EVENT);
                                    q
                                },
                            ))
                            // The now deleted post being replied to.
                            .add(Expr::col(reply::Column::Post).in_subquery({
                                let mut q = SelectStatement::new();
                                q.column("id").from(DELETED_EVENT);
                                q
                            })),
                    )
                    .returning_col(repost::Column::Post);
                let mut cte = CommonTableExpression::new();
                const DELETED_REPOSTS: &str = "deleted_reposts";
                cte.table_name(DELETED_REPOSTS).query(delete_repost);
                with.cte(cte);

                let mut grouped_interaction_updates = SelectStatement::new();
                const POST: &str = "post";
                const REPLY_COUNT_DIFF: &str = "reply_count_diff";
                const REPOST_COUNT_DIFF: &str = "repost_count_diff";
                const QUOTE_COUNT_DIFF: &str = "quote_count_diff";
                grouped_interaction_updates
                    .expr(Expr::col(POST))
                    .expr_as(
                        Expr::col(REPLY_COUNT_DIFF).sum(),
                        REPLY_COUNT_DIFF,
                    )
                    .expr_as(
                        Expr::col(REPOST_COUNT_DIFF).sum(),
                        REPOST_COUNT_DIFF,
                    )
                    .expr_as(
                        Expr::col(QUOTE_COUNT_DIFF).sum(),
                        QUOTE_COUNT_DIFF,
                    )
                    .from_subquery(
                        {
                            let mut deleted_replies = SelectStatement::new();
                            deleted_replies
                                .expr_as(
                                    Expr::col((
                                        DELETED_REPLIES,
                                        reply::Column::Post,
                                    )),
                                    POST,
                                )
                                .expr_as(
                                    Expr::Constant(1.into()),
                                    REPLY_COUNT_DIFF,
                                )
                                .expr_as(
                                    Expr::Constant(0.into()),
                                    REPOST_COUNT_DIFF,
                                )
                                .expr_as(
                                    Expr::Constant(0.into()),
                                    QUOTE_COUNT_DIFF,
                                )
                                .from(DELETED_REPLIES);
                            let mut deleted_reposts = SelectStatement::new();
                            deleted_reposts
                                .expr_as(
                                    Expr::col((
                                        DELETED_REPOSTS,
                                        repost::Column::Post,
                                    )),
                                    POST,
                                )
                                .expr_as(
                                    Expr::Constant(0.into()),
                                    REPLY_COUNT_DIFF,
                                )
                                .expr_as(
                                    Expr::Constant(1.into()),
                                    REPOST_COUNT_DIFF,
                                )
                                .expr_as(
                                    Expr::Constant(0.into()),
                                    QUOTE_COUNT_DIFF,
                                )
                                .from(DELETED_REPOSTS);
                            let mut deleted_quotes = SelectStatement::new();
                            deleted_quotes
                                .expr_as(
                                    Expr::col((
                                        DELETED_QUOTES,
                                        repost::Column::Post,
                                    )),
                                    POST,
                                )
                                .expr_as(
                                    Expr::Constant(0.into()),
                                    REPLY_COUNT_DIFF,
                                )
                                .expr_as(
                                    Expr::Constant(0.into()),
                                    REPOST_COUNT_DIFF,
                                )
                                .expr_as(
                                    Expr::Constant(1.into()),
                                    QUOTE_COUNT_DIFF,
                                )
                                .from(DELETED_QUOTES);

                            deleted_replies
                                .union(UnionType::All, deleted_reposts)
                                .union(UnionType::All, deleted_quotes);
                            deleted_replies
                        },
                        "updates",
                    )
                    .group_by_col(POST);
                let mut cte = CommonTableExpression::new();
                const GROUPED_INTERACTION_UPDATES: &str =
                    "grouped_interaction_updates";
                cte.table_name(GROUPED_INTERACTION_UPDATES)
                    .query(grouped_interaction_updates);
                with.cte(cte);

                // Update the interaction tally for other posts.
                let mut update_interaction_tallies = UpdateStatement::new();
                update_interaction_tallies
                    .table(interaction_tally::Entity)
                    .values([
                        (
                            interaction_tally::Column::ReplyCount,
                            Expr::col(
                                interaction_tally::Column::ReplyCount
                                    .as_column_ref(),
                            )
                            .sub(Expr::col((
                                GROUPED_INTERACTION_UPDATES,
                                REPLY_COUNT_DIFF,
                            ))),
                        ),
                        (
                            interaction_tally::Column::RepostCount,
                            Expr::col(
                                interaction_tally::Column::RepostCount
                                    .as_column_ref(),
                            )
                            .sub(Expr::col((
                                GROUPED_INTERACTION_UPDATES,
                                REPOST_COUNT_DIFF,
                            ))),
                        ),
                        (
                            interaction_tally::Column::QuoteCount,
                            Expr::col(
                                interaction_tally::Column::QuoteCount
                                    .as_column_ref(),
                            )
                            .sub(Expr::col((
                                GROUPED_INTERACTION_UPDATES,
                                QUOTE_COUNT_DIFF,
                            ))),
                        ),
                        (
                            interaction_tally::Column::DecayedCount,
                            decay_interaction_count(
                                Expr::col(
                                    interaction_tally::Column::ReactionPositiveCount
                                        .as_column_ref(),
                                ),
                                Expr::col(
                                    interaction_tally::Column::ReplyCount
                                        .as_column_ref(),
                                )
                                .sub(Expr::col((
                                    GROUPED_INTERACTION_UPDATES,
                                    REPLY_COUNT_DIFF,
                                ))),
                                Expr::col(
                                    interaction_tally::Column::RepostCount
                                        .as_column_ref(),
                                )
                                .sub(Expr::col((
                                    GROUPED_INTERACTION_UPDATES,
                                    REPOST_COUNT_DIFF,
                                ))),
                                Expr::col(
                                    interaction_tally::Column::QuoteCount
                                        .as_column_ref(),
                                )
                                .sub(Expr::col((
                                    GROUPED_INTERACTION_UPDATES,
                                    QUOTE_COUNT_DIFF,
                                ))),
                                Expr::col(event::Column::CreatedAt.as_column_ref()),
                            ),
                        ),
                        (
                            interaction_tally::Column::UpdatedAt,
                            Expr::current_timestamp(),
                        ),
                    ])
                    // This should be an inner join, but SeaORM doesn't support this,
                    // see <https://github.com/SeaQL/sea-query/issues/608>.
                    .from(event::Entity)
                    .and_where(Expr::col(event::Column::Id.as_column_ref()).eq(
                        Expr::col(
                            interaction_tally::Column::EventId.as_column_ref(),
                        ),
                    ))
                    .from(GROUPED_INTERACTION_UPDATES)
                    .and_where(
                        Expr::col(
                            interaction_tally::Column::EventId.as_column_ref(),
                        )
                        .eq(Expr::col((GROUPED_INTERACTION_UPDATES, POST))),
                    );
                let mut cte = CommonTableExpression::new();
                cte.table_name("update_interaction_tallies")
                    .query(update_interaction_tallies);
                with.cte(cte);
            }
            COLLECTION_PROFILE => {
                let mut cte = CommonTableExpression::new();
                cte.table_name("delete_profile")
                    .query(delete_cached_rows(profile::Entity, DELETED_EVENT));
                with.cte(cte);
            }
            // Deletion of a following or of a block. The event key does not
            // say which, so clear both caches.
            COLLECTION_SOCIAL => {
                for (name, table) in [
                    ("deleted_follows", follow::Entity.into_table_ref()),
                    ("deleted_blocks", block::Entity.into_table_ref()),
                ] {
                    let mut cte = CommonTableExpression::new();
                    cte.table_name(name)
                        .query(delete_cached_rows(table, DELETED_EVENT));
                    with.cte(cte);
                }
            }
            // Deletion of a reaction and updating the tally.
            COLLECTION_INTERACTIONS => {
                let mut delete_reaction =
                    delete_cached_rows(reaction::Entity, DELETED_EVENT);
                delete_reaction.returning_all();
                let mut cte = CommonTableExpression::new();
                const DELETED_REACTION: &str = "deleted_reaction";
                cte.table_name(DELETED_REACTION).query(delete_reaction);
                with.cte(cte);

                let mut query = UpdateStatement::new();
                query
                    .table(interaction_tally::Entity)
                    .values([
                        (
                            interaction_tally::Column::ReactionPositiveCount,
                            Expr::col(
                                interaction_tally::Column::ReactionPositiveCount
                                    .as_column_ref(),
                            )
                            .sub(
                                Expr::case(
                                    Expr::col((DELETED_REACTION, reaction::Column::Positive)),
                                    Expr::Constant(1.into()),
                                )
                                .finally(Expr::Constant(0.into())),
                            ),
                        ),
                        (
                            interaction_tally::Column::ReactionNegativeCount,
                            Expr::col(
                                interaction_tally::Column::ReactionNegativeCount
                                    .as_column_ref(),
                            )
                            .sub(
                                Expr::case(
                                    Expr::col((DELETED_REACTION, reaction::Column::Positive)),
                                    Expr::Constant(0.into()),
                                )
                                .finally(Expr::Constant(1.into())),
                            ),
                        ),
                        (
                            interaction_tally::Column::DecayedCount,
                            Expr::case(
                                Expr::col((DELETED_REACTION, reaction::Column::Positive)),
                                decay_interaction_count(
                                    Expr::col(
                                        interaction_tally::Column::ReactionPositiveCount
                                            .as_column_ref(),
                                    )
                                    .sub(Expr::Constant(1.into())),
                                    Expr::col(interaction_tally::Column::ReplyCount.as_column_ref()),
                                    Expr::col(interaction_tally::Column::RepostCount.as_column_ref()),
                                    Expr::col(interaction_tally::Column::QuoteCount.as_column_ref()),
                                    Expr::col(
                                        event::Column::CreatedAt
                                            .as_column_ref(),
                                    ),
                                ),
                            )
                            // No change.
                            .finally(Expr::col(
                                interaction_tally::Column::DecayedCount
                                    .as_column_ref(),
                            ))
                            .into(),
                        ),
                        (interaction_tally::Column::UpdatedAt, Expr::current_timestamp())
                    ])
                    .from(DELETED_REACTION)
                    // This should be an inner join, but SeaORM doesn't support this,
                    // see <https://github.com/SeaQL/sea-query/issues/608>.
                    .from(event::Entity)
                    .and_where(Expr::col(event::Column::Id.as_column_ref()).eq(
                        Expr::col(
                            interaction_tally::Column::EventId.as_column_ref(),
                        ),
                    ))
                    .and_where(
                        Expr::col(interaction_tally::Column::EventId.as_column_ref())
                            .eq(Expr::col((DELETED_REACTION, reaction::Column::OnPost))),
                    );

                let mut cte = CommonTableExpression::new();
                cte.table_name("updated_interaction_tally").query(query);
                with.cte(cte);
            }
            // Deletion of an RSVP, or of a calendar event and the RSVPs to it.
            COLLECTION_CALENDAR => {
                let mut delete_rsvps = DeleteStatement::new();
                delete_rsvps
                    .from_table(calendar_event_rsvp::Entity)
                    .cond_where(
                        Condition::any()
                            .add(
                                Expr::col(calendar_event_rsvp::Column::EventId)
                                    .in_subquery({
                                        let mut q = SelectStatement::new();
                                        q.column(event::Column::Id)
                                            .from(DELETED_EVENT);
                                        q
                                    }),
                            )
                            .add(
                                Expr::col(calendar_event_rsvp::Column::OnEvent)
                                    .in_subquery({
                                        let mut q = SelectStatement::new();
                                        q.column(event::Column::Id)
                                            .from(DELETED_EVENT);
                                        q
                                    }),
                            ),
                    );
                let mut cte = CommonTableExpression::new();
                cte.table_name("deleted_rsvps").query(delete_rsvps);
                with.cte(cte);
            }
            _ => {}
        }

        let mut delete_notifications = DeleteStatement::new();
        delete_notifications
            .from_table(notification::Entity)
            // NOTE: this should use `USING deleted_event`, but SeaORM doesn't
            // support that at time of writing.
            .cond_where({
                Condition::any()
                .add(
                    Expr::tuple([
                        Expr::col(
                            notification::Column::TriggerEventKeyCollection
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TriggerEventKeyIdentity
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TriggerEventKeyPublicKeyType
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TriggerEventKeyPublicKey
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TriggerEventKeySequence
                                .as_column_ref(),
                        ),
                    ])
                    .in_subquery({
                        let mut q = SelectStatement::new();
                        q
                            .expr(Expr::col(event::Column::Collection))
                            .expr(Expr::col(event::Column::Identity))
                            .expr(Expr::col(event::Column::PublicKeyType))
                            .expr(Expr::col(event::Column::PublicKey))
                            .expr(Expr::col(event::Column::Sequence))
                            .from(DELETED_EVENT);
                        q
                    }),
                )
                .add(
                    Expr::tuple([
                        Expr::col(
                            notification::Column::TargetEventKeyCollection
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TargetEventKeyIdentity
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TargetEventKeyPublicKeyType
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TargetEventKeyPublicKey
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TargetEventKeySequence
                                .as_column_ref(),
                        ),
                    ])
                    .in_subquery({
                        let mut q = SelectStatement::new();
                        q
                            .expr(Expr::col(event::Column::Collection))
                            .expr(Expr::col(event::Column::Identity))
                            .expr(Expr::col(event::Column::PublicKeyType))
                            .expr(Expr::col(event::Column::PublicKey))
                            .expr(Expr::col(event::Column::Sequence))
                            .from(DELETED_EVENT);
                        q
                    }),
                )
            })
            .returning(ReturningClause::Exprs(vec![Expr::col(
                notification::Column::ToIdentity.as_column_ref(),
            )]));

        let mut cte = CommonTableExpression::new();
        const DELETED_NOTIFICATIONS: &str = "deleted_notifications";
        cte.table_name(DELETED_NOTIFICATIONS)
            .query(delete_notifications);
        with.cte(cte);

        identities_to_notify.union(UnionType::Distinct, {
            let mut q = SelectStatement::new();
            q.from(DELETED_NOTIFICATIONS)
                .expr(Expr::col(notification::Column::ToIdentity));
            q
        });

        Ok(())
    }
}

fn is_unique_violation(err: &sea_orm::DbErr, constraint_name: &str) -> bool {
    let runtime_err = match err {
        sea_orm::DbErr::Query(e) | sea_orm::DbErr::Exec(e) => Some(e),
        _ => None,
    };
    if let Some(sea_orm::RuntimeErr::SqlxError(arc_err)) = runtime_err
        && let Some(db_err) = arc_err.as_database_error()
        && let Some(name) = db_err.constraint()
        && name == constraint_name
    {
        true
    } else {
        false
    }
}

/// Helper that returns a delete statement that deletes rows present in
/// an expected outer `event_id` table.
fn delete_cached_rows(
    table: impl IntoTableRef,
    deleted_event: impl IntoTableRef,
) -> DeleteStatement {
    let mut query = DeleteStatement::new();
    query
        .from_table(table)
        .cond_where(Expr::col("event_id").in_subquery({
            let mut q = SelectStatement::new();
            q.column(event::Column::Id).from(deleted_event);
            q
        }));
    query
}

/// Returns a select statement to get the event id, collection, identity, public
/// key (type) and sequence from `key`.
fn select_event(key: EventKeyParts) -> SelectStatement {
    let mut query = SelectStatement::new();
    query
        .column(event::Column::Id)
        .column(event::Column::Collection)
        .column(event::Column::Identity)
        .column(event::Column::PublicKeyType)
        .column(event::Column::PublicKey)
        .column(event::Column::Sequence)
        .from(event::Entity)
        .and_where(event::Column::Collection.eq(key.collection))
        .and_where(event::Column::Identity.eq(key.identity))
        .and_where(event::Column::PublicKeyType.eq(key.public_key_type))
        .and_where(event::Column::PublicKey.eq(key.public_key))
        .and_where(event::Column::Sequence.eq(key.sequence));
    query
}

fn select_not_deleted_event_id(key: EventKeyParts) -> SelectStatement {
    let mut query = select_event(key);
    // Make sure the post is not deleted.
    query.and_where(Expr::not_exists({
        let mut q = SelectStatement::new();
        q.expr(Expr::Constant(true.into()))
            .from(content_delete::Entity)
            .and_where(
                Expr::col(
                    content_delete::Column::EventKeyCollection.as_column_ref(),
                )
                .eq(Expr::col(event::Column::Collection.as_column_ref())),
            )
            .and_where(
                Expr::col(
                    content_delete::Column::EventKeyIdentity.as_column_ref(),
                )
                .eq(Expr::col(event::Column::Identity.as_column_ref())),
            )
            .and_where(
                Expr::col(
                    content_delete::Column::EventKeyPublicKeyType
                        .as_column_ref(),
                )
                .eq(Expr::col(event::Column::PublicKeyType.as_column_ref())),
            )
            .and_where(
                Expr::col(
                    content_delete::Column::EventKeyPublicKey.as_column_ref(),
                )
                .eq(Expr::col(event::Column::PublicKey.as_column_ref())),
            )
            .and_where(
                Expr::col(
                    content_delete::Column::EventKeySequence.as_column_ref(),
                )
                .eq(Expr::col(event::Column::Sequence.as_column_ref())),
            );
        q
    }));
    query
}
