import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { manageSellerActivation } from '@/lib/sellerActivation.functions';
import { supabase } from '@/lib/supabase';
import type { SellerAccountStatus } from '@/lib/sellerActivation';

interface AdminSellerActivationProps {
  sellerId: string;
  initialEmail?: string | null | undefined;
  initialConfirmed?: boolean | undefined;
  onActivated?: ((status: SellerAccountStatus) => void) | undefined;
}

export function AdminSellerActivation({
  sellerId,
  initialEmail,
  initialConfirmed,
  onActivated,
}: AdminSellerActivationProps) {
  const hasInitialStatus = typeof initialConfirmed === 'boolean';
  const [status, setStatus] = useState<SellerAccountStatus | null>(() =>
    hasInitialStatus
      ? {
          email: initialEmail || '',
          active: initialConfirmed,
          blocked: false,
        }
      : null,
  );
  const [loading, setLoading] = useState(!hasInitialStatus);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [sendingReset, setSendingReset] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (typeof initialConfirmed === 'boolean' && retry === 0) {
      setStatus({
        email: initialEmail || '',
        active: initialConfirmed,
        blocked: false,
      });
      setLoading(false);
      return;
    }

    let current = true;
    setLoading(true);
    setError('');
    manageSellerActivation(sellerId, false)
      .then((result) => {
        if (current) setStatus(result);
      })
      .catch((err: unknown) => {
        if (current) setError(err instanceof Error ? err.message : 'Unable to load account status.');
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [sellerId, initialEmail, initialConfirmed, retry]);

  const activate = async () => {
    setSaving(true);
    setError('');
    try {
      const updated = await manageSellerActivation(sellerId, true);
      setStatus(updated);
      setConfirming(false);
      onActivated?.(updated);
      toast.success('Seller account activated. They can now sign in with their email and password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to activate this account.');
    } finally {
      setSaving(false);
    }
  };

  const sendReset = async () => {
    if (!status?.email) return;
    setSendingReset(true);
    setError('');
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(status.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setSendingReset(false);
    if (resetError) {
      setError(resetError.message || 'Unable to send the password reset email.');
    } else {
      toast.success(`Password reset email sent to ${status.email}. Ask the seller to open the newest email.`);
    }
  };

  return (
    <section className="space-y-3 border-y border-border py-4" aria-label="Seller account activation">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">Account Access</h3>
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : (
          status && (
            <span
              className={
                status.active
                  ? 'flex items-center gap-1 text-sm font-semibold text-emerald-600 dark:text-emerald-400'
                  : 'text-sm font-semibold text-amber-700 dark:text-amber-400'
              }
            >
              {status.active && <CheckCircle2 className="h-4 w-4" />}
              {status.active ? 'Active (Email Verified)' : status.blocked ? 'Blocked' : 'Awaiting email confirmation'}
            </span>
          )
        )}
      </div>
      {status?.email && <p className="break-all text-sm text-muted-foreground">{status.email}</p>}
      {!loading &&
        status &&
        !status.active &&
        !status.blocked &&
        (!confirming ? (
          <Button className="h-11 gap-2 bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => setConfirming(true)}>
            <ShieldCheck className="h-4 w-4" /> Activate Account
          </Button>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-foreground">
              Activate this account without email confirmation? Confirm the seller’s identity before proceeding.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                className="h-11 gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={saving}
                onClick={activate}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}{' '}
                {saving ? 'Activating…' : 'Confirm Activation'}
              </Button>
              <Button variant="outline" className="h-11" disabled={saving} onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ))}
      {!loading && status?.email && !status.blocked && (
        <div className="space-y-1">
          <Button variant="outline" className="h-11 w-full gap-2 sm:w-auto" disabled={sendingReset} onClick={sendReset}>
            {sendingReset ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            {sendingReset ? 'Sending…' : 'Send Password Reset Email'}
          </Button>
          <p className="text-xs text-muted-foreground">
            Use this when the seller cannot sign in. The email lets them choose a new password and also confirms their account.
          </p>
        </div>
      )}
      {error && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
          {!status && (
            <Button variant="outline" className="h-11" onClick={() => setRetry((value) => value + 1)}>
              Try again
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
