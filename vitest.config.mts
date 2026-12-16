import { defineConfig } from 'vitest/config';

/** Backend unit/integration tests. The frontend is built separately by react-scripts. */
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
