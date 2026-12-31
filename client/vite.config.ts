import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      // Dev proxy: the browser calls /api/* and Vite forwards it to Express.
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      // Menu photos are stored as /uploads/... relative paths (same as production).
      '/uploads': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
