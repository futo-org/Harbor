import { defineConfig } from 'wxt';

// 'local' | 'dev' | 'staging' | 'production', as in apps/harbor/app.config.ts.
const VARIANT = process.env.APP_VARIANT ?? 'production';
const IS_LOCAL = VARIANT === 'local';

// Unknown variants fall back to production
const { name: NAME, suffix: SUFFIX } = IS_LOCAL
  ? { name: 'Harbor Anywhere Local', suffix: '-local' }
  : VARIANT === 'dev'
    ? { name: 'Harbor Anywhere Dev', suffix: '-dev' }
    : VARIANT === 'staging'
      ? { name: 'Harbor Anywhere Staging', suffix: '-staging' }
      : { name: 'Harbor Anywhere', suffix: '' };

const GECKO_ID = `anywhere${SUFFIX}@harbor.social`;
// Written by tools/icons/generate-icons.ts from icons.yaml
const ICON_SUFFIX = SUFFIX;

// The Harbor site whose signed-in identity the extension signs in as.
const HARBOR_APP_URL = (
  process.env.EXPO_PUBLIC_HARBOR_APP_URL ??
  (IS_LOCAL ? 'http://localhost:8081' : 'https://harbor.social')
).replace(/\/+$/, '');

export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  vite: () => ({
    define: { __HARBOR_APP_URL__: JSON.stringify(HARBOR_APP_URL) },
  }),
  dev: { server: { port: 3010 } },
  // Named by the manifest's version, not package.json's.
  zip: { artifactTemplate: '{{name}}-{{version}}-{{browser}}.zip' },
  manifest: ({ browser }) => ({
    name: NAME,
    // Stores only take a version above the last; CI sets one for each build.
    ...(process.env.EXTENSION_VERSION && {
      version: process.env.EXTENSION_VERSION,
    }),
    description: 'Harbor on any page on the web.',
    icons: Object.fromEntries(
      [16, 32, 48, 128].map((size) => [size, `icon/${size}${ICON_SUFFIX}.png`]),
    ),
    // Reads each page's canonical address, description and image, on the
    // sites the user allows (kept in storage).
    permissions: ['tabs', 'scripting', 'storage'],
    host_permissions: ['<all_urls>'],
    content_security_policy: {
      extension_pages:
        "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
    },
    ...(browser !== 'safari' && { action: {} }),
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: GECKO_ID,
          data_collection_permissions: { required: ['none'] },
        },
      },
    }),
  }),
});
