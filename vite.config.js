import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2024',
    license: { fileName: 'third-party-licenses.md' },
    rolldownOptions: { input: ['index.html', 'vergleich.html', 'info.html', 'datenschutz.html'] },
  },
  worker: { format: 'es' },
  server: { port: 8791, strictPort: true, host: '127.0.0.1' },
  optimizeDeps: { exclude: ['maplibre-gl'] },
});
