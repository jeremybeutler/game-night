import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

/** The API during `npm run dev`. In production there is no second process. */
const DEV_API = process.env.VITE_DEV_API ?? 'http://localhost:3001';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // Point at the shared source, not a build artifact: one `tsc` graph
      // across the workspace means a contract change fails fast in the editor.
      '@gn/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
    },
  },
  server: {
    // Bind all interfaces so a phone on the same wifi can load the dev client.
    host: true,
    port: 5173,
    // Proxying makes dev same-origin, exactly like production. That is the
    // point: the client never needs to know an API URL, so there is no
    // environment-specific socket config that can be wrong in one place only.
    proxy: {
      '/socket.io': { target: DEV_API, ws: true, changeOrigin: true },
      '/api': { target: DEV_API, changeOrigin: true },
      '/health': { target: DEV_API, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
