import type * as Preset from '@docusaurus/preset-classic';
import type { Config } from '@docusaurus/types';
import tailwindPostcss from '@tailwindcss/postcss';
import { themes as prismThemes } from 'prism-react-renderer';
import codeRegion from './plugins/code-region/index';
import grpcApiPlugin from './plugins/grpc-api/index';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

const SOCIAL_CARD_ALT = 'Harbor';
// `docusaurus start` runs in development, `docusaurus build` in production
const ICON_SUFFIX = process.env.NODE_ENV === 'development' ? '-dev' : '';

const config: Config = {
  title: 'Harbor',
  tagline: 'Share to the world, not platforms.',
  favicon: `img/favicon${ICON_SUFFIX}.ico`,
  headTags: [
    {
      tagName: 'link',
      attributes: {
        rel: 'apple-touch-icon',
        href: `/apple-touch-icon${ICON_SUFFIX}.png`,
      },
    },
  ],

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: {
      removeLegacyPostBuildHeadAttribute: true,
      // The cascade-layers polyfill boosts Infima's specificity above
      // custom.css, so :root overrides there never apply.
      useCssCascadeLayers: false,
    },
    faster: true,
  },

  url: 'https://join.harbor.social',
  baseUrl: '/',

  organizationName: 'FUTO',
  projectName: 'polycentric',

  onBrokenLinks: 'throw',

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  plugins: [
    // The gRPC API reference, generated from the proto files.
    grpcApiPlugin,
    // Tailwind (v4) for the landing pages; docs pages stay on Infima.
    async function tailwindPlugin() {
      return {
        name: 'tailwind-plugin',
        configurePostCss(postcssOptions) {
          postcssOptions.plugins.push(tailwindPostcss);
          return postcssOptions;
        },
      };
    },
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          // Markdown content lives in ./content (not the Docusaurus default ./docs).
          path: 'content',
          // The landing page lives at the site root (src/pages/index.tsx);
          // docs are served under /docs.
          routeBasePath: 'docs',
          sidebarPath: './src/sidebars.ts',
          // See plugins/code-region.
          remarkPlugins: [codeRegion],
          editUrl: 'https://code.futo.org/harbor/harbor/_edit/develop/docs/',
        },
        // No blog.
        blog: false,
        theme: {
          customCss: ['./src/tailwind.css', './src/custom.css'],
        },
      } satisfies Preset.Options,
    ],
  ],

  markdown: {
    mermaid: true,
  },
  themes: ['@docusaurus/theme-mermaid'],

  themeConfig: {
    // The link preview card, shared with the web app
    image: 'img/harbor-social-card.png',
    // Docusaurus emits og:image and twitter:image but no alt text for them
    metadata: [
      {
        property: 'og:image:alt',
        content: SOCIAL_CARD_ALT,
      },
      {
        name: 'twitter:image:alt',
        content: SOCIAL_CARD_ALT,
      },
    ],
    colorMode: {
      // Default to dark, but still honor the user's stored/OS preference and
      // keep the toggle.
      defaultMode: 'dark',
      respectPrefersColorScheme: true,
      disableSwitch: false,
    },
    navbar: {
      title: 'Harbor',
      logo: {
        alt: 'Harbor',
        src: 'img/logo.png',
      },
      items: [
        {
          to: '/apps',
          label: 'Apps',
          position: 'left',
        },
        {
          type: 'docSidebar',
          sidebarId: 'docsSidebar',
          label: 'Docs',
          position: 'left',
        },
        {
          to: '/docs/faq',
          label: 'FAQ',
          position: 'left',
        },
        {
          href: 'https://code.futo.org/harbor/harbor',
          label: 'Code',
          position: 'right',
        },
        {
          href: 'https://store.harbor.social',
          label: 'Merch',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Download',
          items: [
            { label: 'Web app', href: 'https://harbor.social' },
            {
              label: 'Android APK',
              href: 'https://static.harbor.social/apk/production/harbor-latest.apk',
            },
            {
              label: 'iOS (TestFlight)',
              href: 'https://testflight.apple.com/join/bZ8py7Ny',
            },
          ],
        },
        {
          title: 'Docs',
          items: [
            { label: 'Introduction', to: '/docs' },
            { label: 'Host a Server', to: '/docs/guides/running-a-server' },
            { label: 'Protocol', to: '/docs/protocol/overview' },
            { label: 'Roadmap', to: '/docs/roadmap' },
          ],
        },
        {
          title: 'Community',
          items: [{ label: 'Chat', href: 'https://chat.futo.org' }],
        },
        {
          title: 'More',
          items: [
            { label: 'App', href: 'https://harbor.social' },
            {
              label: 'Forgejo',
              href: 'https://code.futo.org/harbor/harbor',
            },
            { label: 'Merch', href: 'https://store.harbor.social' },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} FUTO Holdings, Inc.`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
      additionalLanguages: ['protobuf', 'bash'],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
