import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        trail: resolve(__dirname, 'trail.html'),
        feedback: resolve(__dirname, 'feedback.html'),
      },
    },
  },
});
