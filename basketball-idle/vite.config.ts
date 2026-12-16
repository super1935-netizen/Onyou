import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // Capacitor WebView loads files relatively
  build: { outDir: 'dist' },
});
