import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Deployed at https://mark-brannan.github.io/searoom/
export default defineConfig({
  base: '/searoom/',
  plugins: [react()],
  build: {
    rolldownOptions: {
      // Rolldown 1.3 (vite 8.4) folds the code the entry shares with the lazy
      // modes (store, engine) into index-*.js, since every mode's importer
      // has it loaded already. The first load is about the same size either
      // way, but index-*.js is what scripts/bundle-budget.mjs measures as the
      // main chunk, so keep the shared code in its own chunk as before.
      experimental: { chunkOptimization: { avoidRedundantChunkLoads: false } },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.mjs'],
  },
});
