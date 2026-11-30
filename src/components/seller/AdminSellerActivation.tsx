import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { manageSellerActivation } from '@/lib/sellerActivation.functions';
import type { SellerAccountStatus } from '@/lib/sellerActivation';

export function AdminSellerActivation({ sellerId }: { sellerId: string }) {
  const manage = useServerFn(manageSellerActivation);
  const [status, setStatus] = useState<SellerAccountStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    manage({ data: { sellerId, activate: false } }).then((result) => {
      if (current) setStatus(result);
    }).catch((err: unknown) => {
      if (current) setError(err instanceof Error ? err.message : 'Unable to load account status.');
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [sellerId, manage, retry]);

  const activate = async () => {
    setSaving(true);
    setError('');
    try {
      const updated = await manage({ data: { sellerId, activate: true } });
      setStatus(updated);
      setConfirming(false);
      toast.success('Seller account activated. They can now sign in with their email and password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to activate this account.');
    } finally { setSaving(false); }
  };

  return <section className="space-y-3 border-y border-border py-4" aria-label="Seller account activation">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-foreground">Account Access</h3>
      {loading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : status && <span className={status.active ? 'flex items-center gap-1 text-sm font-semibold text-primary' : 'text-sm font-semibold text-destructive'}>
        {status.active && <CheckCircle2 className="h-4 w-4" />}{status.active ? 'Active' : status.blocked ? 'Blocked' : 'Awaiting email confirmation'}
      </span>}
    </div>
    {status?.email && <p className="break-all text-sm text-muted-foreground">{status.email}</p>}
    {!loading && status && !status.active && !status.blocked && (!confirming ? <Button className="h-11 gap-2" onClick={() => setConfirming(true)}><ShieldCheck className="h-4 w-4" /> Activate</Button> : <div className="space-y-3">
      <p className="text-sm text-foreground">Activate this account without email confirmation? Confirm the seller’s identity before proceeding.</p>
      <div className="flex flex-wrap gap-2"><Button className="h-11 gap-2" disabled={saving} onClick={activate}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} {saving ? 'Activating…' : 'Confirm Activation'}</Button><Button variant="outline" className="h-11" disabled={saving} onClick={() => setConfirming(false)}>Cancel</Button></div>
    </div>)}
    {error && <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{error}</p>{!status && <Button variant="outline" className="h-11" onClick={() => setRetry((value) => value + 1)}>Try again</Button>}</div>}
  </section>;
}