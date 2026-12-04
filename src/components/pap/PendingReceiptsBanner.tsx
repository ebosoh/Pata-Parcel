import { useCallback, useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { AlertTriangle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { onReceiptsChanged, watchForStaleReceipts } from '@/lib/receiptEvents';
import { subscribePendingReceiptsChanged } from '@/lib/pendingReceiptsEvents';
import { Button } from '@/components/ui/button';

/** Red banner for staff/admin counting PSV parcels in transit with no shared receipt. */
export function PendingReceiptsBanner() {
  const [count, setCount] = useState(0);

  const load = useCallback(async () => {
    const { data: parcels, error } = await supabase
      .from('parcels')
      .select('id, receipt_not_required, parcel_receipts(id)')
      .in('tracking_status', ['on_transit', 'delivered'])
      .eq('sending_method', 'psv')
      .limit(5000);

    // Keep the last known count if a refresh fails
    if (error) return;

    setCount(
      (parcels || []).filter((p: any) => {
        if (p.receipt_not_required) return false;
        const receipts = Array.isArray(p.parcel_receipts) ? p.parcel_receipts : [];
        return receipts.length === 0;
      }).length,
    );
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), 250);
    };

    void load();
    const ch = supabase
      .channel(`pending_receipts_banner-${Math.random().toString(36).slice(2)}`)
      // Only parcels are published for live updates; every receipt upload also updates its parcel,
      // and subscribing to an unpublished table makes the whole channel fail.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'parcels' }, refresh)
      .subscribe();
    const stopListening = onReceiptsChanged(refresh);
    const stopPendingListening = subscribePendingReceiptsChanged(refresh);
    const stopWatching = watchForStaleReceipts(refresh);

    return () => {
      if (timer) clearTimeout(timer);
      stopListening();
      stopPendingListening();
      stopWatching();
      supabase.removeChannel(ch);
    };
  }, [load]);

  if (count === 0) return null;
  return (
    <div role="alert" className="mb-4 flex flex-col gap-3 rounded-xl bg-destructive p-3 text-destructive-foreground sm:flex-row sm:items-center">
      <AlertTriangle className="hidden h-5 w-5 shrink-0 sm:block" />
      <p className="flex-1 text-sm font-semibold">
        Upload {count} Pending Receipt{count === 1 ? '' : 's'} for Dispatched PSV Parcels
      </p>
      <Button asChild size="sm" variant="secondary" className="w-full sm:w-auto">
        <Link to="/pap/receipt-upload">Upload Now</Link>
      </Button>
    </div>
  );
}
