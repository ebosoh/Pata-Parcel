import { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  MapPin,
  Search,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  validateBuyerReceiptLookupInput,
  type BuyerOrderWithReceipts,
} from '@/lib/buyerReceipts';
import { supabase } from '@/lib/supabase';

interface BuyerReceiptDownloadCardProps {
  orderLinkCode: string;
  sellerName: string;
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  awaiting_verification: 'Awaiting Verification',
  dispatched_to_pap: 'Dispatched to Hub',
  sorting: 'At Sorting Hub',
  on_transit: 'In Transit',
  delivered: 'Dispatched / Delivered',
  cancelled: 'Cancelled',
};

export function BuyerReceiptDownloadCard({
  orderLinkCode,
  sellerName,
}: BuyerReceiptDownloadCardProps) {
  const [phone, setPhone] = useState('');
  const [orderCode, setOrderCode] = useState('');
  const [searching, setSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [orders, setOrders] = useState<BuyerOrderWithReceipts[] | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [verifiedCreds, setVerifiedCreds] = useState<{
    phone: string;
    orderCode: string;
  } | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setOrders(null);

    const parsed = validateBuyerReceiptLookupInput({
      code: orderLinkCode,
      phone,
      orderCode,
    });

    if (!parsed.ok) {
      setErrorMsg(parsed.error);
      return;
    }

    setSearching(true);
    try {
      const { data, error } = await supabase.rpc('get_buyer_order_receipts' as any, {
        _order_link_code: parsed.code,
        _phone: parsed.phone,
        _tracking_code: parsed.orderCode,
      });

      if (error || !data || typeof data !== 'object') {
        setErrorMsg('Could not verify your order right now. Please try again.');
        return;
      }

      const payload = data as {
        ok?: boolean;
        error?: string;
        orders?: BuyerOrderWithReceipts[];
      };

      if (!payload.ok) {
        setErrorMsg(
          payload.error || 'No matching order found for that phone number and order code.',
        );
        return;
      }

      setVerifiedCreds({ phone: parsed.phone, orderCode: parsed.orderCode });
      setOrders(payload.orders ?? []);
    } catch {
      setErrorMsg('Network error while checking your receipts. Please try again.');
    } finally {
      setSearching(false);
    }
  };

  const handleDownload = async (receiptId: string, referenceNumber: string) => {
    if (!verifiedCreds) return;
    setDownloadingId(receiptId);
    setErrorMsg(null);

    try {
      const { data: objectPath, error: grantErr } = await supabase.rpc(
        'grant_buyer_receipt_download' as any,
        {
          _order_link_code: orderLinkCode,
          _phone: verifiedCreds.phone,
          _tracking_code: verifiedCreds.orderCode,
          _receipt_id: receiptId,
        },
      );

      if (grantErr || !objectPath || typeof objectPath !== 'string') {
        setErrorMsg('Receipt not found for this phone number and order code.');
        return;
      }

      const { data: blob, error: dlErr } = await supabase.storage
        .from('receipts')
        .download(objectPath);

      if (dlErr || !blob) {
        setErrorMsg('Could not download this receipt right now. Please try again.');
        return;
      }

      const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
      const safeCode = referenceNumber.replace(/[^a-zA-Z0-9_-]/g, '');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `receipt-${safeCode || 'order'}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      setErrorMsg('Could not download this receipt. Please try again.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-border/90 bg-card p-5 shadow-md space-y-4">
      <div>
        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
          <FileText className="h-5 w-5 text-primary" />
          Download Your Receipt
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Enter the phone number and order code from your order with {sellerName} to view and download your receipt(s).
        </p>
      </div>

      <form onSubmit={handleLookup} className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="receipt-phone" className="text-xs font-semibold">
            Phone Number Used on Order
          </Label>
          <Input
            id="receipt-phone"
            type="tel"
            placeholder="0712345678"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            disabled={searching}
            autoComplete="tel"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="receipt-order-code" className="text-xs font-semibold">
            Order Code
          </Label>
          <Input
            id="receipt-order-code"
            type="text"
            placeholder="e.g. SellerName-012345"
            value={orderCode}
            onChange={(e) => setOrderCode(e.target.value)}
            disabled={searching}
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <Button type="submit" className="w-full h-11 font-bold" disabled={searching}>
          {searching ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Checking Orders…
            </>
          ) : (
            <>
              <Search className="h-4 w-4 mr-2" />
              Find My Receipts
            </>
          )}
        </Button>
      </form>

      {orders !== null && (
        <div className="space-y-3 pt-2 border-t border-border">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Your Orders ({orders.length})
            </p>
            <span className="text-[11px] text-muted-foreground">
              Receipts stay saved here for future reference
            </span>
          </div>

          {orders.map((order) => (
            <div
              key={order.parcel_id}
              className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-bold text-primary">
                    {order.reference_number}
                  </p>
                  <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span>
                      {order.destination}
                      {order.psv_sacco ? ` • ${order.psv_sacco}` : ''}
                    </span>
                  </p>
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                    <Calendar className="h-3 w-3 shrink-0" />
                    <span>{new Date(order.created_at).toLocaleDateString()}</span>
                  </p>
                </div>
                <Badge variant="outline" className="text-[11px]">
                  {STATUS_LABELS[order.tracking_status] || order.tracking_status}
                </Badge>
              </div>

              {order.receipts.length > 0 ? (
                <div className="space-y-2">
                  {order.receipts.map((rcpt, idx) => {
                    const isDownloading = downloadingId === rcpt.id;
                    return (
                      <div
                        key={rcpt.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/20 px-3 py-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground">
                              Receipt {order.receipts.length > 1 ? `#${idx + 1}` : 'Ready'}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              Uploaded {new Date(rcpt.created_at).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          disabled={isDownloading}
                          onClick={() => void handleDownload(rcpt.id, order.reference_number)}
                          className="h-9 text-xs font-semibold shrink-0"
                        >
                          {isDownloading ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                              Downloading…
                            </>
                          ) : (
                            <>
                              <Download className="h-3.5 w-3.5 mr-1.5" />
                              Download Receipt
                            </>
                          )}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-lg px-3 py-2">
                  Receipt not uploaded yet. Your parcel is currently{' '}
                  <strong>{STATUS_LABELS[order.tracking_status] || order.tracking_status}</strong>{' '}
                  — please check back shortly.
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
