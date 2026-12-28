import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => ({
  // Keep the native dev server's dependency cache and command lock separate from npm run dev.
  ...(process.env.STILLHARBOUR_DESKTOP_DEV === '1' && { cacheDir: 'node_modules/.vite-desktop' }),
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      ...(mode === 'desktop-test' && process.env.STILLHARBOUR_REACT_PROFILE === '1'
        ? { 'react-dom/client': 'react-dom/profiling' }
        : {}),
    },
  },
  plugins: [react()],
  // The matcher is first imported inside a worker. Discover it before Vite
  // serves the page so the first scan doesn't trigger a full reload.
  optimizeDeps: { include: ['@vladmandic/face-api'] },
  server: {
    host: '127.0.0.1',
    port: Number(process.env.STILLHARBOUR_PORT ?? 1420),
    strictPort: true,
    // A development reverse proxy may route this path to the frontend.
    // Keep the original Host for the gallery's exact origin check.
    ...(process.env.STILLHARBOUR_SHARING_ORIGIN && {
      proxy: { '^/s(?:/|$)': { target: 'http://127.0.0.1:47831', changeOrigin: false } },
    }),
    watch: { ignored: ['**/target/**'] },
  },
  clearScreen: false,
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.tsx', 'tests/desktop/**/*.test.mjs'],
  },
}));
