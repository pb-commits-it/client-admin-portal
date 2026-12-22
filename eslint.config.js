import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/',
      '.build/',
      'node_modules/',
      '.toolchain/',
      'src/vendor/',
      'scripts/verify-clearance.mjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}', 'test/**/*.ts'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_' },
      ],
      eqeqeq: ['error', 'smart'],
      'no-console': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]',
          message:
            'dangerouslySetInnerHTML is forbidden; render untrusted text via Preact text nodes only.',
        },
        {
          selector: 'MemberExpression[property.name="innerHTML"]',
          message: 'innerHTML assignment is forbidden in portal code.',
        },
        {
          selector: 'MemberExpression[property.name="outerHTML"]',
          message: 'outerHTML assignment is forbidden in portal code.',
        },
        {
          selector: 'MemberExpression[property.name="insertAdjacentHTML"]',
          message: 'insertAdjacentHTML is forbidden in portal code.',
        },
        {
          selector:
            'CallExpression[callee.object.name="document"][callee.property.name="write"]',
          message: 'document.write is forbidden in portal code.',
        },
      ],
    },
  },
  {
    files: ['tools/**/*.mjs', 'eslint.config.js', 'vite.config.ts'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
);
