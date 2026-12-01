import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    // Permite abrir a interface pelo endereço encaminhado do GitHub Codespaces (*.app.github.dev).
    allowedHosts: ['.app.github.dev'],
    proxy: { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true } },
  },
});
