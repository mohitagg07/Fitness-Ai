module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      ['babel-preset-expo', { jsxImportSource: 'nativewind' }],
      'nativewind/babel',
    ],
    // babel-preset-expo detects the Reanimated 4 / Worklets transform.
    // Keep production-only console stripping as before.
    env: {
      production: {
        plugins: ['transform-remove-console'],
      },
    },
  };
};
