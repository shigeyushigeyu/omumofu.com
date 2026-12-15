// src/pages/sitemap.xml.ts
export const prerender = false;

import type { APIRoute } from 'astro';
import { GALLERY_THEMES } from '../data/galleryThemes';
import { fetchRecentThreadsSSR, fetchRecentEventsSSR } from '../lib/firestoreRest';

const SITE_URL = 'https://omumofu.com';

interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority?: string;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toValidIsoDate(dateStr?: string): string | undefined {
  if (!dateStr) return undefined;
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? undefined : d.toISOString();
}

export const GET: APIRoute = async () => {
  const [threads, events] = await Promise.all([
    fetchRecentThreadsSSR(200),
    fetchRecentEventsSSR(100),
  ]);

  const latestThreadDate = toValidIsoDate(threads[0]?.latestPostAt || threads[0]?.createdAt);
  const latestEventDate = toValidIsoDate(events[0]?.updatedAt || events[0]?.createdAt);

  const entries: SitemapEntry[] = [
    { loc: `${SITE_URL}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${SITE_URL}/messageboard`, lastmod: latestThreadDate, changefreq: 'hourly', priority: '0.9' },
    { loc: `${SITE_URL}/events`, lastmod: latestEventDate, changefreq: 'daily', priority: '0.9' },
    { loc: `${SITE_URL}/timeline`, changefreq: 'hourly', priority: '0.8' },
    { loc: `${SITE_URL}/users`, changefreq: 'daily', priority: '0.8' },
    { loc: `${SITE_URL}/aboutabdl`, changefreq: 'monthly', priority: '0.8' },
    { loc: `${SITE_URL}/aboutlittle`, changefreq: 'monthly', priority: '0.8' },
    { loc: `${SITE_URL}/gallery`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${SITE_URL}/literature`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${SITE_URL}/literature/businesswoman`, changefreq: 'monthly', priority: '0.7' },
    { loc: `${SITE_URL}/cinema`, changefreq: 'weekly', priority: '0.7' },
    { loc: `${SITE_URL}/sitemap`, changefreq: 'monthly', priority: '0.4' },
  ];

  for (const theme of GALLERY_THEMES) {
    if (theme.id) {
      entries.push({
        loc: `${SITE_URL}/gallery/${encodeURIComponent(theme.id)}`,
        changefreq: 'weekly',
        priority: '0.7',
      });
    }
  }

  for (const t of threads) {
    entries.push({
      loc: `${SITE_URL}/thread/${encodeURIComponent(t.id)}`,
      lastmod: toValidIsoDate(t.latestPostAt || t.createdAt),
      changefreq: 'daily',
      priority: '0.7',
    });
  }

  for (const ev of events) {
    entries.push({
      loc: `${SITE_URL}/events/${encodeURIComponent(ev.id)}`,
      lastmod: toValidIsoDate(ev.updatedAt || ev.createdAt),
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  const urlXml = entries
    .map((entry) => {
      const parts = [
        `    <loc>${escapeXml(entry.loc)}</loc>`,
        entry.lastmod ? `    <lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '',
        entry.changefreq ? `    <changefreq>${entry.changefreq}</changefreq>` : '',
        entry.priority ? `    <priority>${entry.priority}</priority>` : '',
      ].filter(Boolean);
      return `  <url>\n${parts.join('\n')}\n  </url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlXml}\n</urlset>\n`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=600, s-maxage=600',
    },
  });
};
