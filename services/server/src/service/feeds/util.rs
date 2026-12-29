//! Small helpers shared across the feeds handlers.

use crate::service::proto::PageParams;

pub fn page_limit(page_params: &Option<PageParams>) -> u64 {
    page_params
        .as_ref()
        .and_then(|p| p.limit)
        .unwrap_or(50)
        .clamp(1, 200) as u64
}
