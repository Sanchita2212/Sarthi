import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import react from 'eslint-plugin-react';

// Layer rules (see docs/RULES.md). Lower layers must never import upper layers.
const ban = (...groups) => ({ 'no-restricted-imports': ['error', { patterns: groups.map((g) => ({ group: g.paths, message: g.msg })) }] });

export default [
  { ignores: ['dist'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'react-hooks': reactHooks, react },
    rules: { ...reactHooks.configs.recommended.rules, 'react/jsx-uses-vars': 'error', 'react/jsx-uses-react': 'off', 'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] },
  },
  // domain = pure logic
  { files: ['src/domain/**', 'src/data/**', 'src/config/**'], rules: ban({ paths: ['react', 'react-*', '**/store/**', '**/services/**', '**/components/**', '**/features/**', '**/hooks/**', '**/i18n/**', '**/app/**'], msg: 'domain/data/config are pure: no React, store, services or UI imports.' }) },
  { files: ['src/domain/**'], rules: ban({ paths: ['**/data/**'], msg: 'domain functions receive data as arguments; never import seed data.' }, { paths: ['react', 'react-*', '**/store/**', '**/services/**', '**/components/**', '**/features/**', '**/hooks/**', '**/i18n/**', '**/app/**'], msg: 'domain is pure.' }) },
  { files: ['src/store/**', 'src/services/**'], rules: ban({ paths: ['**/components/**', '**/features/**', '**/app/**'], msg: 'store/services must not depend on UI.' }) },
  { files: ['src/components/**'], rules: ban({ paths: ['**/features/**', '**/app/**'], msg: 'shared components must not import features.' }) },
  { files: ['src/features/**'], rules: ban({ paths: ['**/app/**'], msg: 'features must not import app wiring.' }, { paths: ['../*/*', '!../../*'], msg: 'features must not import from other features; lift shared code to components/ or domain/.' }) },
];
