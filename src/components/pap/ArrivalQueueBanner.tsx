import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { Inbox } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { subscribePendingReceiptsChanged } from '@/lib/pendingReceiptsEvents';
import { formatArrivalBannerMessage, isArrivalQueueParcel } from '@/lib/arrivalQueue';
import { Button } from '@/components/ui/button';

/**
 * Red banner for Assistant Staff showing how many arrived hub pick-up parcels
 * are waiting to be received in The Arrival Queue before joining Pending Pick-up.
 */
export function ArrivalQueueBanner() {
  const [count, setCount] = useState(0);
  const location = useLocation();

  const load = useCallback(async () => {
    const { data: parcels, error } = await supabase
      .from('parcels')
      .select('id, order_source, sending_method, psv_sacco, tracking_status')
      .eq('tracking_status', 'dispatched_to_pap')
      .limit(5000);

    // Keep the last known count if a background refresh fails
    if (error) return;

    const waitingCount = (parcels || []).filter((p) => isArrivalQueueParcel(p)).length;
    setCount(waitingCount);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), 250);
    };

    void load();
    const ch = supabase
      .channel(`arrival_queue_banner-${Math.random().toString(36).slice(2)}`)
      // Subscribe only to the published parcels table with a unique channel name per mount
      .on('postgres_changes', { event: '*', schema: 'public', table: 'parcels' }, refresh)
      .subscribe();
    const stopListening = subscribePendingReceiptsChanged(refresh);

    return () => {
      if (timer) clearTimeout(timer);
      stopListening();
      supabase.removeChannel(ch);
    };
  }, [load]);

  if (count === 0) return null;

  const currentSearch = (location.search ?? {}) as Record<string, unknown>;
  const isViewingArrivalQueue =
    location.pathname === '/pap/dispatch' && currentSearch['tab'] === 'arrival';

  return (
    <div
      role="alert"
      className="mb-4 flex flex-col gap-3 rounded-xl bg-destructive p-3 text-destructive-foreground shadow-sm sm:flex-row sm:items-center"
    >
      <Inbox className="hidden h-5 w-5 shrink-0 sm:block" />
      <p className="flex-1 text-sm font-semibold">
        {formatArrivalBannerMessage(count)}
      </p>
      {!isViewingArrivalQueue && (
        <Button asChild size="sm" variant="secondary" className="w-full sm:w-auto font-bold">
          <Link to="/pap/dispatch" search={{ tab: 'arrival' }}>
            Open Arrival Queue
          </Link>
        </Button>
      )}
    </div>
  );
}
