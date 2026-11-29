const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Force one physical TanStack Query copy across providers and hooks.
// This resolver pin prevents duplicate QueryClient contexts in the bundle.
const TANSTACK_ROOT = path.resolve(__dirname, 'node_modules', '@tanstack');

config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules || {}),
  '@tanstack/react-query': path.join(TANSTACK_ROOT, 'react-query'),
  '@tanstack/react-query-persist-client': path.join(TANSTACK_ROOT, 'react-query-persist-client'),
  '@tanstack/query-core': path.join(TANSTACK_ROOT, 'query-core'),
  '@tanstack/query-persist-client-core': path.join(TANSTACK_ROOT, 'query-persist-client-core'),
  '@tanstack/query-async-storage-persister': path.join(TANSTACK_ROOT, 'query-async-storage-persister'),
};

config.resolver.unstable_enablePackageExports = true;
config.resolver.unstable_conditionNames = ['require', 'react-native'];

// Keep NativeWind's CSS pipeline around the existing Expo resolver config.
// Do not remove or change the TanStack pins above.
module.exports = withNativeWind(config, { input: './global.css' });
