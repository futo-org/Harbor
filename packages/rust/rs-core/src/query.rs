//! Observable-query subsystem: the `QueryClient<T>` registry, the
//! per-RPC handlers it dispatches to, and the gRPC transport helper.
//! Public surface (`QueryClient`, `Query`, `QueryOpts`, `FetchMode`,
//! etc.) is re-exported from this module so consumers don't depend on
//! the internal file layout.

pub mod application;
pub mod auth;
pub(crate) mod blocks;
pub mod calendar;
pub mod client;
pub mod event;
pub mod feed;
pub mod graph;
pub mod heads;
pub mod moderation;
pub mod notification;
pub mod pagination;
pub mod profile;
pub mod query_observable;
pub mod reactions;
pub mod search;
pub mod trace;
pub mod transport;
pub(crate) mod validation;
pub mod verifications;

pub use client::{
    EmitMode, FetchMode, MaybeSend, MergeFn, QueryClient, QueryFnBox, QueryFutureBox, QueryKey,
    QueryOpts, QueryState, UpdateMode,
};
pub use query_observable::{
    QueryObservable, QueryObserver, QueryResult, QueryResultFfi, QueryStatus, ToFfiBytes,
};
pub use transport::GrpcChannel;

/// Open a channel and adapt transport errors for the observable API.
pub async fn channel(server_url: &str, login: Option<&auth::Login>) -> Result<GrpcChannel, String> {
    transport::channel(server_url, login)
        .await
        .map_err(|error| error.to_string())
}
