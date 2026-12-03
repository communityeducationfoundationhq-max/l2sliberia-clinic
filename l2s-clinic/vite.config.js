import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import netlify from '@netlify/vite-plugin';

// The Netlify plugin runs the API function and a local Netlify Database
// inside `npm run dev`, so the whole clinic works on your computer.
export default defineConfig({
  plugins: [react(), netlify()],
  build: {
    outDir: 'dist',
    target: 'es2019',
    sourcemap: false,
  },
});
