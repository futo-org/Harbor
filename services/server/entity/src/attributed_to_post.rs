//! Model for the `attributed_to_post` table.

use sea_orm::entity::prelude::*;

/// Posts attributed to an URL.
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "attributed_to_post")]
pub struct Model {
    /// Id of the event that contains the post.
    ///
    /// Also a foreign key to the event (`events` table).
    #[sea_orm(primary_key, auto_increment = false)]
    pub event_id: i64,
    /// Url the post is attributed to.
    pub url: String,

    #[sea_orm(belongs_to, from = "event_id", to = "id")]
    pub parent: HasOne<super::event::Entity>,
}

impl ActiveModelBehavior for ActiveModel {}
