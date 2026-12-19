import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cspMetaTag } from './src/shared/csp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** CSP для собранного приложения: в dev-режиме не применяется (Vite ломается), только apply:'build'. */
function cspMetaPlugin(): Plugin {
  return {
    name: 'driftune-csp-meta',
    apply: 'build',
    transformIndexHtml(html) {
      if (html.includes('Content-Security-Policy')) return html;
      return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    ${cspMetaTag()}`);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), cspMetaPlugin()],
  base: './',
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@renderer': path.resolve(__dirname, 'src/renderer'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
