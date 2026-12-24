import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://omumofu.com',
  output: 'server',
  adapter: cloudflare(),
  integrations: [react()],

  vite: {
    // ビルド時の依存関係の最適化で、起動中の開発サーバーの React を上書きしない。
    cacheDir: process.env.NODE_ENV === 'production' ? 'node_modules/.vite-build' : 'node_modules/.vite',
    plugins: [tailwindcss()],
    resolve: {
      alias: process.env.NODE_ENV === 'production' ? {
        'react-dom/server': 'react-dom/server.edge',
      } : undefined
    }
  }
});
