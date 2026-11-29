import { defineConfig } from 'vite';

const proxy = { '/api': process.env.CLUBHOUSE_API_URL ?? 'http://localhost:5080' };

export default defineConfig({
  server: { proxy },
  preview: { proxy },
});
