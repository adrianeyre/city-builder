// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Determinism rules for the simulation (PRD §5.1, ADR-0002): no `Math.random`, no transcendental
 * or engine-dependent `Math` functions, no `**`, no clocks, and no DOM, Pixi or UI imports.
 */
const BANNED_MATH = [
  'random',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'sinh',
  'cosh',
  'tanh',
  'asinh',
  'acosh',
  'atanh',
  'exp',
  'expm1',
  'log',
  'log1p',
  'log2',
  'log10',
  'pow',
  'sqrt',
  'cbrt',
  'hypot',
  'fround',
];

export const simRules = {
  'no-restricted-properties': [
    'error',
    ...BANNED_MATH.map((property) => ({
      object: 'Math',
      property,
      message: `Math.${property} is banned in /src/sim: simulation state is integers only and must be deterministic across engines (ADR-0002). Use the seeded Rng or integer maths.`,
    })),
    {
      object: 'Date',
      property: 'now',
      message: 'Clocks are banned in /src/sim; time comes from Ticks.',
    },
    {
      object: 'performance',
      property: 'now',
      message: 'Clocks are banned in /src/sim; time comes from Ticks.',
    },
  ],
  'no-restricted-syntax': [
    'error',
    {
      selector: "BinaryExpression[operator='**'], AssignmentExpression[operator='**=']",
      message:
        '`**` is banned in /src/sim (it is Math.pow); use integer multiplication or a lookup table.',
    },
    {
      selector: "NewExpression[callee.name='Date']",
      message: 'Dates are banned in /src/sim; time comes from Ticks.',
    },
    {
      selector: 'NewExpression[callee.name=/^Float(32|64)Array$/]',
      message: 'Simulation layers are integer typed arrays only (ADR-0002).',
    },
  ],
  'no-restricted-globals': [
    'error',
    ...[
      'window',
      'document',
      'navigator',
      'self',
      'globalThis',
      'location',
      'localStorage',
      'indexedDB',
      'requestAnimationFrame',
      'setTimeout',
      'setInterval',
      'postMessage',
      'performance',
      'Worker',
      'HTMLElement',
      'HTMLCanvasElement',
    ].map((name) => ({
      name,
      message: `${name} is banned in /src/sim: the simulation is pure and runs headless (PRD §5.1).`,
    })),
  ],
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['pixi.js', 'pixi.js/*', '@pixi/*'],
          message: 'Rendering imports are banned in /src/sim.',
        },
        {
          group: ['svelte', 'svelte/*', '*.svelte'],
          message: 'UI imports are banned in /src/sim.',
        },
        {
          group: [
            '**/render/**',
            '**/ui/**',
            '**/input/**',
            '**/worker/**',
            '**/audio/**',
            '**/save/**',
          ],
          message: '/src/sim must not depend on other layers; they depend on it.',
        },
      ],
    },
  ],
};

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'node_modules/',
      'public/atlas/',
      'coverage/',
      'test-results/',
      'playwright-report/',
      'assets/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...svelte.configs['flat/recommended'],
  prettier,
  ...svelte.configs['flat/prettier'],
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-console': ['warn', { allow: ['warn', 'error', 'log'] }],
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser, extraFileExtensions: ['.svelte'] },
    },
  },
  {
    files: ['src/sim/**/*.ts'],
    languageOptions: { globals: {} },
    rules: simRules,
  },
);
