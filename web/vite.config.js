import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: false } } },
  build: {
    outDir: 'dist',
    // Mermaid and mathjs load on demand. Don't group them by hand: shared helpers would land in their chunk,
    // and the sign-in page would download 2.5 MB it never uses.
    chunkSizeWarningLimit: 1000,
  },
});
