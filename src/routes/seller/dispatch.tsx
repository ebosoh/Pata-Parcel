import { useState, useMemo, useEffect } from 'react';
import { createFileRoute, useNavigate, Link } from '@tanstack/react-router';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/hooks/useAuth';
import { useParcels } from '@/hooks/useParcels';
import { ParcelCard } from '@/components/seller/ParcelCard';
import { SellerDispatchesTable } from '@/components/seller/SellerDispatchesTable';
import { DispatchForm } from '@/components/seller/DispatchForm';
import { DispatchPrintModal } from '@/components/seller/DispatchPrintModal';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger 
} from '@/components/ui/dialog';
import { 
  Plus, 
  Search, 
  Package, 
  RefreshCw, 
  Clock, 
  Truck, 
  CheckCircle, 
  AlertCircle,
  Store,
  ArrowRight,
  Printer,
  LayoutGrid,
  Table2,
  Send,
  Loader2
} from 'lucide-react';
import type { TrackingStatus } from '@/types/database';

export const Route = createFileRoute('/seller/dispatch')({
  head: () => ({
    meta: [
      { title: 'Dispatch Parcels — Pata Parcel Seller Portal' },
      { name: 'description', content: 'Book parcel dispatches via PSV, Pick-up Mtaani or door-to-door and track every order across Kenya.' },
      { property: 'og:title', content: 'Dispatch Parcels — Pata Parcel Seller Portal' },
      { property: 'og:description', content: 'Book parcel dispatches via PSV, Pick-up Mtaani or door-to-door and track every order across Kenya.' },
      { property: 'og:type', content: 'website' },
      { property: 'og:url', content: 'https://www.pata-parcel.com/seller/dispatch' },
      { name: 'twitter:card', content: 'summary' },
    ],
    links: [{ rel: 'canonical', href: 'https://www.pata-parcel.com/seller/dispatch' }],
  }),
  component: SellerDispatchPage,
});

function SellerDispatchPage() {
  const { user, profile, isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const { 
    parcels, 
    destinations, 
    loading: parcelsLoading, 
    error: parcelsError, 
    createParcel, 
    refetch 
  } = useParcels(user?.id);

  // UI state
  const [activeTab, setActiveTab] = useState<'pending' | 'dispatched'>('dispatched');
  const [hasUserSelectedTab, setHasUserSelectedTab] = useState(false);
  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkDispatching, setBulkDispatching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [isNewDialogOpen, setIsNewDialogOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState<'card' | 'table'>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('seller_dispatch_view_mode') as 'card' | 'table') || 'card';
    }
    return 'card';
  });

  const handleSetViewMode = (mode: 'card' | 'table') => {
    setViewMode(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('seller_dispatch_view_mode', mode);
    }
  };

  // Auth guard
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate({ to: '/login' as any });
    }
  }, [authLoading, isAuthenticated, navigate]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  // Quick stats
  const stats = useMemo(() => {
    const total = parcels.length;
    const awaiting = parcels.filter(p => p.tracking_status === 'awaiting_verification').length;
    const dispatched = total - awaiting;
    const sorting = parcels.filter(p => p.tracking_status === 'sorting').length;
    const onTransit = parcels.filter(p => p.tracking_status === 'on_transit').length;
    const delivered = parcels.filter(p => p.tracking_status === 'delivered').length;
    return { total, awaiting, dispatched, sorting, onTransit, delivered };
  }, [parcels]);

  // Default to Pending tab on initial load if there are orders awaiting verification/dispatch
  useEffect(() => {
    if (!parcelsLoading && !hasUserSelectedTab) {
      setActiveTab(stats.awaiting > 0 ? 'pending' : 'dispatched');
    }
  }, [parcelsLoading, hasUserSelectedTab, stats.awaiting]);

  const handleSelectTab = (tab: 'pending' | 'dispatched') => {
    setHasUserSelectedTab(true);
    setActiveTab(tab);
  };

  // Filtered parcels
  const filteredParcels = useMemo(() => {
    return parcels.filter((p) => {
      const isPending = p.tracking_status === 'awaiting_verification';
      if (activeTab === 'pending' && !isPending) {
        return false;
      }
      if (activeTab === 'dispatched') {
        if (isPending) return false;
        if (selectedStatus !== 'all' && p.tracking_status !== selectedStatus) {
          return false;
        }
      }
      // Query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = p.buyer_name?.toLowerCase().includes(q);
        const matchPhone = p.buyer_phone?.includes(q);
        const matchDest = p.destination?.toLowerCase().includes(q);
        const matchRef = p.reference_number?.toLowerCase().includes(q);
        return matchName || matchPhone || matchDest || matchRef;
      }
      return true;
    });
  }, [parcels, activeTab, selectedStatus, searchQuery]);

  // Keep selectedPendingIds in sync with visible pending parcels
  useEffect(() => {
    if (activeTab !== 'pending') {
      setSelectedPendingIds([]);
      return;
    }
    const validIds = new Set(filteredParcels.map((p) => p.id));
    setSelectedPendingIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [activeTab, filteredParcels]);

  const handleToggleSelectPending = (id: string) => {
    setSelectedPendingIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleToggleSelectAllPending = () => {
    if (selectedPendingIds.length === filteredParcels.length && filteredParcels.length > 0) {
      setSelectedPendingIds([]);
    } else {
      setSelectedPendingIds(filteredParcels.map((p) => p.id));
    }
  };

  const bulkTargetParcels = useMemo(() => {
    if (activeTab !== 'pending') return [];
    return selectedPendingIds.length > 0
      ? filteredParcels.filter((p) => selectedPendingIds.includes(p.id))
      : filteredParcels;
  }, [activeTab, filteredParcels, selectedPendingIds]);

  const handleConfirmBulkDispatch = async () => {
    if (bulkTargetParcels.length === 0) return;
    setBulkDispatching(true);
    const results = await Promise.all(
      bulkTargetParcels.map((p) =>
        supabase.rpc('seller_verify_and_dispatch', { _parcel_id: p.id }),
      ),
    );
    setBulkDispatching(false);
    setBulkConfirmOpen(false);

    const failed = results.filter((r) => r.error);
    const succeededCount = results.length - failed.length;
    if (succeededCount > 0) {
      toast.success(`${succeededCount} parcel${succeededCount === 1 ? '' : 's'} dispatched to Pata Parcel`);
      setSelectedPendingIds([]);
      await refetch();
    }
    if (failed.length > 0) {
      toast.error(failed[0]?.error?.message || `Failed to dispatch ${failed.length} parcel(s)`);
    }
  };

  const isProfileComplete = !!(profile?.business_name && profile?.owner_name && profile?.phone);

  return (
    <AppShell role="seller">
      <div className="space-y-4 max-w-3xl mx-auto">
        {/* Profile Completion Reminder Banner */}
        {!isProfileComplete && !authLoading && (
          <div className="flex items-center justify-between rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2.5">
              <Store className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <div>
                <p className="text-xs font-bold">Complete your business profile</p>
                <p className="text-[11px] text-muted-foreground">
                  Add your TikTok / IG handle and location so receipts show your brand.
                </p>
              </div>
            </div>
            <Link to={'/seller/profile' as any}>
              <Button size="sm" variant="outline" className="h-7 text-xs border-amber-500/50 bg-background hover:bg-amber-50">
                Setup <ArrowRight className="ml-1 h-3 w-3" />
              </Button>
            </Link>
          </div>
        )}

        {/* Top Header & New Dispatch Action */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold text-foreground">
              {profile?.business_name || 'My Dispatches'}
            </h1>
            <p className="text-xs text-muted-foreground">
              {stats.total} total {stats.total === 1 ? 'parcel' : 'parcels'} sent through Pata Parcel
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsPrintModalOpen(true)}
              className="h-10 shrink-0 px-3 font-semibold text-xs flex items-center gap-1.5"
              title="Print offline sorting manifest table"
            >
              <Printer className="h-4 w-4" />
              <span className="hidden sm:inline">Print / PDF</span>
            </Button>

            <Dialog open={isNewDialogOpen} onOpenChange={setIsNewDialogOpen}>
              <DialogTrigger asChild>
                <Button className="h-10 shrink-0 px-3 font-bold bg-primary text-primary-foreground shadow-md hover:bg-primary/90 flex items-center gap-1.5 sm:px-4">
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">New Dispatch</span>
                  <span className="sm:hidden">New</span>
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="text-lg font-bold text-primary flex items-center gap-2">
                    <Package className="h-5 w-5" />
                    Dispatch New Parcel
                  </DialogTitle>
                </DialogHeader>
                <DispatchForm
                  destinations={destinations}
                  onSubmit={createParcel}
                  onSuccess={() => setIsNewDialogOpen(false)}
                  onCancel={() => setIsNewDialogOpen(false)}
                />
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {stats.awaiting > 0 && activeTab !== 'pending' && (
          <button
            type="button"
            onClick={() => handleSelectTab('pending')}
            className="flex w-full items-center justify-between gap-2 rounded-xl bg-red-600 p-3 text-left text-sm font-bold text-white"
          >
            <span>{stats.awaiting} {stats.awaiting === 1 ? 'order' : 'orders'} awaiting payment verification</span>
            <span className="shrink-0 rounded-md bg-white/20 px-2 py-1 text-xs">View</span>
          </button>
        )}

        {/* Primary Tabs: Pending vs Dispatched */}
        <div className="grid grid-cols-2 gap-1.5 bg-muted/60 p-1 rounded-xl border border-border/60">
          <button
            type="button"
            onClick={() => handleSelectTab('pending')}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'pending'
                ? 'bg-background text-primary shadow-sm font-bold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>Pending ({stats.awaiting})</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('dispatched')}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'dispatched'
                ? 'bg-background text-primary shadow-sm font-bold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Truck className="h-3.5 w-3.5 shrink-0" />
            <span>Dispatched ({stats.dispatched})</span>
          </button>
        </div>

        {/* Quick KPI Stat Pills (within Dispatched) */}
        {activeTab === 'dispatched' && (
          <div className="grid grid-cols-4 gap-2">
            <button
              onClick={() => setSelectedStatus('all')}
              className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all ${
                selectedStatus === 'all'
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-card border-border/80 text-foreground hover:bg-muted/40'
              }`}
            >
              <span className="text-base font-extrabold">{stats.dispatched}</span>
              <span className="text-[10px] font-medium leading-tight">All</span>
            </button>

            <button
              onClick={() => setSelectedStatus('sorting')}
              className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all ${
                selectedStatus === 'sorting'
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-card border-border/80 text-foreground hover:bg-muted/40'
              }`}
            >
              <span className="text-base font-extrabold">{stats.sorting}</span>
              <span className="text-[10px] font-medium leading-tight flex items-center gap-0.5">
                <Clock className="h-2.5 w-2.5" /> Sorting
              </span>
            </button>

            <button
              onClick={() => setSelectedStatus('on_transit')}
              className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all ${
                selectedStatus === 'on_transit'
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-card border-border/80 text-foreground hover:bg-muted/40'
              }`}
            >
              <span className="text-base font-extrabold">{stats.onTransit}</span>
              <span className="text-[10px] font-medium leading-tight flex items-center gap-0.5">
                <Truck className="h-2.5 w-2.5" /> Transit
              </span>
            </button>

            <button
              onClick={() => setSelectedStatus('delivered')}
              className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all ${
                selectedStatus === 'delivered'
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-card border-border/80 text-foreground hover:bg-muted/40'
              }`}
            >
              <span className="text-base font-extrabold">{stats.delivered}</span>
              <span className="text-[10px] font-medium leading-tight flex items-center gap-0.5">
                <CheckCircle className="h-2.5 w-2.5" /> Delivered
              </span>
            </button>
          </div>
        )}

        {/* Search Bar, View Toggle & Refresh */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by buyer, phone, town..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-10 text-sm"
            />
          </div>

          <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5 shrink-0 h-10">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleSetViewMode('card')}
              className={`h-8 px-2.5 text-xs rounded-md flex items-center gap-1.5 transition-colors ${
                viewMode === 'card'
                  ? 'bg-background text-foreground shadow-xs font-bold'
                  : 'text-muted-foreground hover:text-foreground font-medium'
              }`}
              title="Card view"
              aria-label="Card view"
            >
              <LayoutGrid className="h-4 w-4" />
              <span className="hidden sm:inline">Cards</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleSetViewMode('table')}
              className={`h-8 px-2.5 text-xs rounded-md flex items-center gap-1.5 transition-colors ${
                viewMode === 'table'
                  ? 'bg-background text-foreground shadow-xs font-bold'
                  : 'text-muted-foreground hover:text-foreground font-medium'
              }`}
              title="Table view"
              aria-label="Table view"
            >
              <Table2 className="h-4 w-4" />
              <span className="hidden sm:inline">Table</span>
            </Button>
          </div>

          <Button
            variant="outline"
            size="icon"
            aria-label="Refresh list"
            onClick={handleManualRefresh}
            disabled={refreshing || parcelsLoading}
            title="Refresh list"
            className="h-10 w-10 shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin text-primary' : ''}`} />
          </Button>
        </div>

        {/* Error State */}
        {parcelsError && (
          <div className="rounded-xl bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{parcelsError}</span>
          </div>
        )}

        {/* Bulk Selection & Dispatch Bar (Pending tab) */}
        {activeTab === 'pending' && !parcelsLoading && filteredParcels.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-card p-2.5 rounded-xl border border-border/80">
            <div className="flex items-center gap-2">
              <Checkbox
                id="seller-pending-select-all"
                checked={
                  selectedPendingIds.length === filteredParcels.length && filteredParcels.length > 0
                    ? true
                    : selectedPendingIds.length > 0
                      ? 'indeterminate'
                      : false
                }
                onCheckedChange={handleToggleSelectAllPending}
              />
              <label htmlFor="seller-pending-select-all" className="text-xs font-semibold cursor-pointer">
                {selectedPendingIds.length > 0 ? `${selectedPendingIds.length} Selected` : 'Select All'}
              </label>
            </div>

            <Button
              size="sm"
              onClick={() => setBulkConfirmOpen(true)}
              disabled={bulkDispatching}
              className="h-8 font-bold bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 text-xs flex items-center gap-1.5 cursor-pointer"
            >
              {bulkDispatching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>
                {selectedPendingIds.length > 0 && selectedPendingIds.length < filteredParcels.length
                  ? `Dispatch Selected (${selectedPendingIds.length})`
                  : `Dispatch All (${selectedPendingIds.length > 0 ? selectedPendingIds.length : filteredParcels.length})`}
              </span>
            </Button>
          </div>
        )}

        {/* Parcel List */}
        {parcelsLoading && parcels.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-44 rounded-xl bg-muted/40 animate-pulse" />
            ))}
          </div>
        ) : filteredParcels.length === 0 ? (
          <div className="text-center py-12 px-4 rounded-2xl border border-dashed border-border bg-card/50">
            <Package className="h-12 w-12 mx-auto text-muted-foreground/60 mb-3" />
            <h2 className="font-semibold text-foreground text-sm">
              {searchQuery
                ? 'No parcels match your search'
                : activeTab === 'pending'
                  ? 'No pending parcels'
                  : 'No dispatched parcels yet'}
            </h2>
            <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
              {searchQuery 
                ? 'Try a different buyer name, phone number, or destination.'
                : activeTab === 'pending'
                  ? 'Buyer orders awaiting payment verification and dispatch will appear here.'
                  : 'Finished your live sell show? Click "New Dispatch" to send packages to Pata Parcel!'}
            </p>
            {!searchQuery && activeTab === 'dispatched' && (
              <Button
                onClick={() => setIsNewDialogOpen(true)}
                className="mt-4 font-bold bg-primary text-primary-foreground"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Dispatch First Parcel
              </Button>
            )}
            {!searchQuery && activeTab === 'pending' && stats.dispatched > 0 && (
              <Button
                variant="outline"
                onClick={() => handleSelectTab('dispatched')}
                className="mt-4 font-semibold"
              >
                View Dispatched ({stats.dispatched})
              </Button>
            )}
          </div>
        ) : viewMode === 'table' ? (
          <SellerDispatchesTable
            parcels={filteredParcels}
            onChanged={refetch}
            selectedIds={activeTab === 'pending' ? selectedPendingIds : undefined}
            onToggleSelect={activeTab === 'pending' ? handleToggleSelectPending : undefined}
            onToggleSelectAll={activeTab === 'pending' ? handleToggleSelectAllPending : undefined}
          />
        ) : (
          <div className="space-y-3">
            {filteredParcels.map((parcel) => (
              <ParcelCard
                key={parcel.id}
                parcel={parcel}
                onChanged={refetch}
                selected={activeTab === 'pending' ? selectedPendingIds.includes(parcel.id) : undefined}
                onToggleSelect={activeTab === 'pending' ? () => handleToggleSelectPending(parcel.id) : undefined}
              />
            ))}
          </div>
        )}

        {/* Bulk Dispatch Confirmation */}
        <AlertDialog open={bulkConfirmOpen} onOpenChange={(o) => { if (!o && !bulkDispatching) setBulkConfirmOpen(false); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Dispatch {bulkTargetParcels.length} parcel{bulkTargetParcels.length === 1 ? '' : 's'} to Pata Parcel?
              </AlertDialogTitle>
              <AlertDialogDescription>
                This will mark {bulkTargetParcels.length === 1 ? 'this order' : `these ${bulkTargetParcels.length} orders`} as verified and dispatch {bulkTargetParcels.length === 1 ? 'it' : 'them'} to the Pata Parcel incoming queue.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={bulkDispatching}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={bulkDispatching}
                onClick={(e) => {
                  e.preventDefault();
                  void handleConfirmBulkDispatch();
                }}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {bulkDispatching ? 'Dispatching...' : `Yes, Dispatch ${bulkTargetParcels.length}`}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Offline Sorting & Print Manifest Modal */}
        <DispatchPrintModal
          open={isPrintModalOpen}
          onOpenChange={setIsPrintModalOpen}
          parcels={parcels}
          businessName={profile?.business_name || profile?.owner_name || null}
        />
      </div>
    </AppShell>
  );
}
