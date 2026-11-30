import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // The first run downloads the MongoDB binary.
    hookTimeout: 180_000,
    coverage: { include: ['src/**'], exclude: ['src/server.ts', 'src/scripts/**'] },
  },
});
