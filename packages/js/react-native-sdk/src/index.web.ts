import 'fast-text-encoding';

export * from '@polycentric/js-sdk';
export * as types from '@polycentric/js-sdk';
export type {
  EventKey,
  LabelSet,
  PostLabel,
  QueryOpts,
  QueryResultFfi,
} from '@polycentric/js-wasm/web';
export {
  AttributedToSort,
  EmitMode,
  FeedSort,
  FetchMode,
  isModerationLabel,
  labelsChanged,
  labelsFromFeedResponse,
  labelsFromGetPostResponse,
  labelsFromGetProfileResponse,
  labelsFromGetVerificationClaimResponse,
  labelsFromNotificationsResponse,
  labelsFromSearchResponse,
  labelsFromTargetedVerificationClaimsResponse,
  labelsFromThreadResponse,
  labelsFromVerificationClaimsResponse,
  moderationLabels,
  PolycentricCore,
  Query,
  QueryStatus,
  SearchPostsSort,
  SearchUsersSort,
  UpdateMode,
  // Consumers must `await` the ubrn web init before constructing a client
  // (it loads and initializes the wasm module).
  uniffiInitAsync,
} from '@polycentric/js-wasm/web';
export {
  type CreatePolycentricClientConfig,
  createIdentity,
} from './create-polycentric-client.shared';
export { createPolycentricClient } from './create-polycentric-client.web';
