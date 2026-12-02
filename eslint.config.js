// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'node_modules/*'],
  },
  {
    files: ['**/*.test.js', '**/*.test.ts', '**/*.test.tsx'],
    languageOptions: { globals: { ...require('globals').jest, ...require('globals').node } },
    // jest.mock factories must use require(); babel-jest hoists them above imports.
    rules: { '@typescript-eslint/no-require-imports': 'off', 'import/first': 'off' },
  },
  {
    // The API server is CommonJS running on Node, not React Native.
    files: ['server/**/*.js', 'scripts/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: require('globals').node },
  },
  {
    // React Compiler rules added in eslint-config-expo 56. They flag existing
    // patterns (setState in effects, refs read during render, Date.now() in
    // render), not upgrade breakage; fixing them is a separate follow-up.
    rules: {
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/purity': 'off',
    },
  },
  {
    // Raw quotes in <Text> render fine in React Native; this rule targets HTML.
    rules: { 'react/no-unescaped-entities': 'off' },
  },
]);
