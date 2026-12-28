// Internal pick-up = dispatches created by Pata Parcel staff and collected at the hub.
export const STAFF_SENDING_FEE = 50;
export const INTERNAL_PICKUP_LATE_FEE = 100;
export const INTERNAL_PICKUP_GRACE_DAYS = 4;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export function isInternalPickup(parcel: { order_source?: string | null }): boolean {
  return parcel.order_source === 'staff' || parcel.order_source === 'pap_staff';
}

/** Amount owed at collection: KES 50 up to 4 days of stay, KES 100 after that. */
export function internalPickupTotalDue(createdAt: string, now: Date = new Date()): number {
  const stayMs = now.getTime() - new Date(createdAt).getTime();
  return stayMs > INTERNAL_PICKUP_GRACE_DAYS * DAY_MS ? INTERNAL_PICKUP_LATE_FEE : STAFF_SENDING_FEE;
}

/** How long the dispatch has stayed, in hours under a day and in days after. */
export function formatStay(createdAt: string, now: Date = new Date()): string {
  const stayMs = Math.max(0, now.getTime() - new Date(createdAt).getTime());
  if (stayMs < HOUR_MS) return 'Under 1 hr';
  if (stayMs < DAY_MS) {
    const hrs = Math.floor(stayMs / HOUR_MS);
    return `${hrs} hr${hrs === 1 ? '' : 's'}`;
  }
  const days = Math.floor(stayMs / DAY_MS);
  const hrs = Math.floor((stayMs % DAY_MS) / HOUR_MS);
  return `${days} day${days === 1 ? '' : 's'}${hrs ? ` ${hrs} hr${hrs === 1 ? '' : 's'}` : ''}`;
}

export const CUSTOM_SELLER_NOTE_PREFIX =
  'Dispatch created directly by PAP staff for custom seller:';

/** Extracts the full custom seller name from a staff parcel tracking note, if present. */
export function extractCustomSellerFromNote(notes?: string | null): string | null {
  if (!notes) return null;
  const trimmed = notes.trim();
  if (!trimmed.toLowerCase().startsWith(CUSTOM_SELLER_NOTE_PREFIX.toLowerCase())) {
    return null;
  }
  const name = trimmed.slice(CUSTOM_SELLER_NOTE_PREFIX.length).trim();
  return name || null;
}

export function extractRefSellerName(referenceNumber?: string | null, fallback?: string | null): string {
  const trimmed = referenceNumber?.trim();
  if (trimmed) {
    const firstPart = trimmed.split('-')[0]?.trim();
    if (firstPart) return firstPart;
  }
  return fallback?.trim() || 'your seller';
}

/** Display the Business Name prefix without changing the stored tracking code. */
export function internalPickupReference(
  referenceNumber?: string | null,
  businessName?: string | null,
  customSellerName?: string | null,
): string {
  const reference = referenceNumber?.trim();
  if (customSellerName?.trim()) return reference || 'PAP-PENDING';
  const business = businessName?.trim();
  if (!business) return reference || 'PAP-PENDING';
  const suffix = reference?.match(/-([0-9]+)$/)?.[1];
  return suffix ? `${business}-${suffix}` : business;
}

export function buildInternalPickupWhatsAppMessage(
  referenceNumber?: string | null,
  sellerName?: string | null,
  customSellerName?: string | null,
): string {
  // Prefer custom seller name (for unregistered sellers), then the seller's
  // Business Name (with Owner as the caller's fallback), over the tracking-code prefix.
  const name =
    customSellerName?.trim() ||
    sellerName?.trim() ||
    extractRefSellerName(referenceNumber);
  return [
    'Hi,',
    `Your parcel from ${name} is ready for pickup!`,
    '💰 Collection Fee: KSh 50 (within 4 days)',
    '🔴 Late collection attract extra storage charges of KSh 100 AND ABOVE.',
    '📍 Location: Odeon, Anna’s Arcade, 1st Floor, Room 25C => Opposite Shell Petrol station( Latema & Taveta Road junction)',
    '🕒 Hours: Mon–Sat, 8:00 AM – 7:00 PM.',
  ].join('\n');
}
