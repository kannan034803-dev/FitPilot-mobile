module.exports = api => {
  // Tests use jest/env.js instead of .env, so the real API key never ends up in Jest's cache.
  const isTest = api.env('test');
  return {
    presets: ['module:@react-native/babel-preset'],
    plugins: isTest
      ? []
      : [
          [
            // Reads .env at build time and inlines the values into the JS bundle.
            // After editing .env, restart Metro with: npx react-native start --reset-cache
            'module:react-native-dotenv',
            {
              moduleName: '@env',
              path: '.env',
              allowUndefined: true,
            },
          ],
        ],
  };
};
