import type { UserRole } from '../types/database.ts';

export const MAX_BULK_RECEIPTS = 100;

export interface BulkSellerOption {
  id: string;
  business_name: string | null;
  owner_name: string;
  phone: string;
}

/** Only PAP staff and PAP admin accounts can use bulk receipt scanning & sending. */
export function isStaffAccount(role?: UserRole | string | null): boolean {
  return role === 'pap_staff' || role === 'pap_admin';
}

export function getBulkSellerDisplayName(seller: Pick<BulkSellerOption, 'business_name' | 'owner_name'>): string {
  const biz = seller.business_name?.trim();
  const owner = seller.owner_name?.trim();
  if (biz && owner && biz.toLowerCase() !== owner.toLowerCase()) {
    return `${biz} (${owner})`;
  }
  return biz || owner || 'Seller';
}

export function filterBulkSellers(sellers: BulkSellerOption[], query: string): BulkSellerOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return sellers;
  return sellers.filter((s) => {
    const biz = s.business_name?.toLowerCase() ?? '';
    const owner = s.owner_name?.toLowerCase() ?? '';
    const phone = s.phone?.toLowerCase() ?? '';
    return biz.includes(q) || owner.includes(q) || phone.includes(q);
  });
}

export interface BulkSellerMessageOptions {
  sellerName: string;
  receiptLinks: string[];
  note?: string | undefined;
}

/** Builds a single WhatsApp message containing all scanned receipt links for a seller. */
export function buildBulkSellerWhatsAppMessage({
  sellerName,
  receiptLinks,
  note,
}: BulkSellerMessageOptions): string {
  const count = receiptLinks.length;
  const header = `Hello ${sellerName || 'Seller'}, here ${count === 1 ? 'is your 1 scanned receipt' : `are your ${count} scanned receipts`} from Pata Parcel:`;
  const lines: string[] = [header];

  const trimmedNote = note?.trim();
  if (trimmedNote) {
    lines.push(`Note: ${trimmedNote}`);
  }

  lines.push('');
  receiptLinks.forEach((link, idx) => {
    lines.push(`${idx + 1}. ${link}`);
  });
  lines.push('');
  lines.push('Thank you for using Pata Parcel!');

  return lines.join('\n');
}

/**
 * Computes how many new files can be added to the current bulk queue without
 * exceeding MAX_BULK_RECEIPTS.
 */
export function clampBulkQueueAddition(currentCount: number, incomingCount: number, max = MAX_BULK_RECEIPTS): {
  allowed: number;
  dropped: number;
} {
  const remaining = Math.max(0, max - Math.max(0, currentCount));
  const safeIncoming = Math.max(0, incomingCount);
  const allowed = Math.min(remaining, safeIncoming);
  return {
    allowed,
    dropped: safeIncoming - allowed,
  };
}
