import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { sellerAccountAction } from '@/lib/sellerActivation';

export const manageSellerActivation = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ sellerId: z.string().uuid(), activate: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    // Verify the caller through their protected role row before loading privileged auth.
    const { data: admin, error: roleError } = await context.supabase.rpc('has_role', {
      _user_id: context.userId, _role: 'pap_admin',
    });
    if (roleError || admin !== true) throw new Error('Only admins can activate seller accounts.');
    const { data: profile, error: profileError } = await context.supabase.from('profiles')
      .select('id').eq('id', data.sellerId).maybeSingle();
    // Staff roles are protected; profiles.role is not an authorization source.
    // Admins cannot read other role rows via RLS, so use scoped has_role checks.
    const checks = await Promise.all(['pap_admin', 'pap_staff', 'assistant_staff'].map((role) =>
      context.supabase.rpc('has_role', { _user_id: data.sellerId, _role: role as 'pap_admin' | 'pap_staff' | 'assistant_staff' })));
    if (profileError || !profile || checks.some((check) => check.error || check.data === true)) {
      throw new Error('This action is only available for seller accounts.');
    }
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    return sellerAccountAction({
      isAdmin: async () => true,
      isSeller: async () => true,
      getStatus: async (id) => {
        const { data: account, error } = await supabaseAdmin.auth.admin.getUserById(id);
        if (error || !account.user) throw new Error('Could not load this seller account.');
        const bannedUntil = account.user.banned_until;
        const blocked = Boolean(bannedUntil && Date.parse(bannedUntil) > Date.now());
        return { email: account.user.email || '', active: Boolean(account.user.email_confirmed_at) && !blocked, blocked };
      },
      confirmEmail: async (id) => {
        const { error } = await supabaseAdmin.auth.admin.updateUserById(id, { email_confirm: true });
        if (error) throw new Error('Could not activate this seller. Please try again.');
      },
    }, data.sellerId, data.activate);
  });