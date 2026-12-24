import 'fast-text-encoding';

// Side-effect: ubrn-generated TurboModule install + uniffi version check.
import './uniffi-init';

export * from '@polycentric/js-sdk';
export * as types from '@polycentric/js-sdk';
export { createPolycentricClient } from './create-polycentric-client';
export {
  type CreatePolycentricClientConfig,
  createIdentity,
} from './create-polycentric-client.shared';
export type {
  EventKey,
  LabelSet,
  Logger,
  PostLabel,
  PublicKey,
  QueryObservable,
  QueryObserver,
  QueryOpts,
  QueryResultFfi,
} from './generated/rn/polycentric_core';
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
  setLogger,
  UpdateMode,
} from './generated/rn/polycentric_core';
