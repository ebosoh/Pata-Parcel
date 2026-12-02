import { isOrderLinkCode } from './orderAvatar.ts';

export interface BuyerReceiptSummary {
  id: string;
  created_at: string;
}

export interface BuyerOrderWithReceipts {
  parcel_id: string;
  reference_number: string;
  tracking_status: string;
  sending_method: string;
  destination: string;
  psv_sacco: string | null;
  created_at: string;
  receipts: BuyerReceiptSummary[];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidReceiptId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

/** Normalizes any Kenyan phone number to its last 9 digits, or null if invalid. */
export function normalizeKePhoneLast9(phone: unknown): string | null {
  if (typeof phone !== 'string') return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 9) return null;
  const last9 = digits.slice(-9);
  return /^(1|7)\d{8}$/.test(last9) ? last9 : null;
}

export function validateBuyerReceiptLookupInput(input: {
  code?: unknown;
  phone?: unknown;
  orderCode?: unknown;
}):
  | { ok: true; code: string; phone: string; orderCode: string }
  | { ok: false; error: string } {
  if (typeof input.code !== 'string' || !isOrderLinkCode(input.code)) {
    return { ok: false, error: 'Invalid seller link.' };
  }
  const phone9 = normalizeKePhoneLast9(input.phone);
  if (!phone9) {
    return { ok: false, error: 'Enter a valid Kenyan phone number (e.g. 0712345678).' };
  }
  const orderCode = typeof input.orderCode === 'string' ? input.orderCode.trim() : '';
  if (!orderCode || orderCode.length < 4 || orderCode.length > 64) {
    return { ok: false, error: 'Enter the order code from your order confirmation.' };
  }
  return {
    ok: true,
    code: input.code,
    phone: phone9,
    orderCode,
  };
}

/** Simple sliding-window rate limiter for public lookup endpoints. */
export class SlidingWindowLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxHits: number;
  private readonly windowMs: number;

  constructor(maxHits = 15, windowMs = 60_000) {
    this.maxHits = maxHits;
    this.windowMs = windowMs;
  }

  allow(key: string, now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const hits = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (hits.length >= this.maxHits) {
      this.buckets.set(key, hits);
      return false;
    }
    hits.push(now);
    this.buckets.set(key, hits);
    return true;
  }
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  const fwd = request.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]?.trim() || 'unknown';
  return 'unknown';
}
