import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import * as cheerio from 'cheerio';
import sanitizeHtml from 'sanitize-html';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref']);
const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;

interface ExtractedArticleResponse {
  normalizedUrl: string;
  title: string;
  author: string | null;
  siteName: string | null;
  domain: string;
  excerpt: string | null;
  sanitizedHtml: string;
  wordCount: number;
  readingTimeMinutes: number;
}

function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('URL must be between 1 and 2048 characters');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL must start with http:// or https://');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL must start with http:// or https://');
  }
  parsed.hash = '';
  const keys = Array.from(parsed.searchParams.keys());
  for (const name of keys) {
    if (name.startsWith('utm_') || TRACKING_PARAMS.has(name)) {
      parsed.searchParams.delete(name);
    }
  }
  return parsed.toString();
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  const ipVersion = net.isIP(normalized);
  if (ipVersion === 4) {
    return isPrivateIpv4(normalized);
  }
  if (ipVersion === 6) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // fc00::/7 ULA
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (normalized.startsWith('ff')) return true; // multicast
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice(7);
      if (net.isIP(mapped) === 4) {
        return isPrivateIpv4(mapped);
      }
      return true;
    }
    return false;
  }
  return true;
}

async function assertPublicUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed');
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Private or local network URLs are not allowed');
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Private or loopback IP addresses are not allowed');
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records.length) {
    throw new Error('Could not resolve host');
  }
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('URL resolved to a private or restricted IP address');
    }
  }
  return parsed;
}

async function fetchHtmlSafely(startUrl: string): Promise<{ finalUrl: string; html: string }> {
  let currentUrl = startUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicUrl(currentUrl);
    const response = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; LocalRead/1.0)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error(`Redirect response (${response.status}) missing Location header`);
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`Server returned HTTP ${response.status}`);
    }

    const contentLength = response.headers.get('content-length');
    if (contentLength && Number(contentLength) > MAX_BODY_BYTES) {
      throw new Error('Remote page exceeds 5 MB limit');
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('Empty response body');
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_BODY_BYTES) {
          await reader.cancel();
          throw new Error('Remote page exceeds 5 MB limit');
        }
        chunks.push(value);
      }
    }

    const decoder = new TextDecoder('utf-8');
    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const html = decoder.decode(combined);
    if (!html.trim()) {
      throw new Error('Empty response body');
    }
    return { finalUrl: currentUrl, html };
  }

  throw new Error('Too many redirects');
}

function extractFromHtml(sourceUrl: string, rawHtml: string): ExtractedArticleResponse {
  const parsedUrl = new URL(sourceUrl);
  const domain = parsedUrl.hostname || 'local';
  const $ = cheerio.load(rawHtml);

  $('script, style, nav, footer, aside, form, noscript, iframe, svg').remove();

  const ogTitle = $('meta[property="og:title"]').attr('content')?.trim();
  const h1Title = $('h1').first().text().trim();
  const docTitle = $('title').first().text().trim();
  const title = ogTitle || h1Title || docTitle || sourceUrl;

  const metaAuthor = $('meta[name="author"]').attr('content')?.trim();
  const relAuthor = $('[rel="author"]').first().text().trim();
  const author = metaAuthor || relAuthor || null;

  const ogSiteName = $('meta[property="og:site_name"]').attr('content')?.trim();
  const siteName = ogSiteName || domain;

  const mainContainer =
    $('article').first().length > 0
      ? $('article').first()
      : $('main').first().length > 0
        ? $('main').first()
        : $('[role="main"]').first().length > 0
          ? $('[role="main"]').first()
          : $('body');

  // Resolve relative links and image sources against sourceUrl before sanitizing
  mainContainer.find('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (href) {
      try {
        $(el).attr('href', new URL(href, sourceUrl).toString());
      } catch {
        $(el).removeAttr('href');
      }
    }
  });

  mainContainer.find('img[src]').each((_, el) => {
    const src = $(el).attr('src');
    if (src) {
      try {
        $(el).attr('src', new URL(src, sourceUrl).toString());
      } catch {
        $(el).removeAttr('src');
      }
    }
  });

  const rawBodyHtml = mainContainer.html() || '';

  const sanitizedHtml = sanitizeHtml(rawBodyHtml, {
    allowedTags: [
      'a', 'b', 'blockquote', 'br', 'caption', 'cite', 'code', 'col', 'colgroup',
      'dd', 'div', 'dl', 'dt', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'i', 'img',
      'li', 'ol', 'p', 'pre', 'q', 'small', 'span', 'strike', 'strong', 'sub', 'sup',
      'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u', 'ul',
      'article', 'section', 'figure', 'figcaption', 'mark', 'hr',
    ],
    allowedAttributes: {
      a: ['href', 'title'],
      img: ['src', 'alt', 'title'],
      span: ['data-formula'],
      blockquote: ['cite'],
      q: ['cite'],
      ol: ['start', 'type'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan'],
    },
    allowedSchemes: ['http', 'https'],
    allowedSchemesByTag: {
      a: ['http', 'https'],
      img: ['http', 'https'],
    },
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...attribs,
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      }),
    },
  }).trim();

  const plainText = cheerio.load(sanitizedHtml).text().replace(/\s+/g, ' ').trim();
  const words = plainText ? plainText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const readingTimeMinutes = Math.max(1, Math.floor((wordCount + 224) / 225));
  const excerpt = plainText ? plainText.slice(0, 240) : null;

  return {
    normalizedUrl: sourceUrl,
    title,
    author,
    siteName,
    domain,
    excerpt,
    sanitizedHtml: sanitizedHtml || '<p>No readable text found.</p>',
    wordCount,
    readingTimeMinutes,
  };
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProduction = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/extract', async (req: Request, res: Response) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
      const cleanUrl = normalizeUrl(rawUrl);
      const { finalUrl, html } = await fetchHtmlSafely(cleanUrl);
      const extracted = extractFromHtml(normalizeUrl(finalUrl), html);
      res.json(extracted);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not fetch page';
      res.status(400).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`LocalRead server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LocalRead server:', err);
  process.exit(1);
});
