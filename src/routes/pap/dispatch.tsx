import { AdminParcelControls } from '@/components/pap/AdminParcelControls';
import { AssistantArrivalQueue } from '@/components/pap/AssistantArrivalQueue';
import {
  INTERNAL_PICKUP_LATE_FEE,
  buildInternalPickupWhatsAppMessage,
  internalPickupTotalDue,
  internalPickupReference,
} from '@/lib/internalPickup';
import {
  isArrivalQueueParcel,
  isHubPickupParcel,
  isReceivedHubPickupParcel,
} from '@/lib/arrivalQueue';
import { PapDispatchTable } from '@/components/pap/PapDispatchTable';
import { StorageImage } from '@/components/shared/StorageImage';
import { WhatsAppLink } from '@/components/shared/WhatsAppLink';
import { TablePagination } from '@/components/shared/TablePagination';
import { usePagination } from '@/hooks/usePagination';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { openReceiptInWhatsApp } from '@/lib/shareReceiptWhatsApp';
import { useState, useMemo, useEffect } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { AppShell } from '@/components/layout/AppShell';
import { ReceiptScanner } from '@/components/shared/ReceiptScanner';
import { useAuth } from '@/hooks/useAuth';
import { usePapOperations, type PapDispatchType, type DispatchOptions } from '@/hooks/usePapOperations';
import { getDispatchDrivers } from '@/lib/drivers';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle,
} from '@/components/ui/dialog';
import { TrackingProgressBar } from '@/components/seller/TrackingProgressBar';
import { DispatchForm } from '@/components/seller/DispatchForm';
import { DispatchPrintModal } from '@/components/seller/DispatchPrintModal';
import { 
  Truck, 
  Search, 
  Package, 
  MapPin, 
  Phone, 
  Clock, 
  CheckCircle, 
  RefreshCw, 
  Send, 
  Loader2, 
  Camera, 
  FileText,
  AlertCircle,
  MessageCircle,
  LayoutGrid,
  Table2,
  Plus,
  Printer,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Calendar,
  ArrowLeft,
  Inbox,
} from 'lucide-react';
import { formatPhoneDisplay } from '@/lib/constants';

const SENT_TO_BUYER_KEY = 'pap:receipts-sent-to-buyer';

export const Route = createFileRoute('/pap/dispatch')({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    tab?: 'arrival' | 'transit' | 'sorting' | 'internal' | undefined;
    status?: 'pending' | 'completed' | 'all' | undefined;
  } => ({
    tab:
      s['tab'] === 'arrival' ||
      s['tab'] === 'transit' ||
      s['tab'] === 'sorting' ||
      s['tab'] === 'internal'
        ? s['tab']
        : undefined,
    status:
      s['status'] === 'pending' || s['status'] === 'completed' || s['status'] === 'all'
        ? s['status']
        : undefined,
  }),
  head: () => ({
    meta: [
      { title: 'Sorting & Dispatch — Pata Parcel Operations Hub' },
      { name: 'description', content: 'Sort parcels and hand them to PSV, Pick-up Mtaani and door-to-door couriers.' },
      { property: 'og:title', content: 'Sorting & Dispatch — Pata Parcel Operations Hub' },
      { property: 'og:description', content: 'Sort parcels and hand them to PSV, Pick-up Mtaani and door-to-door couriers.' },
      { property: 'og:type', content: 'website' },
      { property: 'og:url', content: 'https://www.pata-parcel.com/pap/dispatch' },
      { name: 'twitter:card', content: 'summary' },
    ],
    links: [{ rel: 'canonical', href: 'https://www.pata-parcel.com/pap/dispatch' }],
  }),
  component: PapDispatchPage,
});

function getStayInfo(createdAt: string) {
  const now = new Date();
  const diffMs = Math.max(0, now.getTime() - new Date(createdAt).getTime());
  const totalHours = diffMs / (1000 * 60 * 60);
  const days = Math.floor(totalHours / 24);
  const hours = Math.floor(totalHours % 24);
  const stayLabel = days > 0 ? `${days}d ${hours}h` : `${hours}h`;
  const totalDue = internalPickupTotalDue(createdAt, now);
  const isLate = totalDue >= INTERNAL_PICKUP_LATE_FEE;
  return { stayLabel, totalDue, days, isLate };
}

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

export function PapDispatchPage() {
  const { user, profile, isAuthenticated, loading: authLoading, isAdmin } = useAuth();
  const navigate = useNavigate();
  const isAssistant = profile?.role === 'assistant_staff';

  const {
    parcels,
    destinations,
    loading,
    error,
    receiveParcels,
    dispatchParcel,
    dispatchParcels,
    deliverParcel,
    reversePickup,
    batchReversePickup,
    uploadReceipt,
    receiptsByParcel,
    refetch,
    createParcel,
  } = usePapOperations(user?.id);

  // Modal states for New Dispatch and Offline Sorting/Print Manifest
  const [isNewDialogOpen, setIsNewDialogOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  // Tabs: 'arrival' (Arrival Queue) vs 'sorting' (Ready to Dispatch) vs 'transit' (On Transit) vs 'internal' (Internal Pick-up)
  const [activeTab, setActiveTab] = useState<'arrival' | 'sorting' | 'transit' | 'internal'>('sorting');
  // Sub-filter for Internal Pick-up: 'pending' | 'completed' | 'all'
  const [internalStatusFilter, setInternalStatusFilter] = useState<'all' | 'pending' | 'completed'>('pending');
  const { tab: tabParam, status: statusParam } = Route.useSearch();
  useEffect(() => {
    if (isAssistant) {
      if (tabParam === 'arrival') {
        setActiveTab('arrival');
      } else if (tabParam === 'internal') {
        setActiveTab('internal');
        if (statusParam) {
          setInternalStatusFilter(statusParam);
        }
      } else if (activeTab !== 'arrival' && activeTab !== 'internal') {
        setActiveTab('internal');
      }
    } else if (tabParam) {
      if ((tabParam === 'internal' || tabParam === 'arrival') && !isAdmin) {
        setActiveTab('sorting');
      } else {
        setActiveTab(tabParam);
      }
    } else if (!isAdmin && (activeTab === 'internal' || activeTab === 'arrival')) {
      setActiveTab('sorting');
    }
  }, [isAssistant, isAdmin, tabParam, statusParam, activeTab]);

  const handleSelectAssistantQueue = (
    target: 'arrival' | 'pending' | 'completed' | 'all',
  ) => {
    if (target === 'arrival') {
      setActiveTab('arrival');
      void navigate({
        to: '/pap/dispatch',
        search: { tab: 'arrival' },
        replace: true,
      });
      return;
    }
    setActiveTab('internal');
    setInternalStatusFilter(target);
    void navigate({
      to: '/pap/dispatch',
      search: { tab: 'internal', status: target },
      replace: true,
    });
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [dateSort, setDateSort] = useState<'newest' | 'oldest'>('newest');
  const [dateFilter, setDateFilter] = useState('');
  const [viewMode, setViewMode] = useState<'card' | 'table'>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('pap_dispatch_view_mode') as 'card' | 'table') || 'card';
    }
    return 'card';
  });

  const handleSetViewMode = (mode: 'card' | 'table') => {
    setViewMode(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('pap_dispatch_view_mode', mode);
    }
  };

  // Dispatch Modal state
  const [selectedParcel, setSelectedParcel] = useState<any | null>(null);
  const [bulkDispatchParcels, setBulkDispatchParcels] = useState<any[]>([]);
  const [selectedSortingIds, setSelectedSortingIds] = useState<string[]>([]);
  const [dispatchType, setDispatchType] = useState<PapDispatchType>('psv_official');
  const [saccoName, setSaccoName] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [pickupStation, setPickupStation] = useState('');
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');

  // Saved drivers for lookup/autocomplete
  const [savedDrivers, setSavedDrivers] = useState<Array<{ id: string; driver_name: string; driver_phone: string; vehicle_plate: string; sacco_name?: string | null }>>([]);

  // Fetch recent drivers for reuse
  useEffect(() => {
    async function loadSavedDrivers() {
      try {
        const data = await getDispatchDrivers();
        if (data && data.length > 0) {
          // De-duplicate by phone or plate
          const seen = new Set<string>();
          const unique: typeof data = [];
          for (const d of data) {
            const key = `${d.driver_phone}_${d.vehicle_plate}`.toLowerCase();
            if (!seen.has(key)) {
              seen.add(key);
              unique.push(d);
            }
          }
          setSavedDrivers(unique);
        }
      } catch (err) {
        console.warn('Could not load saved drivers:', err);
      }
    }
    loadSavedDrivers();
  }, []);

  // Receipt Modal state (after dispatch)
  const [receiptModalParcel, setReceiptModalParcel] = useState<any | null>(null);
  const [sentToBuyerIds, setSentToBuyerIds] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SENT_TO_BUYER_KEY);
      if (saved) setSentToBuyerIds(JSON.parse(saved) as Record<string, boolean>);
    } catch {
      // Nothing remembered on this device.
    }
  }, []);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  // Parcels whose delivery was just confirmed — their button is hidden at once
  const [deliveredIds, setDeliveredIds] = useState<Record<string, boolean>>({});
  const [deliveryError, setDeliveryError] = useState<string | null>(null);

  // Auth guard
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate({ to: '/login' as any });
    }
  }, [authLoading, isAuthenticated, navigate]);

  // Arriving hub pick-up parcels waiting to be received before joining Pending Pick-up
  const arrivalParcels = useMemo(() => {
    return parcels.filter(p => isArrivalQueueParcel(p) && !deliveredIds[p.id]);
  }, [parcels, deliveredIds]);

  // Received Internal Pick-up parcels (staff-created dispatches or received hub pick-ups)
  const internalParcels = useMemo(() => {
    return parcels.filter(p => isReceivedHubPickupParcel(p));
  }, [parcels]);

  const pendingInternalCount = useMemo(() => {
    return internalParcels.filter(p => !deliveredIds[p.id] && p.tracking_status !== 'delivered').length;
  }, [internalParcels, deliveredIds]);

  const completedInternalCount = useMemo(() => {
    return internalParcels.filter(p => deliveredIds[p.id] || p.tracking_status === 'delivered').length;
  }, [internalParcels, deliveredIds]);

  const filteredInternalParcels = useMemo(() => {
    if (internalStatusFilter === 'pending') {
      return internalParcels.filter(p => !deliveredIds[p.id] && p.tracking_status !== 'delivered');
    }
    if (internalStatusFilter === 'completed') {
      return internalParcels.filter(p => deliveredIds[p.id] || p.tracking_status === 'delivered');
    }
    return internalParcels;
  }, [internalParcels, internalStatusFilter, deliveredIds]);

  // Sorting parcels (Ready to Dispatch - external sellers)
  const sortingParcels = useMemo(() => {
    return parcels.filter(
      p => p.tracking_status === 'sorting' && !isHubPickupParcel(p)
    );
  }, [parcels]);

  // On Transit parcels
  const transitParcels = useMemo(() => {
    return parcels.filter(
      p => p.tracking_status === 'on_transit' && !isHubPickupParcel(p)
    );
  }, [parcels]);

  // Receipt already shared for the parcel open in the receipt modal, if any
  const receiptModalExisting = receiptModalParcel
    ? receiptsByParcel[receiptModalParcel.id]
    : undefined;

  // Always fill the SACCO name from the SACCO the seller selected on the dispatch
  // form; clear it when the seller left it blank so no stale name carries over.
  useEffect(() => {
    setSaccoName(selectedParcel?.psv_sacco ?? '');
  }, [selectedParcel]);

  const displayList = useMemo(() => {
    const list = isAssistant
      ? filteredInternalParcels
      : activeTab === 'sorting'
        ? sortingParcels
        : activeTab === 'transit'
          ? transitParcels
          : filteredInternalParcels;

    let result = list;
    if (dateFilter) {
      result = result.filter(p => matchesDate(p.created_at, dateFilter));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(p => {
        const matchBuyer = p.buyer_name?.toLowerCase().includes(q);
        const matchBuyerPhone = p.buyer_phone?.includes(q);
        const matchDest = p.destination?.toLowerCase().includes(q);
        const matchRef = p.reference_number?.toLowerCase().includes(q) ||
          (activeTab === 'internal' && internalPickupReference(p.reference_number, p.seller?.business_name, p.custom_seller_name).toLowerCase().includes(q));
        const matchSeller = p.seller?.business_name?.toLowerCase().includes(q);
        return matchBuyer || matchBuyerPhone || matchDest || matchRef || matchSeller;
      });
    }

    const effectiveSort = isAssistant ? 'newest' : dateSort;
    return [...result].sort((a, b) => {
      const timeA = new Date(a.created_at).getTime();
      const timeB = new Date(b.created_at).getTime();
      return effectiveSort === 'newest' ? timeB - timeA : timeA - timeB;
    });
  }, [isAssistant, activeTab, sortingParcels, transitParcels, filteredInternalParcels, searchQuery, dateSort, dateFilter]);

  const internalPagination = usePagination(displayList);

  // Keep selectedSortingIds in sync with visible sorting parcels
  useEffect(() => {
    if (activeTab !== 'sorting') {
      setSelectedSortingIds([]);
      return;
    }
    const validIds = new Set(displayList.map((p) => p.id));
    setSelectedSortingIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [activeTab, displayList]);

  const handleToggleSelectSorting = (id: string) => {
    setSelectedSortingIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllSorting = () => {
    if (selectedSortingIds.length === displayList.length && displayList.length > 0) {
      setSelectedSortingIds([]);
    } else {
      setSelectedSortingIds(displayList.map((p) => p.id));
    }
  };

  const handleOpenBulkDispatch = () => {
    if (displayList.length === 0) return;
    const targets =
      selectedSortingIds.length > 0
        ? displayList.filter((p) => selectedSortingIds.includes(p.id))
        : displayList;
    if (targets.length === 0) return;

    const first = targets[0];
    if (!first) return;
    if (first.sending_method === 'psv') setDispatchType('psv_official');
    else if (first.sending_method === 'psv_driver') setDispatchType('psv_unofficial');
    else if (first.sending_method === 'pickup_mtaani') setDispatchType('pickup_mtaani');
    else if (first.sending_method === 'door_to_door') setDispatchType('door_to_door');
    else setDispatchType('pata_parcel');

    const saccos = new Set(targets.map((p) => p.psv_sacco).filter(Boolean));
    setSaccoName(saccos.size === 1 ? (Array.from(saccos)[0] as string) : first.psv_sacco ?? '');
    setSelectedParcel(null);
    setBulkDispatchParcels(targets);
  };

  // Handle Dispatch submission
  const handleConfirmDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const isBulk = bulkDispatchParcels.length > 0;
    if (!selectedParcel && !isBulk) return;
    setSubmitting(true);
    setFeedback(null);

    const options: DispatchOptions = {
      dispatchType,
      saccoName: dispatchType === 'psv_official' ? saccoName : undefined,
      driverName: dispatchType === 'psv_unofficial' ? driverName : undefined,
      driverPhone: dispatchType === 'psv_unofficial' ? driverPhone : undefined,
      vehiclePlate: dispatchType === 'psv_unofficial' ? vehiclePlate : undefined,
      pickupStation: (dispatchType === 'pickup_mtaani' || dispatchType === 'pata_parcel') ? pickupStation : undefined,
      riderName: dispatchType === 'door_to_door' ? riderName : undefined,
      riderPhone: dispatchType === 'door_to_door' ? riderPhone : undefined,
      notes: dispatchNotes.trim() || undefined,
    };

    if (isBulk) {
      const targetIds = bulkDispatchParcels.map((p) => p.id);
      const { error: dErr } = await dispatchParcels(targetIds, options);
      setSubmitting(false);

      if (!dErr) {
        const dispatchedList = bulkDispatchParcels;
        setBulkDispatchParcels([]);
        setSelectedSortingIds([]);

        if (dispatchedList.length === 1 && (dispatchType === 'psv_official' || dispatchType === 'pickup_mtaani')) {
          setReceiptModalParcel(dispatchedList[0]);
        } else if (dispatchType === 'psv_unofficial') {
          const msg = `${dispatchedList.length} parcel(s) handed to driver and marked as Delivered!`;
          toast.success(msg);
          setFeedback(msg);
          setTimeout(() => setFeedback(null), 4000);
        } else if (dispatchType === 'psv_official' || dispatchType === 'pickup_mtaani') {
          const msg = `${dispatchedList.length} parcel(s) dispatched on transit! Upload receipts from On Transit or Receipts.`;
          toast.success(msg);
          setFeedback(msg);
          setTimeout(() => setFeedback(null), 5000);
        } else {
          const msg = `${dispatchedList.length} parcel(s) dispatched on transit!`;
          toast.success(msg);
          setFeedback(msg);
          setTimeout(() => setFeedback(null), 3000);
        }
      }
      return;
    }

    const { error: dErr } = await dispatchParcel(selectedParcel.id, options);
    setSubmitting(false);

    if (!dErr) {
      const dispatchedP = selectedParcel;
      setSelectedParcel(null);

      // If method issues a receipt, prompt receipt upload modal
      if (dispatchType === 'psv_official' || dispatchType === 'pickup_mtaani') {
        setReceiptModalParcel(dispatchedP);
      } else if (dispatchType === 'psv_unofficial') {
        setFeedback(`Parcel ${dispatchedP.reference_number || ''} handed to driver and marked as Delivered! Driver details saved.`);
        setTimeout(() => setFeedback(null), 4000);
      } else {
        setFeedback(`Parcel ${dispatchedP.reference_number || ''} dispatched on transit!`);
        setTimeout(() => setFeedback(null), 3000);
      }
    }
  };

  // Share Receipt: with a receipt on file, open WhatsApp on the buyer's chat with
  // the receipt ready for staff to send; with none yet, go and scan it first.
  const receiptSentToBuyer = (parcelId: string) =>
    !!sentToBuyerIds[parcelId] || !!receiptsByParcel[parcelId]?.shared_with_buyer_at;

  const handleShareReceipt = async (parcel: any) => {
    const receipt = receiptsByParcel[parcel.id];
    if (!receipt) {
      navigate({ to: '/pap/receipts', search: { code: parcel.reference_number || '' } });
      return;
    }
    const result = await openReceiptInWhatsApp({
      receiptImageUrl: receipt.receipt_image_url,
      referenceNumber: parcel.reference_number || '',
      buyerName: parcel.buyer_name,
      buyerPhone: parcel.buyer_phone,
      destination: parcel.destination,
      saco: parcel.psv_sacco ?? null,
    });
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    // Remembered on this device only: recording it in the database would also
    // mark the parcel delivered, which staff confirm separately.
    setSentToBuyerIds(prev => {
      const next = { ...prev, [parcel.id]: true };
      try {
        window.localStorage.setItem(SENT_TO_BUYER_KEY, JSON.stringify(next));
      } catch {
        // Storage unavailable: the button still updates for this visit.
      }
      return next;
    });
  };

  // Handle immediate receipt upload
  const handleUploadReceiptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptModalParcel || !receiptFile) return;

    setUploadingReceipt(true);
    const { error: uErr } = await uploadReceipt(receiptModalParcel.id, receiptFile);
    setUploadingReceipt(false);

    if (!uErr) {
      const { data: prof } = await supabase.from('profiles').select('owner_name, business_name').eq('id', receiptModalParcel.seller_id).maybeSingle();
      const msg = `Receipt shared successfully with ${prof?.owner_name || prof?.business_name || 'the seller'}`;
      toast.success(msg, { description: receiptModalParcel.reference_number });
      setFeedback(msg);
      setReceiptModalParcel(null);
      setReceiptFile(null);
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  // Handle Mark as Delivered
  const handleMarkDelivered = async (parcelId: string, refNum?: string) => {
    setSubmitting(true);
    setDeliveryError(null);
    // Hide the button the moment it is pressed, before the list refreshes
    setDeliveredIds(prev => ({ ...prev, [parcelId]: true }));

    const { error: delErr } = await deliverParcel(parcelId);
    setSubmitting(false);

    if (delErr) {
      // Save failed — bring the button back and say why
      setDeliveredIds(prev => {
        const next = { ...prev };
        delete next[parcelId];
        return next;
      });
      setDeliveryError(`Could not mark ${refNum || 'parcel'} as delivered. Please try again.`);
      setTimeout(() => setDeliveryError(null), 5000);
      return;
    }

    setFeedback(`Parcel ${refNum || ''} marked as Delivered!`);
    setTimeout(() => setFeedback(null), 3000);
  };

  // Handle Reverse Pick-up (admin only)
  const handleReversePickup = async (parcelId: string, refNum?: string) => {
    if (!isAdmin) return;
    setSubmitting(true);
    setDeliveryError(null);
    setDeliveredIds(prev => {
      const next = { ...prev };
      delete next[parcelId];
      return next;
    });

    const { error: revErr } = await reversePickup(parcelId);
    setSubmitting(false);

    if (revErr) {
      setDeliveryError(`Could not reverse pick-up for ${refNum || 'parcel'}. Please try again.`);
      setTimeout(() => setDeliveryError(null), 5000);
      return;
    }

    setFeedback(`Pick-up for ${refNum || 'parcel'} reversed — returned to pending.`);
    toast.success(`Pick-up reversed for ${refNum || 'parcel'}`);
    setTimeout(() => setFeedback(null), 4000);
  };

  // Handle Reverse All Completed (admin only)
  const handleReverseAllCompleted = async () => {
    if (!isAdmin) return;
    const completedParcels = internalParcels.filter(p => deliveredIds[p.id] || p.tracking_status === 'delivered');
    if (completedParcels.length === 0) return;
    setSubmitting(true);
    setDeliveryError(null);
    setDeliveredIds({});

    const { error: revErr } = await batchReversePickup(completedParcels.map(p => p.id));
    setSubmitting(false);

    if (revErr) {
      setDeliveryError('Could not reverse completed pick-ups. Please try again.');
      setTimeout(() => setDeliveryError(null), 5000);
      return;
    }

    setFeedback(`All ${completedParcels.length} completed pick-up(s) reversed back to pending.`);
    toast.success(`Reversed ${completedParcels.length} pick-up(s) back to pending`);
    setTimeout(() => setFeedback(null), 4000);
  };

  return (
    <AppShell role={profile?.role ?? 'pap_staff'}>
      <div className="space-y-4 max-w-3xl mx-auto">
        {/* Header */}
        {!isAssistant && (
          <div>
            <Button
              asChild
              size="sm"
              className="h-8 px-3 font-semibold text-xs bg-primary text-primary-foreground shadow hover:bg-primary/90 inline-flex items-center gap-1.5"
            >
              <Link to="/pap/queue" aria-label="Back to Queue">
                <ArrowLeft className="h-4 w-4" />
                <span>Back to Queue</span>
              </Link>
            </Button>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold text-foreground flex items-center gap-2">
              <Truck className="h-5 w-5 text-primary shrink-0" />
              <span>{isAssistant ? 'PAP Internal Pick-up Hub' : 'PAP Dispatch & Sorting Hub'}</span>
            </h1>
            <p className="text-xs text-muted-foreground">
              {isAssistant
                ? 'Manage customer pick-ups and collections at the Pata Parcel hub'
                : 'Dispatch parcels to PSV, Pick-up Mtaani, Door-to-Door, or PAP points'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isAssistant ? (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setIsNewDialogOpen(true)}
                className="h-10 shrink-0 px-3 font-bold bg-red-600 text-white hover:bg-red-700 flex items-center gap-1.5"
                title="Create New Parcel"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Create New Parcel</span>
                <span className="sm:hidden">New</span>
              </Button>
            ) : (
              <>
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

                <Button
                  onClick={() => setIsNewDialogOpen(true)}
                  className="h-10 shrink-0 px-3 font-bold bg-primary text-primary-foreground shadow-md hover:bg-primary/90 flex items-center gap-1.5 sm:px-4"
                >
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">New Dispatch</span>
                  <span className="sm:hidden">New</span>
                </Button>
              </>
            )}

            <Button
              variant="outline"
              size="icon"
              aria-label="Refresh list"
              onClick={refetch}
              disabled={loading}
              className="h-10 w-10 shrink-0"
              title="Refresh list"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-primary' : ''}`} />
            </Button>
          </div>
        </div>

        {/* Feedback Alert */}
        {feedback && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 font-semibold">
            {feedback}
          </div>
        )}

        {/* Delivery save failed */}
        {deliveryError && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300 font-semibold">
            {deliveryError}
          </div>
        )}

        {/* Tab Switcher: Assistant Staff gets all 4 queues on a single line */}
        {isAssistant ? (
          <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-muted p-1 border border-border/60">
            <button
              type="button"
              onClick={() => handleSelectAssistantQueue('arrival')}
              className={`flex-1 whitespace-nowrap py-2 px-2.5 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'arrival'
                  ? 'bg-background text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Inbox className="h-3.5 w-3.5 shrink-0 hidden sm:inline" />
              <span>The Arrival Queue</span>
              <span
                className={`inline-flex items-center justify-center rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                  arrivalParcels.length > 0
                    ? 'bg-destructive text-destructive-foreground'
                    : 'bg-muted-foreground/20 text-foreground'
                }`}
              >
                {arrivalParcels.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectAssistantQueue('pending')}
              className={`flex-1 whitespace-nowrap py-2 px-2.5 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'internal' && internalStatusFilter === 'pending'
                  ? 'bg-background text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Package className="h-3.5 w-3.5 shrink-0 hidden sm:inline" />
              <span>Pending Pick-up ({pendingInternalCount})</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectAssistantQueue('completed')}
              className={`flex-1 whitespace-nowrap py-2 px-2.5 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'internal' && internalStatusFilter === 'completed'
                  ? 'bg-background text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <CheckCircle className="h-3.5 w-3.5 shrink-0 hidden sm:inline" />
              <span>Completed ({completedInternalCount})</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectAssistantQueue('all')}
              className={`flex-1 whitespace-nowrap py-2 px-2.5 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'internal' && internalStatusFilter === 'all'
                  ? 'bg-background text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span>All ({internalParcels.length})</span>
            </button>
          </div>
        ) : (
          <div className={`grid ${isAdmin ? 'grid-cols-3' : 'grid-cols-2'} rounded-xl bg-muted p-1 border border-border/60`}>
            <button
              onClick={() => setActiveTab('sorting')}
              className={`py-2 px-1 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'sorting'
                  ? 'bg-background text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Ready to Dispatch ({sortingParcels.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('transit')}
              className={`py-2 px-1 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'transit'
                  ? 'bg-background text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Truck className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Active Transit ({transitParcels.length})</span>
            </button>
            {isAdmin && (
              <button
                onClick={() => setActiveTab('internal')}
                className={`py-2 px-1 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'internal' || activeTab === 'arrival'
                    ? 'bg-background text-primary shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Package className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Internal Pick-up ({internalParcels.length})</span>
              </button>
            )}
          </div>
        )}

        {activeTab === 'arrival' ? (
          <AssistantArrivalQueue
            parcels={arrivalParcels}
            loading={loading}
            onReceiveParcels={receiveParcels}
            onRefetch={refetch}
            onOpenPendingPickup={() => handleSelectAssistantQueue('pending')}
            pendingPickupCount={pendingInternalCount}
          />
        ) : (
          <>
        {/* Search Input & View Toggle */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by Buyer, Town, Ref #..."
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
        </div>

        {/* Date Sort & Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-card p-2.5 rounded-xl border border-border/80 shadow-xs">
          <div className="flex flex-wrap items-center gap-3">
            {!isAssistant && (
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
            )}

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
            {displayList.length} parcel{displayList.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Internal Pick-up Sub-filter & Actions Bar (Admin only; Assistant Staff uses top tab bar) */}
        {!isAssistant && activeTab === 'internal' && !loading && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 p-2 rounded-xl border border-border/60">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setInternalStatusFilter('pending')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  internalStatusFilter === 'pending'
                    ? 'bg-background text-primary shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Pending Pick-up ({pendingInternalCount})
              </button>
              <button
                type="button"
                onClick={() => setInternalStatusFilter('completed')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  internalStatusFilter === 'completed'
                    ? 'bg-background text-primary shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Completed ({completedInternalCount})
              </button>
              <button
                type="button"
                onClick={() => setInternalStatusFilter('all')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  internalStatusFilter === 'all'
                    ? 'bg-background text-primary shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                All ({internalParcels.length})
              </button>
              {isAdmin && arrivalParcels.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleSelectAssistantQueue('arrival')}
                  className="px-2.5 py-1 text-xs font-bold rounded-lg bg-destructive/10 text-destructive hover:bg-destructive/20 transition-all cursor-pointer flex items-center gap-1"
                >
                  <Inbox className="h-3 w-3" />
                  Arrival Queue ({arrivalParcels.length})
                </button>
              )}
            </div>

            {isAdmin && completedInternalCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleReverseAllCompleted}
                disabled={submitting}
                className="h-8 text-xs font-bold border-amber-400 text-amber-700 hover:bg-amber-50 dark:border-amber-600 dark:text-amber-300 dark:hover:bg-amber-950/40 flex items-center gap-1.5"
                title="Reverse all completed pick-ups back to pending"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reverse All Completed ({completedInternalCount})</span>
              </Button>
            )}
          </div>
        )}

        {/* Ready to Dispatch Bulk Selection & Dispatch All Bar */}
        {activeTab === 'sorting' && !loading && displayList.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-card p-2.5 rounded-xl border border-border/80">
            <div className="flex items-center gap-2">
              <Checkbox
                id="dispatch-select-all"
                checked={
                  selectedSortingIds.length === displayList.length && displayList.length > 0
                    ? true
                    : selectedSortingIds.length > 0
                      ? 'indeterminate'
                      : false
                }
                onCheckedChange={handleToggleSelectAllSorting}
              />
              <label htmlFor="dispatch-select-all" className="text-xs font-semibold cursor-pointer">
                {selectedSortingIds.length > 0 ? `${selectedSortingIds.length} Selected` : 'Select All'}
              </label>
            </div>

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={handleOpenBulkDispatch}
                disabled={submitting}
                className="h-8 font-bold bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {selectedSortingIds.length > 0 && selectedSortingIds.length < displayList.length
                    ? `Dispatch Selected (${selectedSortingIds.length})`
                    : `Dispatch All (${selectedSortingIds.length > 0 ? selectedSortingIds.length : displayList.length})`}
                </span>
              </Button>
            </div>
          </div>
        )}

        {/* List of Parcels */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-36 rounded-xl bg-muted/40 animate-pulse" />
            ))}
          </div>
        ) : displayList.length === 0 ? (
          <div className="text-center py-12 px-4 rounded-2xl border border-dashed border-border bg-card/50">
            {activeTab === 'sorting' ? (
              <>
                <Clock className="h-12 w-12 mx-auto text-muted-foreground/60 mb-3" />
                <h2 className="font-semibold text-foreground text-sm">No parcels in Sorting</h2>
                <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                  Receive parcels from the Incoming Queue first to start sorting.
                </p>
              </>
            ) : activeTab === 'transit' ? (
              <>
                <Truck className="h-12 w-12 mx-auto text-muted-foreground/60 mb-3" />
                <h2 className="font-semibold text-foreground text-sm">No parcels on transit</h2>
                <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                  Parcels dispatched to SACCOs or couriers will appear here until delivered.
                </p>
              </>
            ) : (
              <>
                <Package className="h-12 w-12 mx-auto text-muted-foreground/60 mb-3" />
                <h2 className="font-semibold text-foreground text-sm">
                  {internalStatusFilter === 'completed'
                    ? 'No completed pick-ups yet'
                    : 'No internal pick-ups pending'}
                </h2>
                <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                  {internalStatusFilter !== 'completed' && arrivalParcels.length > 0
                    ? `There ${arrivalParcels.length === 1 ? 'is 1 parcel' : `are ${arrivalParcels.length} parcels`} waiting in The Arrival Queue. Receive them first so they join Pending Pick-up.`
                    : 'Received hub pick-ups and staff-created dispatches will appear here for customer collection.'}
                </p>
                {internalStatusFilter !== 'completed' && arrivalParcels.length > 0 && (
                  <Button
                    size="sm"
                    onClick={() => handleSelectAssistantQueue('arrival')}
                    className="mt-3 text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90"
                  >
                    Open Arrival Queue ({arrivalParcels.length})
                  </Button>
                )}
              </>
            )}
          </div>
        ) : activeTab === 'internal' && viewMode === 'table' ? (
          <div className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-xs">
            <div className="bg-muted/40 px-3 py-2 border-b border-border flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              <div className="flex items-center gap-2">
                <Package className="h-3.5 w-3.5 text-primary" />
                <span>Internal Pick-up — {displayList.length} parcel{displayList.length === 1 ? '' : 's'}</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-muted/20 border-b border-border text-muted-foreground">
                    <th className="text-left px-3 py-2 font-semibold">Ref #</th>
                    <th className="text-left px-3 py-2 font-semibold">Buyer</th>
                    <th className="text-left px-3 py-2 font-semibold">
                      {isAssistant ? (
                        <span>Date Created</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDateSort((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
                          className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:text-primary transition-colors cursor-pointer group"
                          title={dateSort === 'newest' ? 'Sorted: Newest date first (click for FIFO oldest)' : 'Sorted: Oldest date first (click for newest)'}
                        >
                          <span>Date Created</span>
                          {dateSort === 'newest' ? (
                            <ChevronDown className="h-3.5 w-3.5 text-primary" />
                          ) : (
                            <ChevronUp className="h-3.5 w-3.5 text-primary" />
                          )}
                        </button>
                      )}
                    </th>
                    <th className="text-left px-3 py-2 font-semibold">Stay</th>
                    <th className="text-left px-3 py-2 font-semibold">Total Due</th>
                    <th className="text-right px-3 py-2 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {internalPagination.paginatedItems.map((parcel) => {
                    const { stayLabel, totalDue, isLate } = getStayInfo(parcel.created_at);
                    const dateCreated = new Date(parcel.created_at).toLocaleString('en-KE', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    const isDelivered = deliveredIds[parcel.id] || parcel.tracking_status === 'delivered';
                    return (
                      <tr key={parcel.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-3 py-2.5">
                          <span className="font-mono font-bold text-primary text-[11px]">
                            {internalPickupReference(parcel.reference_number, parcel.seller?.business_name, parcel.custom_seller_name)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-foreground truncate max-w-[140px]">{parcel.buyer_name}</p>
                          <p className="text-muted-foreground text-[10px]">{formatPhoneDisplay(parcel.buyer_phone)}</p>
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">{dateCreated}</td>
                        <td className="px-3 py-2.5">
                          <Badge className={`font-semibold text-[10px] ${isLate ? 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'}`}>
                            {stayLabel}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className={`font-bold text-sm ${isLate ? 'text-red-600' : 'text-primary'}`}>
                            KES {totalDue}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <AdminParcelControls parcel={parcel} onChanged={refetch} compact />
                            <Button
                              asChild
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                            >
                              <WhatsAppLink
                                phone={parcel.buyer_phone}
                                text={buildInternalPickupWhatsAppMessage(
                                  parcel.reference_number,
                                  parcel.seller?.business_name || parcel.seller?.owner_name,
                                  parcel.custom_seller_name,
                                )}
                                title="Chat with buyer on WhatsApp"
                                aria-label={`WhatsApp ${parcel.buyer_name}`}
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </WhatsAppLink>
                            </Button>
                            {!isDelivered ? (
                              <Button
                                size="sm"
                                onClick={() => handleMarkDelivered(parcel.id, parcel.reference_number)}
                                disabled={submitting}
                                className="h-7 text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer px-2"
                                title="Customer picked up parcel"
                              >
                                <CheckCircle className="h-3 w-3 mr-1" />
                                Complete Pick-up
                              </Button>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 text-[10px] font-semibold flex items-center gap-1">
                                  <CheckCircle className="h-3 w-3" />
                                  Picked Up
                                </Badge>
                                {isAdmin && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleReversePickup(parcel.id, parcel.reference_number)}
                                    disabled={submitting}
                                    className="h-7 text-[11px] font-bold border-amber-400 text-amber-700 hover:bg-amber-50 dark:border-amber-600 dark:text-amber-300 dark:hover:bg-amber-950/40 cursor-pointer px-2 flex items-center gap-1"
                                    title="Reverse completed pick-up action"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    Reverse Pick-up
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <TablePagination
              page={internalPagination.page}
              pageSize={internalPagination.pageSize}
              totalItems={internalPagination.totalItems}
              totalPages={internalPagination.totalPages}
              startItem={internalPagination.startItem}
              endItem={internalPagination.endItem}
              onPageChange={internalPagination.setPage}
              onPageSizeChange={internalPagination.setPageSize}
            />
          </div>
        ) : viewMode === 'table' ? (
          <PapDispatchTable
            parcels={displayList}
            activeTab={activeTab}
            receiptSentToBuyer={receiptSentToBuyer}
            onShareReceipt={handleShareReceipt}
            deliveredIds={deliveredIds}
            submitting={submitting}
            sortOrder={dateSort}
            onToggleSort={() => setDateSort((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
            selectedIds={activeTab === 'sorting' ? selectedSortingIds : undefined}
            onToggleSelect={activeTab === 'sorting' ? handleToggleSelectSorting : undefined}
            onToggleSelectAll={activeTab === 'sorting' ? handleToggleSelectAllSorting : undefined}
            onDispatchClick={(parcel) => {
              setSelectedParcel(parcel);
              if (parcel.sending_method === 'psv') setDispatchType('psv_official');
              else if (parcel.sending_method === 'psv_driver') setDispatchType('psv_unofficial');
              else if (parcel.sending_method === 'pickup_mtaani') setDispatchType('pickup_mtaani');
              else if (parcel.sending_method === 'door_to_door') setDispatchType('door_to_door');
              else setDispatchType('pata_parcel');
            }}
            onMarkDelivered={handleMarkDelivered}
            onRefetch={refetch}
          />
        ) : (
          <div className="space-y-3">
            {internalPagination.paginatedItems.map((parcel) => {
              const stayInfo = activeTab === 'internal' ? getStayInfo(parcel.created_at) : null;
              const isDelivered = deliveredIds[parcel.id] || parcel.tracking_status === 'delivered';
              return (
              <Card key={parcel.id} className="p-4 border border-border/80 bg-card space-y-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-primary">
                    {activeTab === 'internal'
                      ? internalPickupReference(parcel.reference_number, parcel.seller?.business_name, parcel.custom_seller_name)
                      : parcel.reference_number || 'PAP-PARCEL'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {stayInfo && (
                      <Badge className={`font-semibold text-[10px] ${stayInfo.isLate ? 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'}`}>
                        Stay: {stayInfo.stayLabel}
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-xs capitalize font-semibold">
                      {parcel.sending_method.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Buyer:</span>
                    <p className="font-semibold text-foreground truncate">{parcel.buyer_name}</p>
                    <p className="text-[11px] text-muted-foreground">{formatPhoneDisplay(parcel.buyer_phone)}</p>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Destination:</span>
                    <p className="font-semibold text-primary flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      {parcel.destination}
                    </p>
                    {parcel.pick_point && (
                      <p className="text-[11px] font-medium text-foreground">Pick-point: {parcel.pick_point}</p>
                    )}
                    {stayInfo ? (
                      <p className={`text-[11px] font-bold ${stayInfo.isLate ? 'text-red-600' : 'text-primary'}`}>
                        Total Due: KES {stayInfo.totalDue}
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Seller: {parcel.seller?.business_name || 'Online Seller'}
                      </p>
                    )}
                  </div>
                </div>

                <TrackingProgressBar status={parcel.tracking_status} compact />

                <div className="pt-1 flex flex-wrap justify-end gap-2 border-t border-border/50">
                  <AdminParcelControls parcel={parcel} onChanged={refetch} />
                  {activeTab === 'internal' ? (
                    <>
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="h-8 font-bold text-xs flex items-center gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300"
                      >
                        <WhatsAppLink
                          phone={parcel.buyer_phone}
                          text={buildInternalPickupWhatsAppMessage(
                            parcel.reference_number,
                            parcel.seller?.business_name || parcel.seller?.owner_name,
                            parcel.custom_seller_name,
                          )}
                          title="Chat with buyer on WhatsApp"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </WhatsAppLink>
                      </Button>
                      {!isDelivered ? (
                        <Button
                          size="sm"
                          onClick={() => handleMarkDelivered(parcel.id, parcel.reference_number)}
                          disabled={submitting}
                          className="h-8 font-bold text-xs bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1.5"
                        >
                          <CheckCircle className="h-3.5 w-3.5" />
                          Complete Pick-up
                        </Button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1">
                            <CheckCircle className="h-3 w-3" />
                            Picked Up
                          </Badge>
                          {isAdmin && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleReversePickup(parcel.id, parcel.reference_number)}
                              disabled={submitting}
                              className="h-8 font-bold text-xs border-amber-400 text-amber-700 hover:bg-amber-50 dark:border-amber-600 dark:text-amber-300 dark:hover:bg-amber-950/40 flex items-center gap-1.5"
                              title="Reverse completed pick-up action"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Reverse Pick-up
                            </Button>
                          )}
                        </div>
                      )}
                    </>
                  ) : activeTab === 'sorting' ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setSelectedParcel(parcel);
                        if (parcel.sending_method === 'psv') setDispatchType('psv_official');
                        else if (parcel.sending_method === 'psv_driver') setDispatchType('psv_unofficial');
                        else if (parcel.sending_method === 'pickup_mtaani') setDispatchType('pickup_mtaani');
                        else if (parcel.sending_method === 'door_to_door') setDispatchType('door_to_door');
                        else setDispatchType('pata_parcel');
                      }}
                      className="h-8 font-bold text-xs bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-1.5"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Dispatch Parcel
                    </Button>
                  ) : (
                    <>
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="h-8 font-bold text-xs flex items-center gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300"
                      >
                        <WhatsAppLink
                          phone={parcel.buyer_phone}
                          title="Chat with buyer on WhatsApp"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </WhatsAppLink>
                      </Button>
                      {parcel.sending_method === 'psv' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleShareReceipt(parcel)}
                          className={`h-8 font-bold text-xs flex items-center gap-1.5 ${
                            receiptSentToBuyer(parcel.id)
                              ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300'
                              : 'border-primary/40 text-primary hover:bg-primary/5'
                          }`}
                        >
                          {receiptSentToBuyer(parcel.id) ? (
                            <>
                              <CheckCircle className="h-3.5 w-3.5" />
                              Receipt Shared
                            </>
                          ) : (
                            <>
                              <FileText className="h-3.5 w-3.5" />
                              Share Receipt
                            </>
                          )}
                        </Button>
                      )}
                      {!deliveredIds[parcel.id] && (
                        <Button
                          size="sm"
                          onClick={() => handleMarkDelivered(parcel.id, parcel.reference_number)}
                          disabled={submitting}
                          className="h-8 font-bold text-xs bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1.5"
                        >
                          <CheckCircle className="h-3.5 w-3.5" />
                          Confirm Delivered
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </Card>
              );
            })}
            <div className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-xs">
              <TablePagination
                page={internalPagination.page}
                pageSize={internalPagination.pageSize}
                totalItems={internalPagination.totalItems}
                totalPages={internalPagination.totalPages}
                startItem={internalPagination.startItem}
                endItem={internalPagination.endItem}
                onPageChange={internalPagination.setPage}
                onPageSizeChange={internalPagination.setPageSize}
              />
            </div>
          </div>
        )}
          </>
        )}

        {/* 1. Modal: Dispatch Options Selection */}
        <Dialog
          open={!!selectedParcel || bulkDispatchParcels.length > 0}
          onOpenChange={(open) => {
            if (!open) {
              setSelectedParcel(null);
              setBulkDispatchParcels([]);
            }
          }}
        >
          <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-primary flex items-center gap-2">
                <Truck className="h-5 w-5" />
                {bulkDispatchParcels.length > 0
                  ? `Dispatch ${bulkDispatchParcels.length} Parcel${bulkDispatchParcels.length === 1 ? '' : 's'}`
                  : `Dispatch ${selectedParcel?.reference_number}`}
              </DialogTitle>
            </DialogHeader>

            <form onSubmit={handleConfirmDispatch} className="space-y-4 pt-2">
              {bulkDispatchParcels.length > 0 ? (
                <div className="p-2.5 rounded-lg bg-muted/40 text-xs space-y-1.5 border border-border/60">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Selected Parcels:</span>
                    <span className="font-semibold text-foreground">{bulkDispatchParcels.length} parcel{bulkDispatchParcels.length === 1 ? '' : 's'}</span>
                  </div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {bulkDispatchParcels.slice(0, 6).map((p) => (
                      <Badge key={p.id} variant="secondary" className="font-mono text-[10px]">
                        {p.reference_number || 'PAP-PARCEL'}
                      </Badge>
                    ))}
                    {bulkDispatchParcels.length > 6 && (
                      <Badge variant="outline" className="text-[10px]">
                        +{bulkDispatchParcels.length - 6} more
                      </Badge>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-2.5 rounded-lg bg-muted/40 text-xs space-y-1 border border-border/60">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Buyer:</span>
                    <span className="font-semibold text-foreground">{selectedParcel?.buyer_name} ({selectedParcel?.destination})</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Package:</span>
                    <span className="text-foreground">{selectedParcel?.num_packages}x {selectedParcel?.package_type}</span>
                  </div>
                </div>
              )}

              {/* 4 Dispatch Methods from Requirements */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Choose Dispatch Method *</Label>
                <div className="space-y-1.5">
                  {[
                    { type: 'psv_official', label: '1a. PSV Officially (Office Receipt Issued)' },
                    { type: 'psv_unofficial', label: '1b. PSV Unofficially (Driver Direct - No Receipt)' },
                    { type: 'pickup_mtaani', label: '2. Pick-up Mtaani (Slip Issued)' },
                    { type: 'door_to_door', label: '3. Door to Door (Nairobi Direct)' },
                    { type: 'pata_parcel', label: '4. Pickup point (Town Station)' },
                  ].map((item) => (
                    <label
                      key={item.type}
                      className={`flex items-center gap-2 p-2.5 rounded-lg border text-xs cursor-pointer transition-all ${
                        dispatchType === item.type
                          ? 'border-primary bg-primary/5 font-semibold text-primary'
                          : 'border-border bg-card text-foreground hover:bg-muted/30'
                      }`}
                    >
                      <input
                        type="radio"
                        name="dispatch_type"
                        checked={dispatchType === item.type}
                        onChange={() => setDispatchType(item.type as PapDispatchType)}
                        className="text-primary"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Method Specific Fields */}
              {dispatchType === 'psv_official' && (
                <div className="space-y-1.5">
                  <Label htmlFor="psv_sacco" className="text-xs font-medium">SACCO Name *</Label>
                  <Input
                    id="psv_sacco"
                    value={saccoName}
                    onChange={(e) => setSaccoName(e.target.value)}
                    placeholder="e.g. 2NK, Guardian"
                    required
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Prefilled from the SACCO the seller selected — edit only if it changed. You will be prompted to take a photo of the office receipt after dispatch.
                  </p>
                </div>
              )}

              {dispatchType === 'psv_unofficial' && (
                <div className="space-y-2 rounded-lg bg-amber-500/10 p-3 border border-amber-500/30">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                      Driver Handover Details (Saved to system & marked Delivered)
                    </p>
                  </div>
                  {savedDrivers.length > 0 && (
                    <div className="space-y-1">
                      <Label htmlFor="saved_driver_select" className="text-[11px] font-medium text-muted-foreground">
                        Select Previous Driver (or type below)
                      </Label>
                      <select
                        id="saved_driver_select"
                        className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground"
                        defaultValue=""
                        onChange={(e) => {
                          const chosen = savedDrivers.find(d => d.id === e.target.value);
                          if (chosen) {
                            setDriverName(chosen.driver_name);
                            setDriverPhone(chosen.driver_phone);
                            setVehiclePlate(chosen.vehicle_plate);
                            if (chosen.sacco_name) setSaccoName(chosen.sacco_name);
                          }
                        }}
                      >
                        <option value="">-- Choose saved driver --</option>
                        {savedDrivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.driver_name} · {d.vehicle_plate} ({d.driver_phone}){d.sacco_name ? ` · ${d.sacco_name}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label htmlFor="dr_name" className="text-xs font-medium">Driver Name *</Label>
                    <Input
                      id="dr_name"
                      placeholder="e.g. Mwangi Driver"
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      required
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="dr_phone" className="text-xs font-medium">Driver Phone *</Label>
                      <Input
                        id="dr_phone"
                        placeholder="07XX XXX XXX"
                        value={driverPhone}
                        onChange={(e) => setDriverPhone(e.target.value)}
                        required
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="dr_plate" className="text-xs font-medium">Vehicle Plate *</Label>
                      <Input
                        id="dr_plate"
                        placeholder="e.g. KDC 123X"
                        value={vehiclePlate}
                        onChange={(e) => setVehiclePlate(e.target.value)}
                        required
                        className="h-8 text-xs uppercase"
                      />
                    </div>
                  </div>
                </div>
              )}

              {(dispatchType === 'pickup_mtaani' || dispatchType === 'pata_parcel') && (
                <div className="space-y-1.5">
                  <Label htmlFor="station" className="text-xs font-medium">Pick-up Station / Agent Name *</Label>
                  <Input
                    id="station"
                    placeholder="e.g. Eldoret Main Stage / CBD Branch"
                    value={pickupStation}
                    onChange={(e) => setPickupStation(e.target.value)}
                    required
                    className="h-9 text-xs"
                  />
                </div>
              )}

              {dispatchType === 'door_to_door' && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="rider_n" className="text-xs font-medium">Rider Name</Label>
                    <Input
                      id="rider_n"
                      placeholder="Rider John"
                      value={riderName}
                      onChange={(e) => setRiderName(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rider_p" className="text-xs font-medium">Rider Phone</Label>
                    <Input
                      id="rider_p"
                      placeholder="07XX XXX XXX"
                      value={riderPhone}
                      onChange={(e) => setRiderPhone(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <Label htmlFor="d_notes" className="text-xs font-medium">Additional Dispatch Notes</Label>
                <Textarea
                  id="d_notes"
                  placeholder="Optional tracking or parcel location notes"
                  value={dispatchNotes}
                  onChange={(e) => setDispatchNotes(e.target.value)}
                  rows={2}
                  className="text-xs"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setSelectedParcel(null);
                    setBulkDispatchParcels([]);
                  }}
                  className="flex-1 text-xs h-9"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 text-xs h-9 font-bold bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {submitting ? (
                    <><Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> Dispatching...</>
                  ) : (
                    'Confirm Dispatch'
                  )}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* 2. Modal: Prompt to Upload Receipt Photo */}
        <Dialog
          open={!!receiptModalParcel}
          onOpenChange={(open) => {
            if (!open) {
              setReceiptModalParcel(null);
              setReceiptFile(null);
            }
          }}
        >
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-primary flex items-center gap-2">
                <Camera className="h-5 w-5" />
                Share Receipt for {receiptModalParcel?.reference_number}
              </DialogTitle>
            </DialogHeader>

            <form onSubmit={handleUploadReceiptSubmit} className="space-y-3.5 pt-2">
              <p className="text-xs text-muted-foreground">
                Scan the official courier or SACCO receipt to share proof of dispatch with the buyer.
              </p>

              {receiptModalExisting && (
                <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-2 dark:border-emerald-900 dark:bg-emerald-950/40">
                  <StorageImage
                    src={receiptModalExisting.receipt_image_url}
                    alt="Receipt already shared"
                    className="h-16 w-14 shrink-0 rounded-md border border-border object-contain"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      Receipt already shared
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(receiptModalExisting.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
              )}

              <ReceiptScanner file={receiptFile} onChange={(f) => setReceiptFile(f)} />

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setReceiptModalParcel(null)}
                  className="flex-1 text-xs h-9"
                >
                  Skip for Now
                </Button>
                <Button
                  type="submit"
                  disabled={uploadingReceipt || !receiptFile}
                  className="flex-1 text-xs h-9 font-bold bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {uploadingReceipt ? (
                    <><Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> Uploading...</>
                  ) : receiptModalExisting ? (
                    'Share Another Receipt'
                  ) : (
                    'Upload & Share'
                  )}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* New Dispatch / Create New Parcel Modal */}
        <Dialog open={isNewDialogOpen} onOpenChange={setIsNewDialogOpen}>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold text-primary flex items-center gap-2">
                <Package className="h-5 w-5" />
                Dispatch New Parcel
              </DialogTitle>
            </DialogHeader>
            <DispatchForm
              mode="staff"
              hideSendingFee={isAssistant}
              allowCustomSeller={isAssistant}
              destinations={destinations}
              onSubmit={createParcel}
              onSuccess={() => {
                setIsNewDialogOpen(false);
                toast.success('New dispatch created successfully');
              }}
              onCancel={() => setIsNewDialogOpen(false)}
            />
          </DialogContent>
        </Dialog>

        {/* Offline Sorting & Print Manifest Modal */}
        <DispatchPrintModal
          open={isPrintModalOpen}
          onOpenChange={setIsPrintModalOpen}
          parcels={parcels}
          businessName={profile?.business_name || profile?.owner_name || 'Pata Parcel Sorting Hub'}
        />
      </div>
    </AppShell>
  );
}
