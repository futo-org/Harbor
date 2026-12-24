import { basename } from 'node:path/posix';
import { loadBuffer } from 'cheerio';
import getHTML from 'html-get';
import { Agent, fetch, type Response } from 'undici';
import { extractMetadata } from './extractMetadata.js';
import type { PageFetcher } from './scrape.js';

// Some sites serve Open Graph tags to link-preview crawlers but show regular
// browsers a consent or unsupported-browser page.
export const CRAWLER_USER_AGENT =
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

const MAX_REDIRECTS = 10;
const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

// YouTube sends ~18 KiB of headers, above Node's 16 KiB default.
const dispatcher = new Agent({ maxHeaderSize: 64 * 1024 });

export const fetchHttp: PageFetcher = async (targetUrl, signal) => {
  const { url, response } = await fetchWithRedirects(targetUrl, signal);
  const statusCode = response.status;
  const challenge = response.headers.get('cf-mitigated') === 'challenge';

  if (!response.ok || challenge) {
    await response.body?.cancel();
    return { statusCode, challenge };
  }

  const contentType = response.headers.get('content-type') ?? '';
  const mime = contentType.split(';')[0].trim().toLowerCase();
  const filename = basename(url.pathname) || url.hostname;

  if (
    mime &&
    mime !== 'text/html' &&
    mime !== 'application/xhtml+xml' &&
    mime !== 'application/pdf'
  ) {
    await response.body?.cancel();
    return {
      statusCode,
      metadata: {
        title: filename,
        url: url.href,
        image: mime.startsWith('image/') ? url.href : undefined,
      },
    };
  }

  const body = await readDocument(response);

  signal.throwIfAborted();

  if (mime === 'application/pdf' || (!mime && getHTML.isPdf(body))) {
    const pdf = await getHTML.extractPdfSafe(body, url.href);
    return {
      statusCode,
      metadata: {
        title: pdf?.title || filename,
        description: pdf?.description ?? undefined,
        image: pdf?.image ?? undefined,
        url: url.href,
      },
    };
  }

  const charset = /;\s*charset\s*=\s*["']?([^\s;"']+)/i.exec(contentType)?.[1];
  const htmlDom = loadBuffer(body, {
    baseURI: url.href,
    encoding: {
      defaultEncoding: 'utf-8',
      transportLayerEncodingLabel: charset,
    },
  });
  const metadata = await extractMetadata({ url: url.href, htmlDom });

  return { statusCode, metadata, bytes: body.length };
};

const fetchWithRedirects = async (targetUrl: string, signal: AbortSignal) => {
  let url = new URL(targetUrl);

  for (let redirects = 0; ; redirects++) {
    const response = await fetch(url, {
      dispatcher,
      signal,
      redirect: 'manual',
      headers: { 'user-agent': CRAWLER_USER_AGENT },
    });
    const location = response.headers.get('location');
    if (!location || !REDIRECT_STATUSES.has(response.status))
      return { url, response };

    await response.body?.cancel();

    if (redirects >= MAX_REDIRECTS) throw new Error('too many redirects');

    const next = new URL(location, url);

    if (next.protocol !== 'http:' && next.protocol !== 'https:') {
      throw new Error('redirect must be http or https');
    }

    if (!next.href.includes('#')) next.hash = url.hash;

    url = next;
  }
};

const readDocument = async (response: Response): Promise<Buffer> => {
  if (!response.body) return Buffer.alloc(0);

  const chunks: Uint8Array[] = [];
  let bytes = 0;

  // Content-Length can describe compressed bytes. Undici yields decompressed chunks.
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > MAX_DOCUMENT_BYTES) throw new Error('document too large');
    chunks.push(chunk);
  }

  return Buffer.concat(chunks, bytes);
};
