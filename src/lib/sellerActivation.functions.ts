import { supabase } from '@/lib/supabase';
import { sellerAccountAction, type SellerAccountStatus } from '@/lib/sellerActivation';

interface ActivateRpcResponse {
  success?: boolean;
  email?: string;
  message?: string;
  error?: string;
}

/**
 * Queries or confirms a seller's email status through admin-checked Postgres
 * SECURITY DEFINER RPCs so hosted builds work with the browser Supabase client
 * configured in vite.config.ts without server-side SUPABASE_* env vars.
 */
export async function manageSellerActivation(
  sellerId: string,
  activate: boolean,
): Promise<SellerAccountStatus> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    throw new Error('Only admins can activate seller accounts.');
  }

  let activatedEmail: string | null = null;

  return sellerAccountAction(
    {
      isAdmin: async () => {
        const { data, error } = await supabase.rpc('has_role', {
          _user_id: authData.user.id,
          _role: 'pap_admin',
        });
        return !error && data === true;
      },
      isSeller: async (id) => {
        const checks = await Promise.all(
          (['pap_admin', 'pap_staff', 'assistant_staff'] as const).map((role) =>
            supabase.rpc('has_role', { _user_id: id, _role: role }),
          ),
        );
        return !checks.some((check) => check.error || check.data === true);
      },
      getStatus: async (id) => {
        const { data, error } = await supabase.rpc('admin_get_sellers_auth_status', {});
        if (error) {
          throw new Error(error.message || 'Could not load this seller account.');
        }
        const match = (data || []).find((row) => row.id === id);
        if (!match) {
          if (activatedEmail) {
            return { email: activatedEmail, active: true, blocked: false };
          }
          throw new Error('Could not load this seller account.');
        }
        return {
          email: match.email || '',
          active: Boolean(match.email_confirmed),
          blocked: false,
        };
      },
      confirmEmail: async (id) => {
        const { data, error } = await supabase.rpc('admin_activate_seller', {
          _seller_id: id,
        });
        if (error) {
          throw new Error(error.message || 'Could not activate this seller. Please try again.');
        }
        const result = (data ?? {}) as ActivateRpcResponse;
        if (!result.success) {
          throw new Error(result.error || 'Could not activate this seller. Please try again.');
        }
        activatedEmail = result.email ?? null;
      },
    },
    sellerId,
    activate,
  );
}
