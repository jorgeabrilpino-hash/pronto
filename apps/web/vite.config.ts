import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    // The wallet kit pulls in CommonJS wallet packages that Node cannot import by name.
    server: { deps: { inline: [/@creit\.tech/, /@lobstrco/] } },
    env: { VITE_API_URL: 'http://api.test', VITE_USE_MOCKS: 'false' },
  },
});
