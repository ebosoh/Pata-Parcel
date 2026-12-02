import { normalizeBuyerPhone } from '@/lib/complaints';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

/**
 * The buyer's number in the form WhatsApp links need (254XXXXXXXXX), or null
 * when the stored number cannot be reached on WhatsApp.
 */
export function waRecipientFor(phone: string): string | null {
  const local = normalizeBuyerPhone(phone);
  const digits = local ? `254${local}` : '';
  return /^254(1|7)\d{8}$/.test(digits) ? digits : null;
}

export interface ReceiptShareDetails {
  referenceNumber: string;
  buyerName: string;
  destination: string;
  saco?: string | null | undefined;
  receiptLink: string;
}

/**
 * Shortens one or more long receipt signed URLs via our server `/api/shorten`
 * endpoint (avoiding browser CORS blocks on URL shorteners).
 * Falls back to the original links if the shortener is unavailable.
 */
export async function shortenReceiptUrls(longUrls: string[]): Promise<string[]> {
  if (longUrls.length === 0) return [];
  if (typeof fetch !== 'function' || typeof window === 'undefined') {
    return longUrls;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(25000, 4000 + longUrls.length * 250));

    const res = await fetch('/api/shorten', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urls: longUrls }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as { urls?: unknown };
      if (Array.isArray(data.urls) && data.urls.length === longUrls.length) {
        return data.urls.map((u, idx) =>
          typeof u === 'string' && (u.startsWith('http://') || u.startsWith('https://'))
            ? u
            : longUrls[idx]!,
        );
      }
    }
  } catch {
    // Fall back to original URLs if /api/shorten is unavailable
  }

  return longUrls;
}

/**
 * Shortens a long receipt link so it remains neat and legible in WhatsApp.
 * Falls back to the original link if shortener is unavailable.
 */
export async function shortenReceiptUrl(longUrl: string): Promise<string> {
  if (!longUrl || longUrl.length < 50) return longUrl;
  const [short] = await shortenReceiptUrls([longUrl]);
  return short ?? longUrl;
}

/** The message body that goes to the buyer together with the receipt copy. */
export function buildReceiptShareMessage({
  referenceNumber,
  buyerName,
  destination,
  saco,
  receiptLink,
}: ReceiptShareDetails): string {
  const lines = [
    `Hello ${buyerName || 'Customer'}, here is your Pata Parcel dispatch receipt!`,
    `Tracking Code: ${referenceNumber}`,
    `Buyer: ${buyerName}`,
    `To: ${destination}`,
  ];
  if (saco && saco.trim()) lines.push(`SACCO: ${saco.trim()}`);
  lines.push(`Receipt: ${receiptLink}`);
  lines.push(`Thank you for using Pata Parcel!`);
  return lines.join('\n');
}

/**
 * Link that opens a chat with the buyer and the receipt message typed in.
 * Uses `whatsapp://send` on desktop (installed app) and `https://wa.me` on mobile.
 */
export function waShareUrl(
  recipientDigits: string,
  message: string,
  options?: { desktop?: boolean },
): string {
  return buildWhatsAppUrl({
    phone: recipientDigits,
    text: message,
    desktop: options?.desktop ?? false,
  });
}
