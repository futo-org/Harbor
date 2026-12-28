import { router } from 'expo-router';
import { withIdentity } from '../lib/authGate';
import type { PostData } from '../lib/polycentric-hooks/helpers';
import { encodeAnywhereUrl } from '../util/anywhere-url';

/** Query param carrying where onboarding should land the user afterwards. */
export const RETURN_TO_PARAM = 'returnTo';

/** Query param carrying the pairing code in a pairing link. */
export const PAIRING_CODE_PARAM = 'code';

/** In-app absolute paths only, so `?returnTo=` cannot redirect off-site.
 *  `/` is excluded: the onboarding welcome screen also serves it. */
export function safeReturnTo(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\/(?!\/)/.test(value)) return null;
  return value === '/' ? null : value;
}

export type OpenComposeOptions = {
  replyTo?: PostData['id'];
  quote?: PostData['id'];
  /** Immediately launch the image picker once the composer mounts. */
  attachImage?: boolean;
  /** The address of the page the post is about. */
  attributedTo?: string;
};

export function openCompose(options: OpenComposeOptions = {}) {
  const { replyTo, quote, attachImage, attributedTo } = options;
  const params = new URLSearchParams();

  if (replyTo) {
    params.set('replyTo', replyTo);
  }

  if (quote) {
    params.set('quote', quote);
  }

  if (attachImage) params.set('attach', '1');

  // The router decodes params once more than they were encoded.
  if (attributedTo) params.set('about', attributedTo.replace(/%/g, '%25'));

  const queryString = params.toString();

  withIdentity(() =>
    router.navigate(
      queryString
        ? `${Routes.tabs.feed.compose}?${queryString}`
        : Routes.tabs.feed.compose,
    ),
  );
}

export const Routes = {
  tabs: {
    feed: {
      index: '/feed',
      compose: '/feed/compose',
    },
    search: '/search',
    explore: {
      index: '/explore',
      people: '/explore/people',
      search: '/explore/search',
    },
    anywhere: {
      index: '/anywhere',
      /** A web page and the posts about it. */
      url: (url: string) => `/anywhere/u/${encodeAnywhereUrl(url)}` as const,
      browserExtension: {
        /** Where to get the browser extension. */
        index: '/anywhere/browser-extension',
        /** The screen the browser extension frames. */
        panel: '/anywhere/browser-extension/panel',
      },
    },
    calendarEvents: '/events',
    claims: '/claims',
    profile: (identityId: string) => `/${identityId}` as const,
    profileVerificationClaims: (identityId: string) =>
      `/${identityId}/verifications/claims` as const,
    profileVerificationVerifies: (identityId: string) =>
      `/${identityId}/verifications/verifies` as const,
    profileFollowing: (identityId: string) =>
      `/${identityId}/following` as const,
    profileFollowers: (identityId: string) =>
      `/${identityId}/followers` as const,
    editProfile: (identityId: string) => `/${identityId}/edit` as const,
    profileIdentity: (identityId: string) => `/${identityId}/identity` as const,
    profilePhoto: (identityId: string) => `/${identityId}/photo` as const,
    profileBanner: (identityId: string) => `/${identityId}/banner` as const,
    post: (identityId: string, keyFingerprint: string, sequence: string) =>
      `/${identityId}/post/${keyFingerprint}/${sequence}` as const,
    postQuotes: (
      identityId: string,
      keyFingerprint: string,
      sequence: string,
    ) => `/${identityId}/post/${keyFingerprint}/${sequence}/quotes` as const,
    postReposts: (
      identityId: string,
      keyFingerprint: string,
      sequence: string,
    ) => `/${identityId}/post/${keyFingerprint}/${sequence}/reposts` as const,
    postImage: (
      identityId: string,
      keyFingerprint: string,
      sequence: string,
      /** 1-based image position, as it appears in the URL. */
      index: number,
    ) =>
      `/${identityId}/post/${keyFingerprint}/${sequence}/image/${index}` as const,
    verification: (
      identityId: string,
      keyFingerprint: string,
      sequence: string,
    ) => `/${identityId}/verifications/${keyFingerprint}/${sequence}` as const,
    calendarEvent: (
      identityId: string,
      keyFingerprint: string,
      sequence: string,
    ) => `/${identityId}/event/${keyFingerprint}/${sequence}` as const,
    claimImage: (
      identityId: string,
      keyFingerprint: string,
      sequence: string,
      /** 1-based image position, as it appears in the URL. */
      index: number,
    ) =>
      `/${identityId}/verifications/${keyFingerprint}/${sequence}/image/${index}` as const,
    settings: {
      index: '/settings',
      identity: '/settings/identity',
      pairIdentity: '/settings/pair-identity',
      createBackup: '/settings/create-backup',
      checkBackup: '/settings/check-backup',
      deleteIdentity: '/settings/delete-identity',
      servers: '/settings/servers',
      syncEvents: '/settings/sync-events',
      verificationAuthorities: '/settings/verification-authorities',
      privateKey: '/settings/private-key',
      appearance: '/settings/appearance',
      moderationSettings: '/settings/moderation-settings',
      blockedTopics: '/settings/blocked-topics',
      blockedUsers: '/settings/blocked-users',
      legalNotices: '/settings/legal-notices',
      feedback: '/settings/feedback',
      logs: '/settings/logs',
      featureFlags: '/settings/feature-flags',
      clientInformation: '/settings/client-information',
      reportBug: '/settings/report-bug',
    },
    moderation: {
      banList: '/moderation/ban-list',
      reports: '/moderation/reports',
    },
  },
  onboarding: {
    index: '/',
    login: '/login',
    pair: '/login/pair',
    recover: '/login/recover',
    signup: {
      index: '/signup',
    },
  },
  storybook: '/storybook',
} as const;
