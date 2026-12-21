const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const {
  withStorybook,
} = require('@storybook/react-native/metro/withStorybook');

// withStorybook sends a telemetry event on every start unless this is set; it
// ignores `core.disableTelemetry`
process.env.STORYBOOK_DISABLE_TELEMETRY = 'true';

const config = getDefaultConfig(__dirname);

if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

// Exclude the whole e2e/ directory because we write to it while running the
// tests.
// In SDK 58 any watched file change mid-render breaks dev server rendering
// (expo/expo#51871).
config.resolver.blockList = [...config.resolver.blockList, /[\\/]e2e[\\/]/];

// Web server rendering runs every route module, and Storybook keeps its state
// on globalThis, which holds each render bundle the dev server runs in memory
// until Metro runs out of heap
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolution = context.resolveRequest(context, moduleName, platform);
  if (
    context.customResolverOptions?.environment === 'node' &&
    resolution.filePath === path.join(__dirname, '.rnstorybook/index.tsx')
  ) {
    return {
      type: 'sourceFile',
      filePath: path.join(
        __dirname,
        'src/features/storybook/StorybookServerStub.tsx',
      ),
    };
  }
  return resolution;
};

// Disabled, it resolves every Storybook import to an empty module, which keeps
// it out of non-dev bundles
module.exports = withStorybook(config, {
  enabled: ['local', 'dev'].includes(process.env.APP_VARIANT),
});
