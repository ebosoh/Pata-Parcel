import { createFileRoute } from '@tanstack/react-router';
import { supabase } from '@/lib/supabase';
import { isOrderLinkCode, orderAvatarPath } from '@/lib/orderAvatar';

export const Route = createFileRoute('/api/public/order-avatar/$code')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
        if (!isOrderLinkCode(params.code)) return missing();

        // The private seller link authorizes only its linked profile picture via scoped RPC + Storage RLS.
        // No profile IDs, service-role env vars, or arbitrary file paths are required.
        const { data: rawAvatarPath, error } = await supabase.rpc('get_order_seller_avatar', {
          _code: params.code,
        });
        if (error || !rawAvatarPath) return missing();
        const path = orderAvatarPath(rawAvatarPath);
        if (!path) return missing();

        const { data: photo, error: photoError } = await supabase.storage.from('receipts').download(path);
        if (photoError || !photo || !/^image\/(jpeg|png|webp|gif|avif|heic|heif)$/i.test(photo.type)) return missing();
        return new Response(photo, {
          headers: {
            'Content-Type': photo.type,
            'Cache-Control': 'private, max-age=60',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      },
    },
  },
});
