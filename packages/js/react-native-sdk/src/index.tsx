import 'fast-text-encoding';

// Side-effect: ubrn-generated TurboModule install + uniffi version check.
import './uniffi-init';

export * from '@polycentric/js-sdk';
export * as types from '@polycentric/js-sdk';

export {
  AttributedToSort,
  EmitMode,
  FeedSort,
  FetchMode,
  isModerationLabel,
  labelsChanged,
  labelsFromFeedResponse,
  labelsFromNotificationsResponse,
  labelsFromSearchResponse,
  labelsFromThreadResponse,
  labelsFromGetPostResponse,
  labelsFromGetProfileResponse,
  labelsFromVerificationClaimsResponse,
  labelsFromTargetedVerificationClaimsResponse,
  labelsFromGetVerificationClaimResponse,
  PolycentricCore,
  Query,
  QueryStatus,
  SearchPostsSort,
  SearchUsersSort,
  UpdateMode,
  setLogger,
  moderationLabels,
} from './generated/rn/polycentric_core';
export type {
  EventKey,
  Logger,
  PublicKey,
  QueryObservable,
  QueryObserver,
  QueryResultFfi,
  QueryOpts,
  LabelSet,
  PostLabel,
} from './generated/rn/polycentric_core';

export {
  createPolycentricClient,
  createIdentity,
} from './create-polycentric-client';
export type { CreatePolycentricClientConfig } from './create-polycentric-client';
