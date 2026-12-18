import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: false } } },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 2500,
    rollupOptions: { output: { manualChunks: (id) => (id.includes('mermaid') || id.includes('cytoscape') || id.includes('d3') ? 'mermaid' : id.includes('mathjs') ? 'mathjs' : id.includes('katex') ? 'katex' : undefined) } },
  },
});
