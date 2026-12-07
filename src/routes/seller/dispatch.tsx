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
import {
  normalizeSellerCategory,
  getCategory2ParcelTable,
  getSelfDispatchTargetName,
  type Category2Tab,
} from '@/lib/sellerCategories';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
  DialogTrigger,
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
  Loader2,
  MapPin,
  Layers,
} from 'lucide-react';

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

  const sellerCategory = normalizeSellerCategory(profile?.seller_category);
  const isCategory2 = sellerCategory === 2;

  const {
    parcels,
    destinations,
    loading: parcelsLoading,
    error: parcelsError,
    createParcel,
    refetch,
  } = useParcels(user?.id);

  // Category 1 UI state
  const [activeTab, setActiveTab] = useState<'pending' | 'dispatched'>('dispatched');
  const [hasUserSelectedTab, setHasUserSelectedTab] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  // Category 2 UI state: Pickup Point | Self Dispatch | All
  const [cat2Tab, setCat2Tab] = useState<Category2Tab>('all');
  const [hasUserSelectedCat2Tab, setHasUserSelectedCat2Tab] = useState(false);
  const [cat2AllFilter, setCat2AllFilter] = useState<'all' | 'sent' | 'dispatched_to_pap' | 'delivered'>('all');

  // Shared selection & modal state
  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkDispatching, setBulkDispatching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isNewDialogOpen, setIsNewDialogOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [cat1ViewMode, setCat1ViewMode] = useState<'card' | 'table'>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('seller_dispatch_view_mode') as 'card' | 'table') || 'card';
    }
    return 'card';
  });
  const [cat2ViewMode, setCat2ViewMode] = useState<'card' | 'table'>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('seller_cat2_dispatch_view_mode') as 'card' | 'table') || 'table';
    }
    return 'table';
  });

  const viewMode = isCategory2 ? cat2ViewMode : cat1ViewMode;

  const handleSetViewMode = (mode: 'card' | 'table') => {
    if (isCategory2) {
      setCat2ViewMode(mode);
      if (typeof window !== 'undefined') {
        localStorage.setItem('seller_cat2_dispatch_view_mode', mode);
      }
    } else {
      setCat1ViewMode(mode);
      if (typeof window !== 'undefined') {
        localStorage.setItem('seller_dispatch_view_mode', mode);
      }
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

  // Category 1 Quick stats
  const stats = useMemo(() => {
    const total = parcels.length;
    const awaiting = parcels.filter((p) => p.tracking_status === 'awaiting_verification').length;
    const dispatched = total - awaiting;
    const sorting = parcels.filter((p) => p.tracking_status === 'sorting').length;
    const onTransit = parcels.filter((p) => p.tracking_status === 'on_transit').length;
    const delivered = parcels.filter((p) => p.tracking_status === 'delivered').length;
    return { total, awaiting, dispatched, sorting, onTransit, delivered };
  }, [parcels]);

  // Category 2 Quick stats across Pickup Point, Self Dispatch, and All tables
  const cat2Stats = useMemo(() => {
    let pickupQueue = 0;
    let selfDispatchQueue = 0;
    let exited = 0;
    let sent = 0;
    let dispatchedToPap = 0;
    let delivered = 0;

    parcels.forEach((p) => {
      const bucket = getCategory2ParcelTable(p);
      if (bucket === 'pickup_point') {
        pickupQueue += 1;
      } else if (bucket === 'self_dispatch') {
        selfDispatchQueue += 1;
      } else {
        exited += 1;
        if (p.tracking_status === 'sent') sent += 1;
        if (p.tracking_status === 'dispatched_to_pap') dispatchedToPap += 1;
        if (p.tracking_status === 'delivered') delivered += 1;
      }
    });

    return {
      total: parcels.length,
      pickupQueue,
      selfDispatchQueue,
      awaitingTotal: pickupQueue + selfDispatchQueue,
      exited,
      sent,
      dispatchedToPap,
      delivered,
    };
  }, [parcels]);

  // Default to Pending tab on initial load for Category 1 if orders await dispatch
  useEffect(() => {
    if (!isCategory2 && !parcelsLoading && !hasUserSelectedTab) {
      setActiveTab(stats.awaiting > 0 ? 'pending' : 'dispatched');
    }
  }, [isCategory2, parcelsLoading, hasUserSelectedTab, stats.awaiting]);

  // Default to Pickup Point or Self Dispatch table on initial load for Category 2 if orders await dispatch
  useEffect(() => {
    if (isCategory2 && !parcelsLoading && !hasUserSelectedCat2Tab) {
      if (cat2Stats.pickupQueue > 0) {
        setCat2Tab('pickup_point');
      } else if (cat2Stats.selfDispatchQueue > 0) {
        setCat2Tab('self_dispatch');
      } else {
        setCat2Tab('all');
      }
    }
  }, [isCategory2, parcelsLoading, hasUserSelectedCat2Tab, cat2Stats.pickupQueue, cat2Stats.selfDispatchQueue]);

  const handleSelectTab = (tab: 'pending' | 'dispatched') => {
    setHasUserSelectedTab(true);
    setActiveTab(tab);
    setSelectedPendingIds([]);
  };

  const handleSelectCat2Tab = (tab: Category2Tab) => {
    setHasUserSelectedCat2Tab(true);
    setCat2Tab(tab);
    setSelectedPendingIds([]);
  };

  const isQueueTabActive = isCategory2
    ? cat2Tab === 'pickup_point' || cat2Tab === 'self_dispatch'
    : activeTab === 'pending';

  // Filtered parcels
  const filteredParcels = useMemo(() => {
    return parcels.filter((p) => {
      if (isCategory2) {
        const bucket = getCategory2ParcelTable(p);
        if (bucket !== cat2Tab) return false;

        if (cat2Tab === 'all' && cat2AllFilter !== 'all') {
          if (p.tracking_status !== cat2AllFilter) return false;
        }
      } else {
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
      }

      // Query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = p.buyer_name?.toLowerCase().includes(q);
        const matchPhone = p.buyer_phone?.includes(q);
        const matchDest = p.destination?.toLowerCase().includes(q);
        const matchRef = p.reference_number?.toLowerCase().includes(q);
        const matchSacco = p.psv_sacco?.toLowerCase().includes(q);
        return matchName || matchPhone || matchDest || matchRef || matchSacco;
      }
      return true;
    });
  }, [parcels, isCategory2, cat2Tab, cat2AllFilter, activeTab, selectedStatus, searchQuery]);

  // Keep selectedPendingIds in sync with visible queued parcels
  useEffect(() => {
    if (!isQueueTabActive) {
      setSelectedPendingIds([]);
      return;
    }
    const validIds = new Set(filteredParcels.map((p) => p.id));
    setSelectedPendingIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [isQueueTabActive, filteredParcels]);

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
    if (!isQueueTabActive) return [];
    return selectedPendingIds.length > 0
      ? filteredParcels.filter((p) => selectedPendingIds.includes(p.id))
      : filteredParcels;
  }, [isQueueTabActive, filteredParcels, selectedPendingIds]);

  const isCat2SelfDispatchBulk = isCategory2 && cat2Tab === 'self_dispatch';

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
      if (isCat2SelfDispatchBulk) {
        if (succeededCount === 1 && bulkTargetParcels[0]) {
          const targetSacco = getSelfDispatchTargetName(bulkTargetParcels[0]);
          toast.success(`Dispatched to ${targetSacco} — status changed to Sent`);
        } else {
          toast.success(`${succeededCount} parcels dispatched to SACCOs — status changed to Sent`);
        }
      } else {
        toast.success(
          `${succeededCount} parcel${succeededCount === 1 ? '' : 's'} Dispatched to Pata-Parcel`,
        );
      }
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
      <div className={`space-y-4 mx-auto ${viewMode === 'table' || isCategory2 ? 'max-w-5xl' : 'max-w-3xl'}`}>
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
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="truncate text-xl font-bold text-foreground">
                {profile?.business_name || 'My Dispatches'}
              </h1>
              {isCategory2 && (
                <Badge className="bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-300/60 dark:border-purple-700/60 text-[10px] py-0 px-2 font-semibold">
                  Category 2 · Pickup Point &amp; Self Dispatch
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {isCategory2
                ? `${stats.total} total ${stats.total === 1 ? 'parcel' : 'parcels'} · Pickup Point to Pata-Parcel & Self Dispatch to SACCOs`
                : `${stats.total} total ${stats.total === 1 ? 'parcel' : 'parcels'} sent through Pata Parcel`}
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

        {/* Category 1 Awaiting Alert Banner */}
        {!isCategory2 && stats.awaiting > 0 && activeTab !== 'pending' && (
          <button
            type="button"
            onClick={() => handleSelectTab('pending')}
            className="flex w-full items-center justify-between gap-2 rounded-xl bg-red-600 p-3 text-left text-sm font-bold text-white cursor-pointer"
          >
            <span>{stats.awaiting} {stats.awaiting === 1 ? 'order' : 'orders'} awaiting payment verification</span>
            <span className="shrink-0 rounded-md bg-white/20 px-2 py-1 text-xs">View</span>
          </button>
        )}

        {/* Category 2 Awaiting Alert Banner when viewing All table */}
        {isCategory2 && cat2Stats.awaitingTotal > 0 && cat2Tab === 'all' && (
          <button
            type="button"
            onClick={() =>
              handleSelectCat2Tab(cat2Stats.pickupQueue > 0 ? 'pickup_point' : 'self_dispatch')
            }
            className="flex w-full items-center justify-between gap-2 rounded-xl bg-red-600 p-3 text-left text-sm font-bold text-white cursor-pointer"
          >
            <span>
              {cat2Stats.pickupQueue > 0 ? `${cat2Stats.pickupQueue} Pickup Point` : ''}
              {cat2Stats.pickupQueue > 0 && cat2Stats.selfDispatchQueue > 0 ? ' · ' : ''}
              {cat2Stats.selfDispatchQueue > 0 ? `${cat2Stats.selfDispatchQueue} Self Dispatch` : ''}{' '}
              {cat2Stats.awaitingTotal === 1 ? 'parcel' : 'parcels'} queued for dispatch
            </span>
            <span className="shrink-0 rounded-md bg-white/20 px-2 py-1 text-xs">Open Queue</span>
          </button>
        )}

        {/* Primary Tabs */}
        {isCategory2 ? (
          <div className="grid grid-cols-3 gap-1.5 bg-muted/60 p-1 rounded-xl border border-border/60">
            <button
              type="button"
              onClick={() => handleSelectCat2Tab('pickup_point')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 sm:px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                cat2Tab === 'pickup_point'
                  ? 'bg-background text-primary shadow-sm font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Pickup Point ({cat2Stats.pickupQueue})</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectCat2Tab('self_dispatch')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 sm:px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                cat2Tab === 'self_dispatch'
                  ? 'bg-background text-primary shadow-sm font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Truck className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Self Dispatch ({cat2Stats.selfDispatchQueue})</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectCat2Tab('all')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 sm:px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                cat2Tab === 'all'
                  ? 'bg-background text-primary shadow-sm font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">All ({cat2Stats.exited})</span>
            </button>
          </div>
        ) : (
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
        )}

        {/* Category 2 Table Context Subtitle */}
        {isCategory2 && (
          <div className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            {cat2Tab === 'pickup_point' && (
              <span>
                <strong className="text-foreground">Pickup Point Table:</strong> Buyer orders where{' '}
                <strong>Pickup point</strong> was chosen. Dispatching changes status to{' '}
                <strong className="text-foreground">Dispatched to Pata-Parcel</strong> and moves them to the{' '}
                <strong className="text-foreground">All</strong> table.
              </span>
            )}
            {cat2Tab === 'self_dispatch' && (
              <span>
                <strong className="text-foreground">Self Dispatch Table:</strong> Buyer orders for all other SACCOs and couriers. Dispatching records{' '}
                <strong className="text-foreground">Dispatched to &#123;SACCO&#125;</strong>, sets status to{' '}
                <strong className="text-foreground">Sent</strong> (no receipt scan required), and moves them to the{' '}
                <strong className="text-foreground">All</strong> table.
              </span>
            )}
            {cat2Tab === 'all' && (
              <span>
                <strong className="text-foreground">All Table:</strong> Completed dispatches exited from{' '}
                <strong>Self Dispatch</strong> (<strong className="text-foreground">Sent</strong>) and{' '}
                <strong>Pickup Point</strong> (<strong className="text-foreground">Dispatched to Pata-Parcel</strong>).
              </span>
            )}
          </div>
        )}

        {/* Quick KPI Stat Pills (Category 2 All Table) */}
        {isCategory2 && cat2Tab === 'all' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => setCat2AllFilter('all')}
              className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all cursor-pointer ${
                cat2AllFilter === 'all'
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-card border-border/80 text-foreground hover:bg-muted/40'
              }`}
            >
              <span className="text-base font-extrabold">{cat2Stats.exited}</span>
              <span className="text-[10px] font-medium leading-tight">All</span>
            </button>

            <button
              type="button"
              onClick={() => setCat2AllFilter('sent')}
              className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all cursor-pointer ${
                cat2AllFilter === 'sent'
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-card border-border/80 text-foreground hover:bg-muted/40'
              }`}
            >
              <span className="text-base font-extrabold">{cat2Stats.sent}</span>
              <span className="text-[10px] font-medium leading-tight flex items-center gap-0.5">
                <CheckCircle className="h-2.5 w-2.5" /> Sent (SACCOs)
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCat2AllFilter('dispatched_to_pap')}
              className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all cursor-pointer ${
                cat2AllFilter === 'dispatched_to_pap'
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-card border-border/80 text-foreground hover:bg-muted/40'
              }`}
            >
              <span className="text-base font-extrabold">{cat2Stats.dispatchedToPap}</span>
              <span className="text-[10px] font-medium leading-tight flex items-center gap-0.5">
                <Send className="h-2.5 w-2.5" /> Dispatched to Pata-Parcel
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCat2AllFilter('delivered')}
              className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all cursor-pointer ${
                cat2AllFilter === 'delivered'
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-card border-border/80 text-foreground hover:bg-muted/40'
              }`}
            >
              <span className="text-base font-extrabold">{cat2Stats.delivered}</span>
              <span className="text-[10px] font-medium leading-tight flex items-center gap-0.5">
                <CheckCircle className="h-2.5 w-2.5" /> Delivered
              </span>
            </button>
          </div>
        )}

        {/* Quick KPI Stat Pills (Category 1 Dispatched) */}
        {!isCategory2 && activeTab === 'dispatched' && (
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
              placeholder="Search by buyer, phone, town, SACCO..."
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

        {/* Bulk Selection & Dispatch Bar (Queue tabs) */}
        {isQueueTabActive && !parcelsLoading && filteredParcels.length > 0 && (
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
                  ? isCat2SelfDispatchBulk
                    ? `Dispatch Selected to SACCOs (${selectedPendingIds.length})`
                    : `Dispatch Selected to Pata-Parcel (${selectedPendingIds.length})`
                  : isCat2SelfDispatchBulk
                    ? `Dispatch All to SACCOs (${selectedPendingIds.length > 0 ? selectedPendingIds.length : filteredParcels.length})`
                    : `Dispatch All to Pata-Parcel (${selectedPendingIds.length > 0 ? selectedPendingIds.length : filteredParcels.length})`}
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
                : isCategory2
                  ? cat2Tab === 'pickup_point'
                    ? 'No Pickup Point parcels in queue'
                    : cat2Tab === 'self_dispatch'
                      ? 'No Self Dispatch parcels in queue'
                      : 'No completed dispatches in All yet'
                  : activeTab === 'pending'
                    ? 'No pending parcels'
                    : 'No dispatched parcels yet'}
            </h2>
            <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
              {searchQuery
                ? 'Try a different buyer name, phone number, SACCO, or destination.'
                : isCategory2
                  ? cat2Tab === 'pickup_point'
                    ? 'When buyers choose Pickup point, their parcels queue here for dispatch to Pata-Parcel.'
                    : cat2Tab === 'self_dispatch'
                      ? 'When buyers choose any other SACCO, their parcels queue here for you to self-dispatch.'
                      : 'Once parcels are marked Sent or Dispatched to Pata-Parcel, they exit here.'
                  : activeTab === 'pending'
                    ? 'Buyer orders awaiting payment verification and dispatch will appear here.'
                    : 'Finished your live sell show? Click "New Dispatch" to send packages to Pata Parcel!'}
            </p>
            {!searchQuery && ((!isCategory2 && activeTab === 'dispatched') || (isCategory2 && cat2Tab === 'all')) && (
              <Button
                onClick={() => setIsNewDialogOpen(true)}
                className="mt-4 font-bold bg-primary text-primary-foreground"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Dispatch First Parcel
              </Button>
            )}
            {!searchQuery && !isCategory2 && activeTab === 'pending' && stats.dispatched > 0 && (
              <Button
                variant="outline"
                onClick={() => handleSelectTab('dispatched')}
                className="mt-4 font-semibold"
              >
                View Dispatched ({stats.dispatched})
              </Button>
            )}
            {!searchQuery && isCategory2 && (cat2Tab === 'pickup_point' || cat2Tab === 'self_dispatch') && cat2Stats.exited > 0 && (
              <Button
                variant="outline"
                onClick={() => handleSelectCat2Tab('all')}
                className="mt-4 font-semibold"
              >
                View All Table ({cat2Stats.exited})
              </Button>
            )}
          </div>
        ) : viewMode === 'table' ? (
          <SellerDispatchesTable
            parcels={filteredParcels}
            onChanged={refetch}
            selectedIds={isQueueTabActive ? selectedPendingIds : undefined}
            onToggleSelect={isQueueTabActive ? handleToggleSelectPending : undefined}
            onToggleSelectAll={isQueueTabActive ? handleToggleSelectAllPending : undefined}
            sellerCategory={sellerCategory}
          />
        ) : (
          <div className="space-y-3">
            {filteredParcels.map((parcel) => (
              <ParcelCard
                key={parcel.id}
                parcel={parcel}
                onChanged={refetch}
                selected={isQueueTabActive ? selectedPendingIds.includes(parcel.id) : undefined}
                onToggleSelect={isQueueTabActive ? () => handleToggleSelectPending(parcel.id) : undefined}
                sellerCategory={sellerCategory}
              />
            ))}
          </div>
        )}

        {/* Bulk Dispatch Confirmation */}
        <AlertDialog open={bulkConfirmOpen} onOpenChange={(o) => { if (!o && !bulkDispatching) setBulkConfirmOpen(false); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {isCat2SelfDispatchBulk
                  ? bulkTargetParcels.length === 1 && bulkTargetParcels[0]
                    ? `Dispatch parcel to ${getSelfDispatchTargetName(bulkTargetParcels[0])}?`
                    : `Self-dispatch ${bulkTargetParcels.length} parcels to their SACCOs?`
                  : `Dispatch ${bulkTargetParcels.length} parcel${bulkTargetParcels.length === 1 ? '' : 's'} to Pata-Parcel?`}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {isCat2SelfDispatchBulk
                  ? bulkTargetParcels.length === 1 && bulkTargetParcels[0]
                    ? `This will record Dispatched to ${getSelfDispatchTargetName(bulkTargetParcels[0])}, change the status to Sent without requiring a receipt scan, and move the parcel to the All table.`
                    : `This will dispatch these ${bulkTargetParcels.length} orders to their chosen SACCOs, change their status to Sent without requiring receipt uploads, and move them to the All table.`
                  : `This will mark ${bulkTargetParcels.length === 1 ? 'this order' : `these ${bulkTargetParcels.length} orders`} as verified, set status to Dispatched to Pata-Parcel, and move ${bulkTargetParcels.length === 1 ? 'it' : 'them'} to ${isCategory2 ? 'the All table and ' : ''}the Pata-Parcel incoming queue.`}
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
