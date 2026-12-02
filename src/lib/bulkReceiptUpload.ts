import { supabase } from '@/lib/supabase';
import { shortenReceiptUrl, waRecipientFor, waShareUrl } from '@/lib/receiptSharing';
import { isDesktopDevice, triggerWhatsAppUrl } from '@/lib/whatsapp';
import {
  MAX_BULK_RECEIPTS,
  buildBulkSellerWhatsAppMessage,
  getBulkSellerDisplayName,
  isStaffAccount,
  type BulkSellerOption,
} from '@/lib/bulkReceiptSharing';
import type { UserRole } from '@/types/database';

const BUCKET = 'receipts';
const LINK_VALID_SECONDS = 60 * 60 * 24 * 7;
const UPLOAD_CONCURRENCY = 4;
const SHORTEN_CONCURRENCY = 5;

export interface BulkUploadProgress {
  stage: 'uploading' | 'preparing';
  completed: number;
  total: number;
}

export type BulkSendResult =
  | {
      ok: true;
      whatsappUrl: string;
      message: string;
      linkCount: number;
    }
  | {
      ok: false;
      message: string;
    };

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runNext() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx]!, idx);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runNext());
  await Promise.all(workers);
  return results;
}

/**
 * Uploads up to 100 scanned receipt images to private Storage, generates 7-day
 * signed links, and opens WhatsApp on the selected seller's number with all
 * receipt links in a single message.
 */
export async function uploadAndSendBulkReceiptsToSeller(params: {
  staffUserId: string;
  role?: UserRole | string | null | undefined;
  seller: BulkSellerOption;
  files: File[];
  note?: string | undefined;
  onProgress?: ((progress: BulkUploadProgress) => void) | undefined;
}): Promise<BulkSendResult> {
  const { staffUserId, role, seller, files, note, onProgress } = params;

  if (!isStaffAccount(role)) {
    return { ok: false, message: 'Only PAP staff accounts can send bulk receipts.' };
  }

  if (files.length === 0) {
    return { ok: false, message: 'Scan at least one receipt before sending.' };
  }

  if (files.length > MAX_BULK_RECEIPTS) {
    return { ok: false, message: `You can send at most ${MAX_BULK_RECEIPTS} receipts in one batch.` };
  }

  const recipient = waRecipientFor(seller.phone);
  if (!recipient) {
    return {
      ok: false,
      message: `${getBulkSellerDisplayName(seller)} does not have a valid Kenyan WhatsApp number.`,
    };
  }

  const desktop = isDesktopDevice();
  // On mobile, open the tab synchronously before awaiting so popup blockers don't block it.
  const tab = desktop ? null : window.open('', '_blank');

  const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let uploadedCount = 0;

  try {
    const signedUrls = await runWithConcurrency(files, UPLOAD_CONCURRENCY, async (file, index) => {
      const ext = file.name.split('.').pop() || 'jpg';
      const path = `receipts/bulk-${staffUserId}-${batchId}-${String(index + 1).padStart(3, '0')}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, {
          contentType: file.type || 'image/jpeg',
          upsert: false,
        });

      if (uploadErr) {
        throw new Error(uploadErr.message || `Failed to upload receipt #${index + 1}`);
      }

      const { data: signed, error: signErr } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(path, LINK_VALID_SECONDS);

      if (signErr || !signed?.signedUrl) {
        throw new Error(`Failed to generate link for receipt #${index + 1}`);
      }

      uploadedCount += 1;
      onProgress?.({ stage: 'uploading', completed: uploadedCount, total: files.length });
      return signed.signedUrl;
    });

    let shortenedCount = 0;
    const shortLinks = await runWithConcurrency(signedUrls, SHORTEN_CONCURRENCY, async (url) => {
      const short = await shortenReceiptUrl(url);
      shortenedCount += 1;
      onProgress?.({ stage: 'preparing', completed: shortenedCount, total: files.length });
      return short;
    });

    const message = buildBulkSellerWhatsAppMessage({
      sellerName: getBulkSellerDisplayName(seller),
      receiptLinks: shortLinks,
      note,
    });

    const whatsappUrl = waShareUrl(recipient, message, { desktop });

    if (desktop) {
      triggerWhatsAppUrl(whatsappUrl);
    } else if (tab && !tab.closed) {
      tab.location.href = whatsappUrl;
    } else {
      window.location.href = whatsappUrl;
    }

    return {
      ok: true,
      whatsappUrl,
      message,
      linkCount: shortLinks.length,
    };
  } catch (err: any) {
    tab?.close();
    return {
      ok: false,
      message: err?.message || 'Could not upload and send the receipts. Please try again.',
    };
  }
}
