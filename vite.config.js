import { defineConfig } from 'vite';

export default defineConfig({
  build: { target: 'es2020' },
  preview: { port: 3000, strictPort: true, allowedHosts: ['.preview.chatgpt.site'] },
});
