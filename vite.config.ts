import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** The dev server and `vite preview` both run here (the Playwright tests too). */
export const PORT = 5184;

const bench = process.env['BENCH'] === 'true';
/**
 * `--coverage` (CI's unit-test shards): v8's instrumentation makes the simulation-heavy tests, such
 * as the balance runs, about four times slower, so they get five times as long.
 */
const coverage = process.argv.some((arg) => arg === '--coverage' || arg.startsWith('--coverage.'));

// `base` is `/` in production (custom domain) and `/pr-preview/pr-N/` for PR previews, passed with
// `vite build --base` (ADR-0003).
export default defineConfig({
  plugins: [svelte()],
  server: { port: PORT, strictPort: true },
  preview: { port: PORT, strictPort: true },
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    sourcemap: true,
    // PixiJS alone is about 550 kB minified and the game about 300 kB more; the first-load budget
    // (`pnpm budgets`, PRD §6.4) is the real limit, so the warning is set just above the bundle.
    // Explore's lazily loaded chunk (Three.js and the 3D scene) is about 1.5 MB; it is never part of
    // the first load (see `pnpm budgets`).
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      // The game, and the static landing page at /about/ (plain HTML and CSS, no JavaScript).
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        about: fileURLToPath(new URL('./about/index.html', import.meta.url)),
      },
      output: {
        // Explore's renderer (ADR-0014) loads only when the player explores, through dynamic
        // imports. Its chunks (Three.js and the 3D scene) are named `explore-*`, so `pnpm budgets`
        // can keep them out of the first load. Naming only: the split is the dynamic imports'.
        chunkFileNames(chunk) {
          const explore = chunk.moduleIds.some(
            (id) =>
              id.includes('/node_modules/three/') ||
              /\/src\/explore\/(scene\/|session|preview)/.test(id) ||
              /\/src\/ui\/(ExploreOverlay|ExplorerPanel)\.svelte/.test(id),
          );
          return explore ? 'assets/explore-[name]-[hash].js' : 'assets/[name]-[hash].js';
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: bench ? ['bench/**/*.bench.test.ts'] : ['tests/**/*.test.ts'],
    testTimeout: bench ? 120_000 : 20_000 * (coverage ? 5 : 1),
    // With `--coverage` (CI's unit-test shards, which send it to Codecov).
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,svelte}', 'scripts/**/*.ts'],
      reporter: ['text-summary', 'lcov'],
    },
  },
});
