import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
  },
  // Amplify (Gen 3) sets these for deployments and `aws amplifygen3 local run`.
  // Vite-based apps inline them into browser code with `define` (official
  // framework docs pattern). Empty strings when unset -> local-first demo mode.
  define: {
    'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(
      process.env.AMPLIFY_BACKEND_URL ?? '',
    ),
    'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '',
    ),
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
