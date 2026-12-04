import { useMemo, useState, useEffect } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  ShieldAlert,
  Upload,
  XCircle,
  ChevronDown,
  ChevronUp,
  Clock,
  Calendar,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { AdminParcelControls } from '@/components/pap/AdminParcelControls';
import { ReceiptScanner } from '@/components/shared/ReceiptScanner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { usePapOperations, type ParcelWithSeller } from '@/hooks/usePapOperations';
import { isStaffAccount } from '@/lib/bulkReceiptSharing';
import { notifyPendingReceiptsChanged } from '@/lib/pendingReceiptsEvents';
import { supabase } from '@/lib/supabase';
import type { TrackingStatus } from '@/types/database';

export const Route = createFileRoute('/pap/receipt-upload')({
  head: () => ({
    meta: [
      { title: 'Receipt Upload Queue — Pata Parcel Staff' },
      {
        name: 'description',
        content: 'Scan and upload courier receipts for dispatched PSV parcels awaiting proof of dispatch.',
      },
    ],
  }),
  component: PapReceiptUploadPage,
});

function matchesDate(dateStr: string, filterDate: string): boolean {
  if (!filterDate) return true;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return false;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const localDate = `${y}-${m}-${day}`;
  const isoDate = d.toISOString().split('T')[0];
  return localDate === filterDate || isoDate === filterDate;
}

function PapReceiptUploadPage() {
  const { user, profile, isAdmin, isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const isStaff = isStaffAccount(profile?.role);

  const {
    parcels,
    receiptsByParcel,
    loading,
    uploadReceipt,
    refetch,
  } = usePapOperations(isStaff ? user?.id : null);

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [dateSort, setDateSort] = useState<'newest' | 'oldest'>('newest');
  const [activeParcel, setActiveParcel] = useState<ParcelWithSeller | null>(null);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dismissingId, setDismissingId] = useState<string | null>(null);
  const [revertingId, setRevertingId] = useState<string | null>(null);
  const [completedIds, setCompletedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate({ to: '/login' as any });
    }
  }, [authLoading, isAuthenticated, navigate]);

  // Queue: PSV parcels in on_transit or delivered that do not have a receipt yet
  const pendingQueue = useMemo(() => {
    return parcels.filter((p) => {
      if (completedIds.has(p.id)) return false;
      if (p.sending_method !== 'psv') return false;
      if (p.tracking_status !== 'on_transit' && p.tracking_status !== 'delivered') return false;
      if ((p as { receipt_not_required?: boolean }).receipt_not_required) return false;
      const embeddedReceipts = (p as { parcel_receipts?: unknown[] }).parcel_receipts;
      if (Array.isArray(embeddedReceipts) && embeddedReceipts.length > 0) return false;
      if (receiptsByParcel[p.id]) return false;
      return true;
    });
  }, [parcels, receiptsByParcel, completedIds]);

  const filteredQueue = useMemo(() => {
    let result = pendingQueue;
    if (dateFilter) {
      result = result.filter((p) => matchesDate(p.created_at, dateFilter));
    }
    const q = search.trim().toLowerCase();
    if (!q) return result;
    return result.filter((p) => {
      const ref = p.reference_number?.toLowerCase() ?? '';
      const buyer = p.buyer_name?.toLowerCase() ?? '';
      const phone = p.buyer_phone?.toLowerCase() ?? '';
      const dest = p.destination?.toLowerCase() ?? '';
      const sacco = p.psv_sacco?.toLowerCase() ?? '';
      const seller =
        p.seller?.business_name?.toLowerCase() ||
        p.seller?.owner_name?.toLowerCase() ||
        '';
      return (
        ref.includes(q) ||
        buyer.includes(q) ||
        phone.includes(q) ||
        dest.includes(q) ||
        sacco.includes(q) ||
        seller.includes(q)
      );
    });
  }, [pendingQueue, search, dateFilter]);

  const sortedQueue = useMemo(() => {
    return [...filteredQueue].sort((a, b) => {
      const timeA = new Date(a.created_at).getTime();
      const timeB = new Date(b.created_at).getTime();
      return dateSort === 'newest' ? timeB - timeA : timeA - timeB;
    });
  }, [filteredQueue, dateSort]);

  const handleOpenScanner = (parcel: ParcelWithSeller) => {
    setActiveParcel(parcel);
    setScanFile(null);
  };

  const handleUpload = async () => {
    if (!activeParcel || !scanFile) return;
    setUploading(true);
    const { error } = await uploadReceipt(activeParcel.id, scanFile);
    setUploading(false);

    if (error) {
      toast.error(error.message || 'Could not upload receipt.');
      return;
    }

    toast.success(`Receipt uploaded for ${activeParcel.reference_number}`);
    setCompletedIds((prev) => {
      const next = new Set(prev);
      next.add(activeParcel.id);
      return next;
    });
    setActiveParcel(null);
    setScanFile(null);
  };

  const handleDismissNoReceipt = async (parcel: ParcelWithSeller) => {
    setDismissingId(parcel.id);
    const { error } = await supabase
      .from('parcels')
      .update({ receipt_not_required: true } as any)
      .eq('id', parcel.id);
    setDismissingId(null);

    if (error) {
      toast.error('Could not dismiss this parcel from the queue.');
      return;
    }
    setCompletedIds((prev) => {
      const next = new Set(prev);
      next.add(parcel.id);
      return next;
    });
    notifyPendingReceiptsChanged();
    toast.success(`${parcel.reference_number} removed from pending queue.`);
    await refetch();
  };

  const handleRevertToPreviousStage = async (parcel: ParcelWithSeller) => {
    if (!isAdmin || !user?.id) return;
    const prevStatus: TrackingStatus =
      parcel.tracking_status === 'delivered' ? 'on_transit' : 'sorting';
    const prevLabel = prevStatus === 'on_transit' ? 'In Transit' : 'At Sorting Hub';

    setRevertingId(parcel.id);
    const { error } = await supabase
      .from('parcels')
      .update({
        tracking_status: prevStatus,
        updated_at: new Date().toISOString(),
      } as any)
      .eq('id', parcel.id);

    if (!error) {
      await supabase.from('parcel_tracking').insert({
        parcel_id: parcel.id,
        status: prevStatus,
        updated_by: user.id,
        notes: `Stage reverted to ${prevLabel} by admin from Receipt Upload Queue`,
      } as any);
    }
    setRevertingId(null);

    if (error) {
      toast.error(error.message || 'Could not revert parcel stage.');
      return;
    }

    if (prevStatus === 'sorting') {
      setCompletedIds((prev) => {
        const next = new Set(prev);
        next.add(parcel.id);
        return next;
      });
    }
    notifyPendingReceiptsChanged();
    toast.success(`${parcel.reference_number} reverted back to ${prevLabel}.`);
    await refetch();
  };

  if (authLoading) {
    return (
      <AppShell role={profile?.role ?? null}>
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      </AppShell>
    );
  }

  if (!isStaff) {
    return (
      <AppShell role={profile?.role ?? null}>
        <div className="mx-auto max-w-md py-12">
          <Card className="p-6 text-center space-y-3 border-destructive/30">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-bold text-foreground">Staff & Admin Only</h1>
            <p className="text-xs text-muted-foreground">
              The Receipt Upload queue is restricted to PAP staff and admin accounts.
            </p>
            <Button asChild variant="outline" size="sm">
              <Link to="/">Go Home</Link>
            </Button>
          </Card>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell role={profile?.role ?? 'pap_staff'}>
      <div className="mx-auto max-w-5xl space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
              <ScanLine className="h-5 w-5 text-primary" />
              Receipt Upload Queue
            </h1>
            <p className="text-xs text-muted-foreground">
              Dispatched PSV parcels (In Transit &amp; Delivered) awaiting a scanned SACCO receipt.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={pendingQueue.length > 0 ? 'destructive' : 'secondary'} className="text-xs font-semibold">
              {pendingQueue.length} Pending
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Refresh queue"
              onClick={() => void refetch()}
              disabled={loading}
              className="h-9 w-9"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-primary' : ''}`} />
            </Button>
          </div>
        </div>

        {/* Search & Sort Controls */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by order code, buyer, phone, seller, destination, or SACCO..."
              className="pl-9 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-card p-2.5 rounded-xl border border-border/80 shadow-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1 shrink-0">
                  <Clock className="h-3.5 w-3.5 text-primary" /> Date Sort:
                </span>
                <div className="inline-flex rounded-lg border border-border bg-muted/60 p-0.5">
                  <button
                    type="button"
                    onClick={() => setDateSort('newest')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      dateSort === 'newest'
                        ? 'bg-primary text-primary-foreground shadow-xs font-bold'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Newest First
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateSort('oldest')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      dateSort === 'oldest'
                        ? 'bg-primary text-primary-foreground shadow-xs font-bold'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Oldest First (FIFO)
                  </button>
                </div>
              </div>

              {/* Date Picker Filter */}
              <div className="flex items-center gap-1.5 bg-background border border-input rounded-md px-2.5 h-8 text-xs">
                <Calendar className="h-3.5 w-3.5 text-primary shrink-0" />
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="bg-transparent text-xs text-foreground focus:outline-none cursor-pointer"
                  aria-label="Filter parcels by date"
                  title="Filter by date"
                />
                {dateFilter && (
                  <button
                    type="button"
                    onClick={() => setDateFilter('')}
                    className="text-xs text-muted-foreground hover:text-foreground font-semibold px-1"
                    title="Clear date filter"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <span className="text-[11px] text-muted-foreground">
              {sortedQueue.length} parcel{sortedQueue.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        {/* Queue Table */}
        <Card className="overflow-hidden border border-border/80">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-muted-foreground gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading pending parcels…
            </div>
          ) : sortedQueue.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <p className="text-sm font-bold text-foreground">
                {pendingQueue.length === 0
                  ? 'All dispatched PSV receipts are uploaded!'
                  : 'No parcels match your search.'}
              </p>
              <p className="text-xs text-muted-foreground">
                {pendingQueue.length === 0
                  ? 'New PSV parcels will appear here automatically once dispatched.'
                  : 'Try clearing the search box.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Order Code</th>
                    <th className="px-4 py-3 font-semibold">Buyer</th>
                    <th className="px-4 py-3 font-semibold">Seller</th>
                    <th className="px-4 py-3 font-semibold">Destination / SACCO</th>
                    <th className="px-4 py-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => setDateSort((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
                        className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:text-primary transition-colors cursor-pointer group"
                        title={dateSort === 'newest' ? 'Sorted: Newest date first (click for FIFO oldest)' : 'Sorted: Oldest date first (click for newest)'}
                      >
                        <span>Date Dispatched</span>
                        {dateSort === 'newest' ? (
                          <ChevronDown className="h-3.5 w-3.5 text-primary" />
                        ) : (
                          <ChevronUp className="h-3.5 w-3.5 text-primary" />
                        )}
                      </button>
                    </th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sortedQueue.map((parcel) => {
                    const sellerLabel =
                      parcel.seller?.business_name || parcel.seller?.owner_name || 'Seller';
                    const createdDate = new Date(parcel.created_at).toLocaleDateString('en-KE', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    return (
                      <tr key={parcel.id} className="hover:bg-muted/20">
                        <td className="px-4 py-3 font-mono font-bold text-primary whitespace-nowrap">
                          {parcel.reference_number}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-foreground">{parcel.buyer_name}</p>
                          <p className="text-[11px] text-muted-foreground">{parcel.buyer_phone}</p>
                        </td>
                        <td className="px-4 py-3 text-foreground">{sellerLabel}</td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground">{parcel.destination}</p>
                          {parcel.psv_sacco && (
                            <p className="text-[11px] text-muted-foreground">{parcel.psv_sacco}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{createdDate}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge
                            variant={parcel.tracking_status === 'on_transit' ? 'secondary' : 'outline'}
                            className="text-[11px]"
                          >
                            {parcel.tracking_status === 'on_transit' ? 'In Transit' : 'Delivered'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleOpenScanner(parcel)}
                              className="h-8 text-xs font-semibold gap-1.5"
                            >
                              <ScanLine className="h-3.5 w-3.5" />
                              Scan and upload
                            </Button>
                            {isAdmin && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={revertingId === parcel.id}
                                  title={
                                    parcel.tracking_status === 'delivered'
                                      ? 'Revert back to In Transit'
                                      : 'Revert back to At Sorting Hub'
                                  }
                                  onClick={() => void handleRevertToPreviousStage(parcel)}
                                  className="h-8 text-xs font-semibold gap-1"
                                >
                                  {revertingId === parcel.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  )}
                                  {parcel.tracking_status === 'delivered'
                                    ? 'Back to Transit'
                                    : 'Back to Sorting'}
                                </Button>
                                <AdminParcelControls
                                  parcel={parcel}
                                  onChanged={() => void refetch()}
                                  compact
                                />
                              </>
                            )}
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              title="Mark as no receipt needed"
                              aria-label={`Dismiss ${parcel.reference_number}`}
                              disabled={dismissingId === parcel.id}
                              onClick={() => void handleDismissNoReceipt(parcel)}
                              className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            >
                              {dismissingId === parcel.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <XCircle className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Scan & Upload Modal */}
      <Dialog
        open={Boolean(activeParcel)}
        onOpenChange={(open) => {
          if (!open && !uploading) {
            setActiveParcel(null);
            setScanFile(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <ScanLine className="h-4 w-4 text-primary" />
              Scan &amp; Upload Receipt
            </DialogTitle>
            {activeParcel && (
              <DialogDescription className="text-xs">
                Order <span className="font-mono font-bold text-primary">{activeParcel.reference_number}</span>{' '}
                — {activeParcel.buyer_name} ({activeParcel.destination}
                {activeParcel.psv_sacco ? `, ${activeParcel.psv_sacco}` : ''})
              </DialogDescription>
            )}
          </DialogHeader>

          <div className="space-y-4">
            <ReceiptScanner file={scanFile} onChange={(file) => setScanFile(file)} />

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading}
                onClick={() => {
                  setActiveParcel(null);
                  setScanFile(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!scanFile || uploading}
                onClick={() => void handleUpload()}
                className="gap-1.5 font-semibold"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Uploading…
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" />
                    Upload Receipt
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
