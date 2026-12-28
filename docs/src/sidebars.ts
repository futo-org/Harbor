import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

const sidebars: SidebarsConfig = {
  docsSidebar: [
    {
      type: 'category',
      label: 'Overview',
      collapsed: false,
      items: ['intro', 'how-it-works', 'faq', 'servers', 'roadmap', 'support'],
    },
    {
      type: 'category',
      label: 'How Harbor Compares',
      items: [
        'compare/big-tech',
        'compare/mastodon',
        'compare/nostr',
        'compare/bluesky',
      ],
    },
    {
      type: 'category',
      label: 'Features',
      items: [
        'features/posts',
        'features/feeds',
        'features/reactions',
        'features/following',
        'features/profiles',
        'features/search',
        'features/notifications',
        'features/verifications',
        'features/web-of-trust',
        'features/moderation',
        'features/identity',
      ],
    },
    {
      type: 'category',
      label: 'Polycentric Protocol',
      items: [
        'protocol/overview',
        'protocol/data-model',
        'protocol/grpc',
        'protocol/server-auth',
        'protocol/verifiers',
      ],
    },
    {
      type: 'category',
      label: 'Developer',
      items: [
        'developer/setup',
        'developer/project-structure',
        'developer/examples',
        'developer/feed-paging',
        'developer/declaring-your-application',
        'developer/submitting-events',
        'developer/unread-notifications',
        'developer/live-sync',
        'developer/e2e-testing',
        'developer/branches-and-releases',
      ],
    },
    {
      type: 'category',
      label: 'Guides',
      items: [
        'guides/running-a-server',
        'guides/self-hosting-a-verifier',
        'guides/add-a-platform-verifier',
        'guides/setting-up-an-alias',
        'guides/share-links',
      ],
    },
    {
      type: 'category',
      label: 'Policies',
      items: [
        'privacy-policy',
        'content-policy',
        'content-policy-app-stores',
        'child-safety',
      ],
    },
  ],
};

export default sidebars;
