import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Unit tests for pure logic (money, dates, rules). Playwright keeps tests/e2e.
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
