import { createFileRoute } from '@tanstack/react-router';
import { isOrderLinkCode, orderAvatarPath } from '@/lib/orderAvatar';

export const Route = createFileRoute('/api/public/order-avatar/$code')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
        if (!isOrderLinkCode(params.code)) return missing();

        // The private seller link authorizes only its linked profile picture.
        // No profile IDs or arbitrary file paths can be supplied by the caller.
        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const { data: seller, error } = await supabaseAdmin
          .from('profiles')
          .select('profile_picture_url')
          .eq('order_link_code', params.code)
          .maybeSingle();
        if (error || !seller) return missing();
        const path = orderAvatarPath(seller.profile_picture_url);
        if (!path) return missing();

        const { data: photo, error: photoError } = await supabaseAdmin.storage.from('receipts').download(path);
        if (photoError || !photo || !/^image\/(jpeg|png|webp|gif|avif|heic|heif)$/.test(photo.type)) return missing();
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