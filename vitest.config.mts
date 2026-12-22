import { defineConfig } from 'vitest/config';

// Unit/integration tests (`npm test`, `npm run check`). E2E lives in tests/e2e (Playwright).
// Default environment is node; a React component test opts into jsdom with
// `// @vitest-environment jsdom` at the top of the file.
export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
});
