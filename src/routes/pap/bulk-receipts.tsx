import { useCallback, useEffect, useMemo, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Layers,
  Loader2,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Store,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { BulkReceiptScanner, type ScannedReceiptItem } from '@/components/shared/BulkReceiptScanner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import {
  MAX_BULK_RECEIPTS,
  filterBulkSellers,
  getBulkSellerDisplayName,
  isStaffAccount,
  type BulkSellerOption,
} from '@/lib/bulkReceiptSharing';
import {
  uploadAndSendBulkReceiptsToSeller,
  type BulkUploadProgress,
} from '@/lib/bulkReceiptUpload';
import { formatPhoneDisplay } from '@/lib/constants';
import { waRecipientFor } from '@/lib/receiptSharing';
import { supabase } from '@/lib/supabase';
import { triggerWhatsAppUrl } from '@/lib/whatsapp';

export const Route = createFileRoute('/pap/bulk-receipts')({
  head: () => ({
    meta: [
      { title: 'Bulk Receipt Scan & Send — Pata Parcel Staff' },
      {
        name: 'description',
        content: 'Scan up to 100 receipts in bulk and send them to a seller on WhatsApp all at once.',
      },
    ],
  }),
  component: PapBulkReceiptsPage,
});

function PapBulkReceiptsPage() {
  const { user, profile, isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const isStaff = isStaffAccount(profile?.role);

  // Scanned receipts queue (up to 100)
  const [scannedItems, setScannedItems] = useState<ScannedReceiptItem[]>([]);

  // Sellers list
  const [sellers, setSellers] = useState<BulkSellerOption[]>([]);
  const [loadingSellers, setLoadingSellers] = useState(false);
  const [sellerSearch, setSellerSearch] = useState('');
  const [selectedSellerId, setSelectedSellerId] = useState<string>('');
  const [batchNote, setBatchNote] = useState('');

  // Upload & WhatsApp send state
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState<BulkUploadProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sentResult, setSentResult] = useState<{
    sellerName: string;
    linkCount: number;
    whatsappUrl: string;
    message: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // Auth guard
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate({ to: '/login' as any });
    }
  }, [authLoading, isAuthenticated, navigate]);

  const fetchSellers = useCallback(async () => {
    if (!isStaff) return;
    setLoadingSellers(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, business_name, owner_name, phone')
        .eq('role', 'seller')
        .order('business_name', { ascending: true });

      if (error) throw error;
      setSellers((data || []) as BulkSellerOption[]);
    } catch (err) {
      console.error('Failed to load sellers:', err);
      toast.error('Could not load sellers list.');
    } finally {
      setLoadingSellers(false);
    }
  }, [isStaff]);

  useEffect(() => {
    if (isStaff) {
      void fetchSellers();
    }
  }, [isStaff, fetchSellers]);

  const filteredSellers = useMemo(
    () => filterBulkSellers(sellers, sellerSearch),
    [sellers, sellerSearch],
  );

  const selectedSeller = useMemo(
    () => sellers.find((s) => s.id === selectedSellerId) || null,
    [sellers, selectedSellerId],
  );

  const selectedSellerValidWa = useMemo(
    () => (selectedSeller ? Boolean(waRecipientFor(selectedSeller.phone)) : false),
    [selectedSeller],
  );

  const handleSendAll = async () => {
    if (!user?.id || !isStaff) return;
    if (!selectedSeller) {
      setErrorMsg('Please select a seller first.');
      return;
    }
    if (scannedItems.length === 0) {
      setErrorMsg('Please scan at least one receipt.');
      return;
    }

    setErrorMsg(null);
    setSentResult(null);
    setSending(true);
    setProgress({ stage: 'uploading', completed: 0, total: scannedItems.length });

    const res = await uploadAndSendBulkReceiptsToSeller({
      staffUserId: user.id,
      role: profile?.role,
      seller: selectedSeller,
      files: scannedItems.map((item) => item.file),
      note: batchNote,
      onProgress: (p) => setProgress(p),
    });

    setSending(false);
    setProgress(null);

    if (!res.ok) {
      setErrorMsg(res.message);
      toast.error(res.message);
      return;
    }

    const sellerName = getBulkSellerDisplayName(selectedSeller);
    setSentResult({
      sellerName,
      linkCount: res.linkCount,
      whatsappUrl: res.whatsappUrl,
      message: res.message,
    });
    toast.success(`Opened WhatsApp with ${res.linkCount} receipt${res.linkCount === 1 ? '' : 's'} for ${sellerName}.`);
  };

  const handleCopyMessage = async () => {
    if (!sentResult) return;
    try {
      await navigator.clipboard.writeText(sentResult.message);
      setCopied(true);
      toast.success('Receipt links message copied to clipboard.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Could not copy to clipboard.');
    }
  };

  const handleResetBatch = () => {
    scannedItems.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setScannedItems([]);
    setBatchNote('');
    setSentResult(null);
    setErrorMsg(null);
  };

  // Loading state
  if (authLoading) {
    return (
      <AppShell role={profile?.role ?? null}>
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      </AppShell>
    );
  }

  // Staff-only access gate
  if (!isStaff) {
    return (
      <AppShell role={profile?.role ?? null}>
        <div className="mx-auto max-w-md py-12">
          <Card className="p-6 text-center space-y-3 border-destructive/30">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-bold text-foreground">Staff Only</h1>
            <p className="text-xs text-muted-foreground">
              Bulk receipt scanning and WhatsApp dispatch is restricted to PAP staff accounts.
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
    <AppShell role="pap_staff">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Button asChild variant="ghost" size="icon" className="h-8 w-8 -ml-1">
                <Link to="/pap/receipts" search={{ code: undefined }} aria-label="Back to Receipts">
                  <ArrowLeft className="h-4 w-4" />
                </Link>
              </Button>
              <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
                <Layers className="h-5 w-5 text-primary" />
                Bulk Scan & Send to Seller
              </h1>
            </div>
            <p className="text-xs text-muted-foreground pl-9">
              Scan up to {MAX_BULK_RECEIPTS} receipts in one batch, choose a seller, and send all receipts to their WhatsApp at once.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Refresh sellers"
            onClick={() => void fetchSellers()}
            disabled={loadingSellers || sending}
            className="h-9 w-9 shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${loadingSellers ? 'animate-spin text-primary' : ''}`} />
          </Button>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="rounded-xl bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Sent Confirmation Banner */}
        {sentResult && (
          <Card className="p-4 border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-3">
            <div className="flex items-start gap-2.5 text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-bold">
                  Ready in WhatsApp for {sentResult.sellerName}
                </p>
                <p className="text-xs">
                  {sentResult.linkCount} receipt link{sentResult.linkCount === 1 ? '' : 's'} prepared in one message. Press Send in WhatsApp to deliver them.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                onClick={() => triggerWhatsAppUrl(sentResult.whatsappUrl)}
              >
                <MessageCircle className="h-3.5 w-3.5 mr-1.5" />
                Open WhatsApp Again
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="text-xs"
                onClick={() => void handleCopyMessage()}
              >
                {copied ? <Check className="h-3.5 w-3.5 mr-1.5" /> : <Copy className="h-3.5 w-3.5 mr-1.5" />}
                {copied ? 'Copied' : 'Copy Message & Links'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-xs"
                onClick={handleResetBatch}
              >
                Start New Batch
              </Button>
            </div>
          </Card>
        )}

        {/* Step 1: Bulk Scanner */}
        <Card className="p-4 border border-border/80 bg-card space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-primary">
              1. Scan Receipts (Up to {MAX_BULK_RECEIPTS})
            </h2>
          </div>
          <BulkReceiptScanner
            items={scannedItems}
            onChange={setScannedItems}
            disabled={sending}
          />
        </Card>

        {/* Step 2: Select Seller */}
        <Card className="p-4 border border-border/80 bg-card space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
              <Store className="h-4 w-4" />
              2. Select Seller
            </h2>
            {selectedSeller && (
              <Badge variant="secondary" className="text-xs">
                Selected: {getBulkSellerDisplayName(selectedSeller)}
              </Badge>
            )}
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={sellerSearch}
              onChange={(e) => setSellerSearch(e.target.value)}
              placeholder="Search seller by business name, owner name, or phone..."
              className="pl-9 text-sm"
              disabled={sending}
            />
          </div>

          <div className="max-h-64 overflow-y-auto rounded-lg border border-border divide-y divide-border">
            {loadingSellers ? (
              <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading sellers…
              </div>
            ) : filteredSellers.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No sellers match "{sellerSearch}".
              </div>
            ) : (
              filteredSellers.map((seller) => {
                const isSelected = seller.id === selectedSellerId;
                const hasWa = Boolean(waRecipientFor(seller.phone));
                return (
                  <button
                    key={seller.id}
                    type="button"
                    disabled={sending}
                    onClick={() => setSelectedSellerId(seller.id)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-primary/10 border-l-4 border-l-primary'
                        : 'hover:bg-muted/50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {getBulkSellerDisplayName(seller)}
                      </p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Phone className="h-3 w-3 shrink-0" />
                        <span>{formatPhoneDisplay(seller.phone) || 'No phone'}</span>
                      </p>
                    </div>
                    <div className="shrink-0 flex items-center gap-2">
                      {!hasWa && (
                        <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-300">
                          No valid WhatsApp
                        </Badge>
                      )}
                      {isSelected && (
                        <CheckCircle2 className="h-4 w-4 text-primary" />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="space-y-1.5 pt-1">
            <Label htmlFor="bulk-note" className="text-xs text-muted-foreground">
              Optional note for the seller
            </Label>
            <Input
              id="bulk-note"
              value={batchNote}
              onChange={(e) => setBatchNote(e.target.value)}
              placeholder="e.g. Afternoon SACCO receipts"
              className="text-sm"
              disabled={sending}
              maxLength={200}
            />
          </div>
        </Card>

        {/* Step 3: Send All at Once */}
        <div className="space-y-2">
          {sending && progress && (
            <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs font-medium text-primary flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>
                {progress.stage === 'uploading'
                  ? `Uploading receipt ${progress.completed} of ${progress.total}…`
                  : `Preparing WhatsApp link ${progress.completed} of ${progress.total}…`}
              </span>
            </div>
          )}

          <Button
            type="button"
            size="lg"
            className="w-full h-12 text-sm font-bold"
            disabled={
              sending ||
              scannedItems.length === 0 ||
              !selectedSeller ||
              !selectedSellerValidWa
            }
            onClick={() => void handleSendAll()}
          >
            {sending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Sending {scannedItems.length} Receipt{scannedItems.length === 1 ? '' : 's'}…
              </>
            ) : (
              <>
                <Send className="h-4 w-4 mr-2" />
                {selectedSeller
                  ? `Send ${scannedItems.length} Receipt${scannedItems.length === 1 ? '' : 's'} to ${getBulkSellerDisplayName(selectedSeller)} on WhatsApp`
                  : `Select a Seller to Send ${scannedItems.length} Receipt${scannedItems.length === 1 ? '' : 's'}`}
              </>
            )}
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
