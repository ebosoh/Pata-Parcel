import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { AdminParcelControls } from '@/components/pap/AdminParcelControls';
import { TrackingProgressBar } from '@/components/seller/TrackingProgressBar';
import { TablePagination } from '@/components/shared/TablePagination';
import { usePagination } from '@/hooks/usePagination';
import { formatPhoneDisplay } from '@/lib/constants';
import {
  filterAndSortArrivalParcels,
  getArrivalSellerName,
  getArrivalSellerOptions,
  groupArrivalParcelsBySeller,
  type ArrivalSellerGroup,
  type ArrivalSortOption,
} from '@/lib/arrivalQueue';
import type { ParcelWithSeller } from '@/hooks/usePapOperations';
import {
  ArrowRight,
  ArrowUpDown,
  Calendar,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Inbox,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  Phone,
  Search,
  Store,
  Table2,
  X,
} from 'lucide-react';

interface AssistantArrivalQueueProps {
  parcels: ParcelWithSeller[];
  loading: boolean;
  onReceiveParcels: (parcelIds: string[]) => Promise<{ error: any }>;
  onRefetch: () => void;
  onOpenPendingPickup?: (() => void) | undefined;
  pendingPickupCount?: number | undefined;
}

function formatArrivalTimestamp(dateStr: string) {
  const date = new Date(dateStr);
  const now = new Date();
  const diffSec = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));

  let relative = 'Just now';
  if (diffSec >= 60 && diffSec < 3600) {
    relative = `${Math.floor(diffSec / 60)}m ago`;
  } else if (diffSec >= 3600 && diffSec < 86400) {
    relative = `${Math.floor(diffSec / 3600)}h ago`;
  } else if (diffSec >= 86400) {
    const days = Math.floor(diffSec / 86400);
    relative = days === 1 ? '1d ago' : `${days}d ago`;
  }

  const dateFormatted = date.toLocaleDateString('en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const timeFormatted = date.toLocaleTimeString('en-KE', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return {
    relative,
    dateFormatted,
    timeFormatted,
    full: `${dateFormatted}, ${timeFormatted}`,
  };
}

export function AssistantArrivalQueue({
  parcels,
  loading,
  onReceiveParcels,
  onRefetch,
  onOpenPendingPickup,
  pendingPickupCount = 0,
}: AssistantArrivalQueueProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sellerFilter, setSellerFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState<ArrivalSortOption>('date_desc');
  const [displayFormat, setDisplayFormat] = useState<'card' | 'table'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('pap_assistant_arrival_view_mode');
      if (saved === 'card' || saved === 'table') return saved;
    }
    return 'table';
  });
  const [cardGrouping, setCardGrouping] = useState<'by_seller' | 'flat'>('by_seller');
  const [collapsedSellers, setCollapsedSellers] = useState<Record<string, boolean>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [receiving, setReceiving] = useState(false);
  const [receiveSuccess, setReceiveSuccess] = useState<string | null>(null);

  const handleSetDisplayFormat = (mode: 'card' | 'table') => {
    setDisplayFormat(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('pap_assistant_arrival_view_mode', mode);
    }
  };

  const sellerOptions = useMemo(() => getArrivalSellerOptions(parcels), [parcels]);

  // Reset sellerFilter if selected seller no longer has parcels in Arrival Queue
  useEffect(() => {
    if (sellerFilter !== 'all' && !sellerOptions.some((s) => s.id === sellerFilter)) {
      setSellerFilter('all');
    }
  }, [sellerFilter, sellerOptions]);

  const filteredParcels = useMemo(
    () =>
      filterAndSortArrivalParcels(parcels, {
        searchQuery,
        sellerFilter,
        dateFilter,
        sortBy,
      }),
    [parcels, searchQuery, sellerFilter, dateFilter, sortBy],
  );

  const sellerGroups = useMemo(
    () => groupArrivalParcelsBySeller(filteredParcels, sortBy),
    [filteredParcels, sortBy],
  );

  const pagination = usePagination(filteredParcels);

  // Keep selectedIds valid against currently visible parcels
  useEffect(() => {
    const valid = new Set(filteredParcels.map((p) => p.id));
    setSelectedIds((prev) => prev.filter((id) => valid.has(id)));
  }, [filteredParcels]);

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleToggleSelectAll = () => {
    if (selectedIds.length === filteredParcels.length && filteredParcels.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredParcels.map((p) => p.id));
    }
  };

  const toggleDateHeaderSort = () => {
    setSortBy((prev) => (prev === 'date_desc' ? 'date_asc' : 'date_desc'));
  };

  const toggleSellerHeaderSort = () => {
    setSortBy((prev) => (prev === 'seller_asc' ? 'seller_desc' : 'seller_asc'));
  };

  const runReceive = async (ids: string[], label?: string) => {
    if (ids.length === 0) return;
    setReceiving(true);
    setReceiveSuccess(null);

    const { error } = await onReceiveParcels(ids);
    setReceiving(false);

    if (error) {
      toast.error(error?.message || 'Failed to receive parcels. Please try again.');
      return;
    }

    const msg =
      label ||
      (ids.length === 1
        ? '1 parcel received and moved to Pending Pick-up!'
        : `${ids.length} parcels received and moved to Pending Pick-up!`);

    toast.success(msg);
    setReceiveSuccess(msg);
    setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    setTimeout(() => setReceiveSuccess(null), 5000);
  };

  const handleReceiveSellerGroup = (group: ArrivalSellerGroup<ParcelWithSeller>) => {
    const ids = group.parcels.map((p) => p.id);
    void runReceive(
      ids,
      `Received ${ids.length} parcel${ids.length === 1 ? '' : 's'} from ${group.sellerName} into Pending Pick-up!`,
    );
  };

  const toggleSellerCollapse = (sellerKey: string) => {
    setCollapsedSellers((prev) => ({ ...prev, [sellerKey]: !prev[sellerKey] }));
  };

  const hasFilters = Boolean(searchQuery.trim() || sellerFilter !== 'all' || dateFilter);
  const allSelected =
    filteredParcels.length > 0 && selectedIds.length === filteredParcels.length;
  const someSelected = selectedIds.length > 0 && !allSelected;

  return (
    <div className="space-y-3">
      {/* Receive confirmation banner */}
      {receiveSuccess && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 font-semibold flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{receiveSuccess}</span>
          </div>
          {onOpenPendingPickup && (
            <button
              type="button"
              onClick={onOpenPendingPickup}
              className="inline-flex items-center gap-1 font-bold text-primary hover:underline cursor-pointer"
            >
              <span>View Pending Pick-up ({pendingPickupCount})</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Search, Seller & Date Filter, and Seller & Date Sort Controls */}
      <div className="bg-card p-3 rounded-xl border border-border/80 shadow-xs space-y-3">
        {/* Row 1: Search, Seller Filter, Date Filter */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search Seller, Buyer, Ref #, Date..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-8 h-9 text-xs"
              aria-label="Search arrival queue"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Select value={sellerFilter} onValueChange={setSellerFilter}>
            <SelectTrigger className="h-9 text-xs" aria-label="Filter arrival queue by seller">
              <div className="flex items-center gap-1.5 truncate">
                <Store className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="truncate">
                  {sellerFilter === 'all'
                    ? `All Sellers (${sellerOptions.length})`
                    : sellerOptions.find((s) => s.id === sellerFilter)?.name || 'Filter by Seller'}
                </span>
              </div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                All Sellers ({parcels.length} parcel{parcels.length === 1 ? '' : 's'})
              </SelectItem>
              {sellerOptions.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name} ({s.count} parcel{s.count === 1 ? '' : 's'})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex items-center gap-1.5 bg-background border border-input rounded-md px-2.5 h-9 text-xs">
            <Calendar className="h-3.5 w-3.5 text-primary shrink-0" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="bg-transparent text-xs text-foreground focus:outline-none flex-1 cursor-pointer"
              aria-label="Filter arrival queue by date"
              title="Filter by arrival date"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="text-xs text-muted-foreground hover:text-foreground font-semibold px-1 cursor-pointer"
                title="Clear date filter"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Sort by Date / Sort by Seller + View Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/40 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1 shrink-0">
              <ArrowUpDown className="h-3.5 w-3.5 text-primary" /> Sort by:
            </span>
            <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted/60 p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => setSortBy('date_desc')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  sortBy === 'date_desc'
                    ? 'bg-primary text-primary-foreground shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Newest Date
              </button>
              <button
                type="button"
                onClick={() => setSortBy('date_asc')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  sortBy === 'date_asc'
                    ? 'bg-primary text-primary-foreground shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Oldest Date
              </button>
              <button
                type="button"
                onClick={() => setSortBy('seller_asc')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  sortBy === 'seller_asc'
                    ? 'bg-primary text-primary-foreground shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Seller A–Z
              </button>
              <button
                type="button"
                onClick={() => setSortBy('seller_desc')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  sortBy === 'seller_desc'
                    ? 'bg-primary text-primary-foreground shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Seller Z–A
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-border bg-muted/60 p-0.5">
              <button
                type="button"
                onClick={() => handleSetDisplayFormat('table')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  displayFormat === 'table'
                    ? 'bg-primary text-primary-foreground shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                title="Table view"
              >
                <Table2 className="h-3 w-3" /> Table
              </button>
              <button
                type="button"
                onClick={() => handleSetDisplayFormat('card')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  displayFormat === 'card'
                    ? 'bg-primary text-primary-foreground shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                title="Card view"
              >
                <LayoutGrid className="h-3 w-3" /> Cards
              </button>
            </div>

            {displayFormat === 'card' && (
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setCardGrouping('by_seller')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                    cardGrouping === 'by_seller'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Layers className="h-2.5 w-2.5" /> By Seller
                </button>
                <button
                  type="button"
                  onClick={() => setCardGrouping('flat')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                    cardGrouping === 'flat'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <List className="h-2.5 w-2.5" /> Flat List
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bulk Selection & Receive Bar */}
      {!loading && filteredParcels.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-card p-2.5 rounded-xl border border-border/80">
          <div className="flex items-center gap-2">
            <Checkbox
              id="arrival-select-all"
              checked={allSelected ? true : someSelected ? 'indeterminate' : false}
              onCheckedChange={handleToggleSelectAll}
            />
            <label htmlFor="arrival-select-all" className="text-xs font-semibold cursor-pointer">
              {selectedIds.length > 0
                ? `${selectedIds.length} of ${filteredParcels.length} Selected`
                : `Select All (${filteredParcels.length})`}
            </label>
          </div>

          <div className="flex items-center gap-2">
            {selectedIds.length > 0 && (
              <Button
                size="sm"
                onClick={() => void runReceive(selectedIds)}
                disabled={receiving}
                className="h-8 font-bold bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 text-xs flex items-center gap-1.5 cursor-pointer"
              >
                {receiving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCheck className="h-3.5 w-3.5" />
                )}
                <span>Receive Selected ({selectedIds.length})</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Queue Body */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-xl bg-muted/40 animate-pulse" />
          ))}
        </div>
      ) : filteredParcels.length === 0 ? (
        <div className="text-center py-12 px-4 rounded-2xl border border-dashed border-border bg-card/50">
          <Inbox className="h-12 w-12 mx-auto text-muted-foreground/60 mb-3" />
          <h2 className="font-semibold text-foreground text-sm">
            {hasFilters ? 'No matching parcels in The Arrival Queue' : 'No parcels waiting to be received'}
          </h2>
          <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
            {hasFilters
              ? 'No arriving parcels match your current search, seller, or date filter.'
              : 'When sellers dispatch parcels to the PAP hub, they will arrive here first to be received before joining Pending Pick-up.'}
          </p>
          {hasFilters && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setSellerFilter('all');
                setDateFilter('');
              }}
              className="mt-3 text-xs"
            >
              Clear Filters
            </Button>
          )}
        </div>
      ) : displayFormat === 'table' ? (
        <div className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-xs">
          <div className="bg-muted/40 px-3 py-2 border-b border-border flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <div className="flex items-center gap-2">
              <Inbox className="h-3.5 w-3.5 text-primary" />
              <span>
                The Arrival Queue — {filteredParcels.length} parcel
                {filteredParcels.length === 1 ? '' : 's'} waiting
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <Table className="text-xs">
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="w-10 px-3 text-center">
                    <Checkbox
                      checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                      onCheckedChange={handleToggleSelectAll}
                      aria-label="Select all arriving parcels"
                    />
                  </TableHead>
                  <TableHead className="font-bold text-foreground">Ref #</TableHead>
                  <TableHead className="font-bold text-foreground">
                    <button
                      type="button"
                      onClick={toggleSellerHeaderSort}
                      className="inline-flex items-center gap-1 font-bold text-foreground hover:text-primary transition-colors cursor-pointer"
                      title="Sort by Seller name"
                    >
                      <span>Seller</span>
                      {sortBy === 'seller_asc' ? (
                        <ChevronUp className="h-3.5 w-3.5 text-primary" />
                      ) : sortBy === 'seller_desc' ? (
                        <ChevronDown className="h-3.5 w-3.5 text-primary" />
                      ) : (
                        <ArrowUpDown className="h-3 w-3 text-muted-foreground" />
                      )}
                    </button>
                  </TableHead>
                  <TableHead className="font-bold text-foreground">Buyer</TableHead>
                  <TableHead className="font-bold text-foreground">
                    <button
                      type="button"
                      onClick={toggleDateHeaderSort}
                      className="inline-flex items-center gap-1 font-bold text-foreground hover:text-primary transition-colors cursor-pointer"
                      title="Sort by Arrival Date"
                    >
                      <span>Arrival Date</span>
                      {sortBy === 'date_asc' ? (
                        <ChevronUp className="h-3.5 w-3.5 text-primary" />
                      ) : sortBy === 'date_desc' ? (
                        <ChevronDown className="h-3.5 w-3.5 text-primary" />
                      ) : (
                        <ArrowUpDown className="h-3 w-3 text-muted-foreground" />
                      )}
                    </button>
                  </TableHead>
                  <TableHead className="font-bold text-foreground text-right pr-4">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border/60">
                {pagination.paginatedItems.map((parcel) => {
                  const isSelected = selectedIds.includes(parcel.id);
                  const arrival = formatArrivalTimestamp(parcel.created_at);
                  const sellerName = getArrivalSellerName(parcel);

                  return (
                    <TableRow
                      key={parcel.id}
                      className={`transition-colors hover:bg-muted/30 ${
                        isSelected ? 'bg-secondary/10' : ''
                      }`}
                    >
                      <TableCell className="w-10 px-3 text-center">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => handleToggleSelect(parcel.id)}
                          aria-label={`Select parcel ${parcel.reference_number}`}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <span className="font-mono font-bold text-primary text-xs block">
                          {parcel.reference_number || 'PAP-PENDING'}
                        </span>
                        <Badge
                          variant="outline"
                          className="mt-0.5 text-[9px] px-1.5 py-0 h-4 border-red-300 text-red-700 dark:border-red-800 dark:text-red-300"
                        >
                          Awaiting Receipt
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[160px]">
                        <div className="flex items-center gap-1 font-semibold text-foreground truncate">
                          <Store className="h-3 w-3 text-primary shrink-0" />
                          <span className="truncate">{sellerName}</span>
                        </div>
                        {parcel.seller?.phone && (
                          <p className="text-[11px] text-muted-foreground font-mono">
                            {formatPhoneDisplay(parcel.seller.phone)}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[160px]">
                        <p className="font-semibold text-foreground truncate">
                          {parcel.buyer_name}
                        </p>
                        <p className="text-[11px] text-muted-foreground font-mono">
                          {formatPhoneDisplay(parcel.buyer_phone)}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <p className="font-medium text-foreground">{arrival.full}</p>
                        <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Clock className="h-2.5 w-2.5" /> {arrival.relative}
                        </p>
                      </TableCell>
                      <TableCell className="text-right pr-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          <AdminParcelControls parcel={parcel} onChanged={onRefetch} compact />
                          <Button
                            size="sm"
                            onClick={() => void runReceive([parcel.id])}
                            disabled={receiving}
                            className="h-7 px-2.5 font-bold text-[11px] bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-1 cursor-pointer"
                            title="Receive parcel into Pending Pick-up"
                          >
                            {receiving ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <CheckCheck className="h-3 w-3" />
                            )}
                            <span>Receive</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <TablePagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            totalItems={pagination.totalItems}
            totalPages={pagination.totalPages}
            startItem={pagination.startItem}
            endItem={pagination.endItem}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </div>
      ) : cardGrouping === 'by_seller' ? (
        <div className="space-y-4">
          {sellerGroups.map((group) => {
            const isCollapsed = Boolean(collapsedSellers[group.sellerKey]);
            const latestArrival = formatArrivalTimestamp(
              new Date(group.latestArrival).toISOString(),
            );

            return (
              <Card
                key={group.sellerKey}
                className="overflow-hidden border border-border shadow-xs"
              >
                <div className="bg-muted/40 p-3 sm:p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-primary text-secondary flex items-center justify-center font-bold text-base shrink-0 shadow-xs">
                      <Store className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-sm text-foreground truncate">
                          {group.sellerName}
                        </h3>
                        {group.ownerName && group.ownerName !== group.sellerName && (
                          <span className="text-[11px] text-muted-foreground">
                            ({group.ownerName})
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5 flex-wrap">
                        {group.phone && (
                          <a
                            href={`tel:${group.phone}`}
                            className="text-primary hover:underline text-[11px] flex items-center gap-1 font-medium"
                          >
                            <Phone className="h-3 w-3" /> {formatPhoneDisplay(group.phone)}
                          </a>
                        )}
                        <span className="flex items-center gap-1 text-[11px] text-primary font-semibold">
                          <Clock className="h-3 w-3" /> Latest: {latestArrival.relative} (
                          {latestArrival.dateFormatted})
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 ml-auto">
                    <Badge variant="secondary" className="font-semibold text-xs">
                      {group.parcels.length} parcel{group.parcels.length === 1 ? '' : 's'}
                    </Badge>
                    <Button
                      size="sm"
                      onClick={() => handleReceiveSellerGroup(group)}
                      disabled={receiving}
                      className="h-8 text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer shadow-xs"
                    >
                      {receiving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                      ) : (
                        <CheckCheck className="h-3.5 w-3.5 mr-1" />
                      )}
                      Receive All ({group.parcels.length})
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => toggleSellerCollapse(group.sellerKey)}
                      className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer"
                      aria-label={isCollapsed ? 'Expand seller group' : 'Collapse seller group'}
                    >
                      {isCollapsed ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronUp className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="p-3 sm:p-4 space-y-3 bg-card/60 divide-y divide-border/60">
                    {group.parcels.map((parcel) => {
                      const isSelected = selectedIds.includes(parcel.id);
                      const arrival = formatArrivalTimestamp(parcel.created_at);

                      return (
                        <div
                          key={parcel.id}
                          className={`pt-3 first:pt-0 rounded-lg p-2.5 transition-colors ${
                            isSelected
                              ? 'bg-secondary/10 border border-primary/30'
                              : 'hover:bg-muted/30'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Checkbox
                                checked={isSelected}
                                onCheckedChange={() => handleToggleSelect(parcel.id)}
                              />
                              <span className="font-mono text-xs font-bold text-primary">
                                {parcel.reference_number || 'PAP-PENDING'}
                              </span>
                            </div>
                            <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                              <Clock className="h-3 w-3 text-primary" />
                              {arrival.full} ({arrival.relative})
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-xs mt-2">
                            <div>
                              <span className="text-[10px] text-muted-foreground block">
                                Buyer:
                              </span>
                              <p className="font-semibold text-foreground truncate">
                                {parcel.buyer_name}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {formatPhoneDisplay(parcel.buyer_phone)}
                              </p>
                            </div>
                            <div>
                              <span className="text-[10px] text-muted-foreground block">
                                Destination:
                              </span>
                              <p className="font-semibold text-primary flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 shrink-0" />
                                {parcel.destination}
                              </p>
                            </div>
                          </div>

                          <div className="pt-2 mt-2 border-t border-border/50 flex items-center justify-end gap-2">
                            <AdminParcelControls parcel={parcel} onChanged={onRefetch} />
                            <Button
                              size="sm"
                              onClick={() => void runReceive([parcel.id])}
                              disabled={receiving}
                              className="h-8 font-bold text-xs bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-1.5 cursor-pointer"
                            >
                              {receiving ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCheck className="h-3.5 w-3.5" />
                              )}
                              <span>Receive Parcel</span>
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {pagination.paginatedItems.map((parcel) => {
            const isSelected = selectedIds.includes(parcel.id);
            const arrival = formatArrivalTimestamp(parcel.created_at);
            const sellerName = getArrivalSellerName(parcel);

            return (
              <Card
                key={parcel.id}
                className={`p-4 border bg-card space-y-3 shadow-sm ${
                  isSelected ? 'border-primary bg-secondary/5' : 'border-border/80'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => handleToggleSelect(parcel.id)}
                    />
                    <span className="font-mono text-xs font-bold text-primary">
                      {parcel.reference_number || 'PAP-PARCEL'}
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Clock className="h-3 w-3 text-primary" />
                    {arrival.full} ({arrival.relative})
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Seller:</span>
                    <p className="font-semibold text-foreground flex items-center gap-1 truncate">
                      <Store className="h-3 w-3 text-primary shrink-0" />
                      <span className="truncate">{sellerName}</span>
                    </p>
                    {parcel.seller?.phone && (
                      <p className="text-[11px] text-muted-foreground">
                        {formatPhoneDisplay(parcel.seller.phone)}
                      </p>
                    )}
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Buyer:</span>
                    <p className="font-semibold text-foreground truncate">
                      {parcel.buyer_name}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatPhoneDisplay(parcel.buyer_phone)}
                    </p>
                  </div>
                </div>

                <TrackingProgressBar status={parcel.tracking_status} compact />

                <div className="pt-1 flex flex-wrap justify-end gap-2 border-t border-border/50">
                  <AdminParcelControls parcel={parcel} onChanged={onRefetch} />
                  <Button
                    size="sm"
                    onClick={() => void runReceive([parcel.id])}
                    disabled={receiving}
                    className="h-8 font-bold text-xs bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-1.5 cursor-pointer"
                  >
                    {receiving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCheck className="h-3.5 w-3.5" />
                    )}
                    <span>Receive Parcel</span>
                  </Button>
                </div>
              </Card>
            );
          })}

          <div className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-xs">
            <TablePagination
              page={pagination.page}
              pageSize={pagination.pageSize}
              totalItems={pagination.totalItems}
              totalPages={pagination.totalPages}
              startItem={pagination.startItem}
              endItem={pagination.endItem}
              onPageChange={pagination.setPage}
              onPageSizeChange={pagination.setPageSize}
            />
          </div>
        </div>
      )}
    </div>
  );
}
