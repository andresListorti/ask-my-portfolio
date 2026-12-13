// Cache and pool settings keep the tests runnable from a git worktree whose node_modules is a junction.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  cacheDir: '.cache/vitest',
  resolve: { preserveSymlinks: true },
  test: { pool: 'threads', include: ['**/*.test.ts'], exclude: ['node_modules/**', '.next/**'] },
});
