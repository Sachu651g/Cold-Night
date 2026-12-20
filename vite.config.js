import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    proxy: {
      '/local-api': {
        target: 'http://127.0.0.1:8080',
        rewrite: (path) => path.replace(/^\/local-api/, ''),
      },
    },
  },
});
