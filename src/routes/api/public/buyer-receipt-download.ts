import { createFileRoute } from '@tanstack/react-router';
import { supabase } from '@/lib/supabase';
import {
  SlidingWindowLimiter,
  getClientIp,
  isValidReceiptId,
  validateBuyerReceiptLookupInput,
} from '@/lib/buyerReceipts';

const downloadLimiter = new SlidingWindowLimiter(30, 60_000);

export const Route = createFileRoute('/api/public/buyer-receipt-download')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const deny = (status = 403, msg = 'Receipt download not authorized.') =>
          Response.json({ error: msg }, { status, headers: { 'Cache-Control': 'no-store' } });

        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        const parsed = validateBuyerReceiptLookupInput({
          code: body?.['code'],
          phone: body?.['phone'],
          orderCode: body?.['orderCode'],
        });

        if (!parsed.ok || !isValidReceiptId(body?.['receiptId'])) {
          return deny(400, 'Invalid receipt download request.');
        }

        const ip = getClientIp(request);
        if (!downloadLimiter.allow(`${ip}:${parsed.code}`)) {
          return deny(429, 'Too many download requests. Please wait a minute.');
        }

        const { data: objectPath, error: grantErr } = await supabase.rpc(
          'grant_buyer_receipt_download' as any,
          {
            _order_link_code: parsed.code,
            _phone: parsed.phone,
            _tracking_code: parsed.orderCode,
            _receipt_id: body['receiptId'],
          },
        );

        if (grantErr || !objectPath || typeof objectPath !== 'string') {
          return deny(404, 'Receipt not found for this phone number and order code.');
        }

        const { data: file, error: dlErr } = await supabase.storage
          .from('receipts')
          .download(objectPath);

        if (dlErr || !file || !/^image\/(jpeg|png|webp|gif|avif|heic|heif)$/i.test(file.type)) {
          return deny(404, 'Receipt file is unavailable.');
        }

        const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
        const safeCode = parsed.orderCode.replace(/[^a-zA-Z0-9_-]/g, '');

        return new Response(file, {
          headers: {
            'Content-Type': file.type,
            'Content-Disposition': `attachment; filename="receipt-${safeCode || 'order'}.${ext}"`,
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      },
    },
  },
});
