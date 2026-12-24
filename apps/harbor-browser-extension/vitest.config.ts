import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  plugins: [WxtVitest()],
  // WxtVitest leaves out the defines from wxt.config.ts's `vite`.
  define: { __HARBOR_APP_URL__: JSON.stringify('https://harbor.social') },
  test: { include: ['src/**/*.test.ts'] },
});
