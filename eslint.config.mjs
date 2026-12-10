import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

// Next's recommended rules (React, hooks, accessibility basics) plus TypeScript.
// `npm run lint` checks src; the build does not run it.
const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

export default [
  { ignores: ['.next/**', 'node_modules/**', '.open-next/**', 'playwright-report/**', 'test-results/**', 'public/**'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
];
