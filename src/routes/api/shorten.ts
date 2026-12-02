import { createFileRoute } from '@tanstack/react-router';

const MAX_URLS = 100;
const CONCURRENCY = 5;
const TIMEOUT_MS = 5000;

function isAllowedReceiptSignedUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === 'https:' &&
      parsed.pathname.includes('/storage/v1/object/sign/receipts/')
    );
  } catch {
    return false;
  }
}

async function fetchShortUrl(endpoint: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(endpoint, { signal: controller.signal });
    if (!res.ok) return null;
    const text = (await res.text()).trim();
    if (text.startsWith('https://') || text.startsWith('http://')) {
      return text;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function shortenSingleUrl(longUrl: string): Promise<string> {
  if (!longUrl || longUrl.length < 50 || !isAllowedReceiptSignedUrl(longUrl)) {
    return longUrl;
  }

  const encoded = encodeURIComponent(longUrl);
  const providers = [
    `https://is.gd/create.php?format=simple&url=${encoded}`,
    `https://tinyurl.com/api-create.php?url=${encoded}`,
    `https://v.gd/create.php?format=simple&url=${encoded}`,
  ];

  for (const endpoint of providers) {
    const short = await fetchShortUrl(endpoint);
    if (short) return short;
  }

  return longUrl;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function run() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx]!);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => run()),
  );
  return results;
}

export const Route = createFileRoute('/api/shorten')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = (await request.json().catch(() => null)) as {
            urls?: unknown;
          } | null;

          if (!body || !Array.isArray(body.urls)) {
            return Response.json({ error: 'urls array is required' }, { status: 400 });
          }

          const inputUrls = body.urls
            .slice(0, MAX_URLS)
            .filter((u): u is string => typeof u === 'string');

          const shortened = await mapWithConcurrency(
            inputUrls,
            CONCURRENCY,
            shortenSingleUrl,
          );

          return Response.json(
            { urls: shortened },
            { headers: { 'Cache-Control': 'no-store' } },
          );
        } catch {
          return Response.json({ error: 'Failed to shorten URLs' }, { status: 500 });
        }
      },
    },
  },
});
