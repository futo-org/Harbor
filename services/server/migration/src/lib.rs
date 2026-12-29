pub use sea_orm_migration::prelude::*;

mod m20220101_000001_create_table;
mod m20260430_000002_add_pairing_tables;
mod m20260504_000001_create_push_token_table;
mod m20260514_000001_widen_event_sequence;
mod m20260521_000001_add_event_previous_root;
mod m20260526_000001_add_content_post_quote;
mod m20260526_000002_add_content_repost_table;
mod m20260528_000001_reaction_opinion_to_positive;
mod m20260601_000001_add_content_report_table;
mod m20260601_000001_add_follower_lookup_indexes;
mod m20260604_000001_add_content_label_table;
mod m20260617_000001_add_notification_table;
mod m20260617_000002_drop_push_token_table;
mod m20260618_000001_timestamps_to_timestamptz;
mod m20260625_000001_add_event_key_indices;
mod m20260630_000001_add_verification_tables;
mod m20260707_164130_add_indices_for_sorting;
mod m20260707_191447_add_reply_counts_table;
mod m20260714_000001_add_url_info_cache_table;
mod m20260715_000001_add_moderator_table;
mod m20260717_000001_add_url_info_cache_raw_response;
mod m20260720_164457_add_reaction_counters;
mod m20260721_000001_add_ban_table;
mod m20260723_000001_add_ban_pagination_index;
mod m20260723_000002_add_ban_banned_by;
mod m20260727_000001_add_content_identity_field_columns;
mod m20260728_000001_add_content_post_attributed_url_table;
mod m20260804_000001_add_verification_claim_fields_index;
mod m20260804_000001_update_content_profile_update_columns;
mod m20260804_000003_content_profile_update_search_data;
mod m20260806_000001_content_post_search_data;
mod m20260807_000001_migrate_missing_content_profile_update_data;
mod m20260807_000002_align_report_categories_with_labels;
mod m20260810_000001_search_query_function;
mod m20260812_000001_add_content_attributed_to_reaction_table;
mod m20260812_000001_follow_table;
mod m20260812_000002_add_attributed_to_reaction_summaries;
mod m20260812_000002_fill_follow_table;
mod m20260812_000003_reaction_table;
mod m20260812_000004_backfill_reaction_tally_table;
mod m20260813_000001_block_table;
mod m20260817_000001_reaction_identity;
mod m20260817_000002_repost_table;
mod m20260818_000001_qoute_table;
mod m20260818_000002_reply_table;
mod m20260818_000003_reaction_count_decay;
mod m20260825_000001_default_follow_suggestions;
mod m20260826_195541_recreate_pairing_tables;
mod m20260831_000001_always_include_hashtags_in_search_data;
mod m20260831_000002_reaction_tally_decayed_count;
mod m20260901_000001_reaction_emoji_nullable;
mod m20260902_000001_add_event_application;
mod m20260903_000001_cache_post_indexes;
mod m20260903_000001_reaction_decay_clamp_base;
mod m20260903_000002_content_post_reply_parent_index;
mod m20260904_000001_remove_unused_tables;
mod m20260904_000003_recommended_feed_indices;
mod m20260908_000001_recommended_feed_more_indices;
mod m20260910_000001_profile_cache_table;
mod m20260910_000002_profile_search_include_identity;
mod m20260911_000001_add_alias_cache_table;
mod m20260914_000001_list_events_index;
mod m20260921_000001_split_on_any_whitespace_in_create_tsvector;
mod m20260929_000001_decayed_reaction_count_update_index;
mod m20260930_000001_url_info_cache_nullable;
mod m20261001_000001_fix_searching_for_identities;
mod m20261002_000002_fix_reaction_count_decay_overflow;
mod m20261008_000001_analyze_all_tables;
mod m20261009_000001_notification_read_marker_table;
mod m20261015_000001_gravity_expire_time;
mod m20261019_000001_events_content_type;
mod m20261022_000001_rename_reaction_tally_to_interaction_tally;
mod m20261022_000002_more_counters_forinteraction_tally;
mod m20261023_000001_decay_interaction_count;
mod m20261026_000001_one_reaction_per_post_per_identity;
mod m20261027_000001_report_resolution;
mod m20261028_000001_drop_alias_cache_table;
mod m20261030_000001_list_events_index;
mod m20261105_000001_setup_pg_search;
mod m20261105_000002_search_posts_using_pg_search;
mod m20261106_000001_drop_pg_search;
mod m20261109_000001_index_identities_in_post_text;
mod m20261110_000001_customer_tsvector_parser;
mod m20261110_000002_update_search_data;
mod m20261112_000002_search_alias_domain;
mod m20261113_000001_update_search_data_again;
mod m20261113_000002_blob_index;
mod m20261117_000001_rm_old_search_functions;
mod m20261117_000002_fix_removing_whitespace_from_query;
mod m20261118_000001_update_content_image_table;
mod m20261119_000001_fill_content_image_table;
mod m20261120_000001_deleted_events_table;
mod m20261120_000002_identity_audit_log;
mod m20261124_000001_relax_identity_fixing_checks;
mod m20261124_000002_add_calendar_tables;
mod m20261124_000002_identity_document_tables;
mod m20261125_000001_add_calendar_event_columns;
mod m20261127_000001_identity_audit_log_by_column;
mod m20261203_000001_profile_identity_index;
mod m20261207_000001_content_media_tables;
mod m20261209_000001_attributed_to_reaction_table;
mod m20261211_000001_backfill_attributed_to_reaction_table;
mod m20261211_000002_attribute_to_post_table;
mod m20261211_000003_backfill_attributed_to_post_table;
mod m20261223_000001_local_matches_production;
mod m20261223_000002_post_cache_table;
mod m20261223_000003_backfill_post_table;
mod m20261223_000005_events_identity_collection_sequence_index;
mod m20261223_000010_drop_unused_events_indices;
mod m20261228_000001_notification_trigger_unique_index;
mod m20261228_000002_one_repost_per_post_per_identity;
mod m20261228_000003_one_block_per_identity_pair;
mod m20261228_000004_one_follow_per_identity_pair;

mod old_entity;

pub struct Migrator;

#[async_trait::async_trait]
impl MigratorTrait for Migrator {
    fn migrations() -> Vec<Box<dyn MigrationTrait>> {
        vec![
            Box::new(m20220101_000001_create_table::Migration),
            Box::new(m20260430_000002_add_pairing_tables::Migration),
            Box::new(m20260504_000001_create_push_token_table::Migration),
            Box::new(m20260514_000001_widen_event_sequence::Migration),
            Box::new(m20260521_000001_add_event_previous_root::Migration),
            Box::new(m20260526_000001_add_content_post_quote::Migration),
            Box::new(m20260526_000002_add_content_repost_table::Migration),
            Box::new(m20260528_000001_reaction_opinion_to_positive::Migration),
            Box::new(m20260601_000001_add_content_report_table::Migration),
            Box::new(m20260601_000001_add_follower_lookup_indexes::Migration),
            Box::new(m20260604_000001_add_content_label_table::Migration),
            Box::new(m20260617_000001_add_notification_table::Migration),
            Box::new(m20260617_000002_drop_push_token_table::Migration),
            Box::new(m20260618_000001_timestamps_to_timestamptz::Migration),
            Box::new(m20260625_000001_add_event_key_indices::Migration),
            Box::new(m20260630_000001_add_verification_tables::Migration),
            Box::new(m20260707_164130_add_indices_for_sorting::Migration),
            Box::new(m20260707_191447_add_reply_counts_table::Migration),
            Box::new(m20260714_000001_add_url_info_cache_table::Migration),
            Box::new(m20260715_000001_add_moderator_table::Migration),
            Box::new(m20260717_000001_add_url_info_cache_raw_response::Migration),
            Box::new(m20260720_164457_add_reaction_counters::Migration),
            Box::new(m20260721_000001_add_ban_table::Migration),
            Box::new(m20260723_000001_add_ban_pagination_index::Migration),
            Box::new(m20260723_000002_add_ban_banned_by::Migration),
            Box::new(m20260727_000001_add_content_identity_field_columns::Migration),
            Box::new(m20260728_000001_add_content_post_attributed_url_table::Migration),
            Box::new(m20260804_000001_add_verification_claim_fields_index::Migration),
            Box::new(m20260804_000001_update_content_profile_update_columns::Migration),
            Box::new(m20260804_000003_content_profile_update_search_data::Migration),
            Box::new(m20260806_000001_content_post_search_data::Migration),
            Box::new(m20260807_000001_migrate_missing_content_profile_update_data::Migration),
            Box::new(m20260807_000002_align_report_categories_with_labels::Migration),
            Box::new(m20260810_000001_search_query_function::Migration),
            Box::new(m20260812_000001_add_content_attributed_to_reaction_table::Migration),
            Box::new(m20260812_000001_follow_table::Migration),
            Box::new(m20260812_000002_add_attributed_to_reaction_summaries::Migration),
            Box::new(m20260812_000002_fill_follow_table::Migration),
            Box::new(m20260812_000003_reaction_table::Migration),
            Box::new(m20260812_000004_backfill_reaction_tally_table::Migration),
            Box::new(m20260813_000001_block_table::Migration),
            Box::new(m20260817_000001_reaction_identity::Migration),
            Box::new(m20260817_000002_repost_table::Migration),
            Box::new(m20260818_000001_qoute_table::Migration),
            Box::new(m20260818_000002_reply_table::Migration),
            Box::new(m20260818_000003_reaction_count_decay::Migration),
            Box::new(m20260825_000001_default_follow_suggestions::Migration),
            Box::new(m20260826_195541_recreate_pairing_tables::Migration),
            Box::new(m20260901_000001_reaction_emoji_nullable::Migration),
            Box::new(m20260831_000001_always_include_hashtags_in_search_data::Migration),
            Box::new(m20260831_000002_reaction_tally_decayed_count::Migration),
            Box::new(m20260902_000001_add_event_application::Migration),
            Box::new(m20260903_000001_cache_post_indexes::Migration),
            Box::new(m20260903_000002_content_post_reply_parent_index::Migration),
            Box::new(m20260903_000001_reaction_decay_clamp_base::Migration),
            Box::new(m20260904_000001_remove_unused_tables::Migration),
            Box::new(m20260904_000003_recommended_feed_indices::Migration),
            Box::new(m20260908_000001_recommended_feed_more_indices::Migration),
            Box::new(m20260910_000001_profile_cache_table::Migration),
            Box::new(m20260910_000002_profile_search_include_identity::Migration),
            Box::new(m20260911_000001_add_alias_cache_table::Migration),
            Box::new(m20260914_000001_list_events_index::Migration),
            Box::new(m20260921_000001_split_on_any_whitespace_in_create_tsvector::Migration),
            Box::new(m20260929_000001_decayed_reaction_count_update_index::Migration),
            Box::new(m20260930_000001_url_info_cache_nullable::Migration),
            Box::new(m20261001_000001_fix_searching_for_identities::Migration),
            Box::new(m20261002_000002_fix_reaction_count_decay_overflow::Migration),
            Box::new(m20261008_000001_analyze_all_tables::Migration),
            Box::new(m20261009_000001_notification_read_marker_table::Migration),
            Box::new(m20261015_000001_gravity_expire_time::Migration),
            Box::new(m20261019_000001_events_content_type::Migration),
            Box::new(m20261022_000001_rename_reaction_tally_to_interaction_tally::Migration),
            Box::new(m20261022_000002_more_counters_forinteraction_tally::Migration),
            Box::new(m20261023_000001_decay_interaction_count::Migration),
            Box::new(m20261026_000001_one_reaction_per_post_per_identity::Migration),
            Box::new(m20261027_000001_report_resolution::Migration),
            Box::new(m20261028_000001_drop_alias_cache_table::Migration),
            Box::new(m20261030_000001_list_events_index::Migration),
            Box::new(m20261105_000001_setup_pg_search::Migration),
            Box::new(m20261105_000002_search_posts_using_pg_search::Migration),
            Box::new(m20261106_000001_drop_pg_search::Migration),
            Box::new(m20261109_000001_index_identities_in_post_text::Migration),
            Box::new(m20261110_000001_customer_tsvector_parser::Migration),
            Box::new(m20261110_000002_update_search_data::Migration),
            Box::new(m20261112_000002_search_alias_domain::Migration),
            Box::new(m20261113_000001_update_search_data_again::Migration),
            Box::new(m20261113_000002_blob_index::Migration),
            Box::new(m20261117_000001_rm_old_search_functions::Migration),
            Box::new(m20261117_000002_fix_removing_whitespace_from_query::Migration),
            Box::new(m20261118_000001_update_content_image_table::Migration),
            Box::new(m20261119_000001_fill_content_image_table::Migration),
            Box::new(m20261120_000001_deleted_events_table::Migration),
            Box::new(m20261120_000002_identity_audit_log::Migration),
            Box::new(m20261124_000001_relax_identity_fixing_checks::Migration),
            Box::new(m20261124_000002_add_calendar_tables::Migration),
            Box::new(m20261125_000001_add_calendar_event_columns::Migration),
            Box::new(m20261124_000002_identity_document_tables::Migration),
            Box::new(m20261127_000001_identity_audit_log_by_column::Migration),
            Box::new(m20261203_000001_profile_identity_index::Migration),
            Box::new(m20261207_000001_content_media_tables::Migration),
            Box::new(m20261209_000001_attributed_to_reaction_table::Migration),
            Box::new(m20261211_000001_backfill_attributed_to_reaction_table::Migration),
            Box::new(m20261211_000002_attribute_to_post_table::Migration),
            Box::new(m20261211_000003_backfill_attributed_to_post_table::Migration),
            Box::new(m20261223_000001_local_matches_production::Migration),
            Box::new(m20261223_000002_post_cache_table::Migration),
            Box::new(m20261223_000003_backfill_post_table::Migration),
            Box::new(m20261223_000005_events_identity_collection_sequence_index::Migration),
            Box::new(m20261223_000010_drop_unused_events_indices::Migration),
            Box::new(m20261228_000001_notification_trigger_unique_index::Migration),
            Box::new(m20261228_000002_one_repost_per_post_per_identity::Migration),
            Box::new(m20261228_000003_one_block_per_identity_pair::Migration),
            Box::new(m20261228_000004_one_follow_per_identity_pair::Migration),
        ]
    }
}
