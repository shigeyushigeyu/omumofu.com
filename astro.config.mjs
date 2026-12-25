import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

const isProdBuild =
  process.env.NODE_ENV === 'production' || process.argv.includes('build');

export default defineConfig({
  site: 'https://omumofu.com',
  output: 'server',
  adapter: cloudflare(),
  integrations: [react()],

  vite: {
    // ビルド時の依存関係の最適化で、起動中の開発サーバーの React を上書きしない。
    cacheDir: isProdBuild ? 'node_modules/.vite-build' : 'node_modules/.vite-dev',
    plugins: [tailwindcss()],
    resolve: {
      alias: isProdBuild ? {
        'react-dom/server': 'react-dom/server.edge',
      } : undefined
    }
  }
});
