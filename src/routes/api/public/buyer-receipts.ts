import { createFileRoute } from '@tanstack/react-router';
import { supabase } from '@/lib/supabase';
import {
  SlidingWindowLimiter,
  getClientIp,
  validateBuyerReceiptLookupInput,
} from '@/lib/buyerReceipts';

const lookupLimiter = new SlidingWindowLimiter(15, 60_000);

export const Route = createFileRoute('/api/public/buyer-receipts')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          const parsed = validateBuyerReceiptLookupInput({
            code: body?.['code'],
            phone: body?.['phone'],
            orderCode: body?.['orderCode'],
          });

          if (!parsed.ok) {
            return Response.json(
              { ok: false, error: parsed.error },
              { status: 400, headers: { 'Cache-Control': 'no-store' } },
            );
          }

          const ip = getClientIp(request);
          if (!lookupLimiter.allow(`${ip}:${parsed.code}`)) {
            return Response.json(
              { ok: false, error: 'Too many attempts. Please wait a minute and try again.' },
              { status: 429, headers: { 'Cache-Control': 'no-store' } },
            );
          }

          const { data, error } = await supabase.rpc('get_buyer_order_receipts' as any, {
            _order_link_code: parsed.code,
            _phone: parsed.phone,
            _tracking_code: parsed.orderCode,
          });

          if (error || !data || typeof data !== 'object') {
            console.error('[buyer-receipts] RPC error:', error);
            return Response.json(
              {
                ok: false,
                error: error?.message || 'Could not verify your order right now. Please try again.',
              },
              { status: 500, headers: { 'Cache-Control': 'no-store' } },
            );
          }

          const payload = data as { ok?: boolean; error?: string; orders?: unknown[] };
          if (!payload.ok) {
            return Response.json(
              {
                ok: false,
                error: payload.error || 'No matching order found for that phone number and order code.',
              },
              { status: 404, headers: { 'Cache-Control': 'no-store' } },
            );
          }

          return Response.json(
            { ok: true, orders: payload.orders ?? [] },
            { headers: { 'Cache-Control': 'no-store' } },
          );
        } catch (err) {
          console.error('[buyer-receipts] Unhandled error:', err);
          return Response.json(
            { ok: false, error: 'Could not verify your order right now. Please try again.' },
            { status: 500, headers: { 'Cache-Control': 'no-store' } },
          );
        }
      },
    },
  },
});
