import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    // Dataset/vector tests rebuild the whole corpus (several seconds on this
    // machine). The default 5s timeout made `pnpm test` flaky under load; the
    // assertions are unchanged.
    testTimeout: 30_000,
    include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    exclude: [
      'node_modules',
      'dist',
      '.astro',
      'tests/e2e/**',
      'playwright.config.*',
    ],
  },
})
