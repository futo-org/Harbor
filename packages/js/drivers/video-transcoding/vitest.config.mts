import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import type { BrowserCommand } from 'vitest/node';

const CONFORMANCE_OUTPUT_DIR = resolve(
  process.env.CONFORMANCE_OUTPUT_DIR ??
    join(dirname(fileURLToPath(import.meta.url)), 'conformance-output'),
);

/** Saves a transcode result where `pnpm test:conformance` looks for it. */
const writeConformanceOutput: BrowserCommand<
  [platform: string, file: string, base64: string]
> = async (_context, platform, file, base64) => {
  const path = resolve(CONFORMANCE_OUTPUT_DIR, platform, file);
  if (!path.startsWith(`${CONFORMANCE_OUTPUT_DIR}/`)) {
    throw new Error(`${file} is outside the conformance output directory.`);
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, Buffer.from(base64, 'base64'));
};

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      provider: playwright(),
      // The web engine needs WebCodecs H.264 encode/decode and ImageDecoder for GIF.
      instances: [{ browser: 'chromium' }],
      commands: { writeConformanceOutput },
    },
  },
});
