import { defineMiddleware } from 'astro:middleware';

const CANONICAL_HOST = 'omumofu.com';

export const onRequest = defineMiddleware((context, next) => {
  const url = new URL(context.request.url);
  const hostname = url.hostname.toLowerCase();

  // 1. www.omumofu.com → https://omumofu.com への301恒久リダイレクト
  const isWwwCanonical = hostname === `www.${CANONICAL_HOST}`;

  // 2. 末尾スラッシュ正規化（ルート "/" および静的アセット・APIパスを除く）
  const hasTrailingSlash =
    url.pathname.length > 1 &&
    url.pathname.endsWith('/') &&
    !url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/_astro/');

  if (isWwwCanonical || (hostname === CANONICAL_HOST && hasTrailingSlash)) {
    const targetUrl = new URL(url.toString());
    targetUrl.protocol = 'https:';
    targetUrl.hostname = CANONICAL_HOST;
    targetUrl.port = '';
    if (hasTrailingSlash) {
      targetUrl.pathname = targetUrl.pathname.replace(/\/+$/, '') || '/';
    }

    return new Response(null, {
      status: 301,
      headers: {
        Location: targetUrl.toString(),
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }

  return next();
});
