import { useEffect, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { supabase } from '@/lib/supabase';
import { DispatchForm } from '@/components/seller/DispatchForm';
import { BuyerReceiptDownloadCard } from '@/components/order/BuyerReceiptDownloadCard';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { isOrderLinkCode, orderAvatarPath } from '@/lib/orderAvatar';
import { paymentCodeRejection } from '@/lib/paymentCode';
import { trackBuyerOrderSubmit } from '@/lib/analytics';
import type { CreateParcelInput } from '@/hooks/useParcels';
import type { Destination } from '@/types/database';
import {
  CheckCircle2,
  Loader2,
  PackageCheck,
  ShieldCheck,
  AlertCircle,
  ShoppingCart,
  MessageSquareHeart,
  AlertTriangle,
  Heart,
  ArrowLeft,
  FileText,
  Copy,
  Check,
} from 'lucide-react';

export const Route = createFileRoute('/order/$code')({
  head: () => ({
    meta: [
      { title: 'Send Your Delivery Details — Pata Parcel' },
      { name: 'description', content: 'Fill in your delivery details so your seller can dispatch your parcel with Pata Parcel.' },
      { property: 'og:title', content: 'Send Your Delivery Details — Pata Parcel' },
      { property: 'og:description', content: 'Fill in your delivery details so your seller can dispatch your parcel with Pata Parcel.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary' },
      { name: 'robots', content: 'noindex' },
    ],
  }),
  component: BuyerOrderPage,
});

type Seller = { business_name: string | null; owner_name: string; location: string | null };
type Mode = 'choose' | 'order' | 'note' | 'receipt';
type NoteType = 'complaint' | 'thankyou';

function BuyerOrderPage() {
  const { code } = Route.useParams();
  const [seller, setSeller] = useState<Seller | null | undefined>(undefined);
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [doneRef, setDoneRef] = useState<string | null>(null);
  const [copiedOrderCode, setCopiedOrderCode] = useState(false);
  const [copiedPageLink, setCopiedPageLink] = useState(false);

  // Mode: choose | order | note
  const [mode, setMode] = useState<Mode>('choose');

  // Note form state
  const [noteType, setNoteType] = useState<NoteType>('complaint');
  const [noteName, setNoteName] = useState('');
  const [notePhone, setNotePhone] = useState('');
  const [noteMessage, setNoteMessage] = useState('');
  const [noteSubmitting, setNoteSubmitting] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteDone, setNoteDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrlToRevoke: string | null = null;
    setSeller(undefined);
    setAvatarUrl(undefined);
    setLoadError(null);

    const load = async () => {
      try {
        const { data, error } = await supabase.rpc('get_order_seller', { _code: code });
        if (cancelled) return;
        if (error) {
          console.error('Failed to load order seller:', error);
          setLoadError(error.message || 'Could not load order details.');
          setSeller(null);
          return;
        }
        setSeller((data as Seller[] | null)?.[0] ?? null);
      } catch (err) {
        console.error('Error loading order seller:', err);
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Network error while loading order.');
          setSeller(null);
        }
      }
    };

    const loadAvatar = async () => {
      if (!isOrderLinkCode(code)) return;
      try {
        const { data: rawPath, error } = await supabase.rpc('get_order_seller_avatar', { _code: code });
        if (cancelled || error || !rawPath) return;
        const path = orderAvatarPath(rawPath);
        if (!path) return;

        const { data: signed } = await supabase.storage.from('receipts').createSignedUrl(path, 3600);
        if (cancelled) return;
        if (signed?.signedUrl) {
          setAvatarUrl(signed.signedUrl);
          return;
        }

        const { data: blob } = await supabase.storage.from('receipts').download(path);
        if (!cancelled && blob) {
          objectUrlToRevoke = URL.createObjectURL(blob);
          setAvatarUrl(objectUrlToRevoke);
        }
      } catch {
        // Silently fall back to seller initials if avatar is unavailable
      }
    };

    const loadDestinations = async () => {
      try {
        const { data, error } = await supabase
          .from('destinations')
          .select('*')
          .eq('is_active', true)
          .order('name');
        if (!cancelled && !error && data) {
          setDestinations(data as Destination[]);
        }
      } catch (err) {
        console.error('Error loading destinations:', err);
      }
    };

    load();
    loadAvatar();
    loadDestinations();

    return () => {
      cancelled = true;
      if (objectUrlToRevoke) {
        URL.revokeObjectURL(objectUrlToRevoke);
      }
    };
  }, [code, retryCount]);

  const sellerName = seller ? seller.business_name || seller.owner_name : '';

  const submit = async (input: CreateParcelInput) => {
    const { data, error } = await supabase.rpc('submit_buyer_order', {
      _code: code,
      _buyer_name: input.buyer_name,
      _buyer_phone: input.buyer_phone,
      _destination: input.destination,
      _sending_method: input.sending_method,
      _psv_sacco: input.psv_sacco ?? '',
      _pick_point: input.pick_point ?? '',
      _package_type: input.package_type,
      _package_description: input.package_description ?? '',
      _sending_fee: input.sending_fee,
      _goods_amount: input.goods_amount ?? 0,
      _payment_code: input.payment_code ?? '',
      _product_image_url: input.product_image_url ?? null,
    });
    const rejection = paymentCodeRejection(data);
    if (rejection) return { data: null, error: new Error(rejection) };
    if (!error && typeof data === 'string') {
      setDoneRef(data);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      trackBuyerOrderSubmit({
        destination: input.destination,
        sending_method: input.sending_method,
        package_type: input.package_type,
        goods_amount: input.goods_amount ?? null,
        sending_fee: input.sending_fee,
      });
    }
    return { data, error };
  };

  const submitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setNoteError(null);

    if (!noteName.trim()) {
      setNoteError('Please enter your name.');
      return;
    }
    if (!notePhone.trim()) {
      setNoteError('Please enter your phone number.');
      return;
    }
    if (!noteMessage.trim()) {
      setNoteError('Please write your message.');
      return;
    }

    setNoteSubmitting(true);
    try {
      const { error } = await supabase.rpc('submit_buyer_note' as any, {
        _code: code,
        _buyer_name: noteName.trim(),
        _buyer_phone: notePhone.trim(),
        _note_type: noteType,
        _note_message: noteMessage.trim(),
      });
      if (error) {
        setNoteError(error.message || 'Could not send your note. Please try again.');
      } else {
        setNoteDone(true);
      }
    } catch (err: any) {
      setNoteError(err.message || 'Network error. Please try again.');
    } finally {
      setNoteSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-muted/20">
      <header className="border-b-4 border-secondary bg-primary px-4 py-4 text-primary-foreground">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <img src="/logo.jpg" alt="Pata Parcel" className="h-11 w-11 rounded-full border-2 border-secondary object-cover" />
          <div className="min-w-0">
            <p className="text-lg font-extrabold leading-tight">Pata Parcel</p>
            <p className="text-xs opacity-90">Delivering Trust, Every Time.</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg space-y-4 px-4 py-5">
        {seller === undefined ? (
          <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : seller === null ? (
          <div className="rounded-2xl border border-destructive/30 bg-card p-6 text-center shadow-md">
            <AlertCircle className="mx-auto mb-2 h-10 w-10 text-destructive" />
            <h1 className="text-lg font-bold text-foreground">
              {loadError ? 'Could not load this order link' : "This order link isn't valid"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {loadError || 'Ask your seller to send you their Pata Parcel link again.'}
            </p>
            {loadError && (
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="mt-4 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                Try again
              </button>
            )}
          </div>
        ) : doneRef ? (
          /* ── Order submitted success ── */
          <>
            {/* ── Eye-catching Roll-Down Banner ── */}
            <div
              role="alert"
              aria-live="polite"
              className="relative overflow-hidden animate-banner-roll-down banner-glow rounded-2xl border-2 border-[#E5C34A] p-5 text-center text-slate-950 transition-all shadow-xl"
              style={{ backgroundColor: '#FFDF6A' }}
            >
              {/* Shimmer light sweep to attract attention */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -top-6 -bottom-6 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-banner-shine"
              />
              <div className="relative z-10 flex items-center justify-center gap-1.5 mb-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-950 text-[#FFDF6A] shadow-xs">
                  <FileText className="h-4 w-4 stroke-[2.5]" />
                </span>
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-900 bg-black/10 px-3 py-0.5 rounded-full">
                  Receipt Notice
                </span>
              </div>
              <p className="relative z-10 text-base sm:text-lg font-black leading-snug tracking-tight text-slate-950">
                Please download your <span className="underline decoration-slate-950 decoration-2 underline-offset-2">RECEIPT</span> on the same link tomorrow
              </p>
              <p className="relative z-10 mt-3 text-sm font-extrabold tracking-wide text-slate-900">
                Thankyou
              </p>

              <div className="relative z-10 mt-3 flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      void navigator.clipboard.writeText(window.location.href).then(() => {
                        setCopiedPageLink(true);
                        setTimeout(() => setCopiedPageLink(false), 2500);
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-950 hover:bg-slate-900 text-[#FFDF6A] font-bold text-xs px-3.5 py-1.5 shadow-sm transition active:scale-95 cursor-pointer"
                  title="Copy this order link to return tomorrow"
                >
                  {copiedPageLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedPageLink ? 'Link Copied!' : 'Copy Link for Tomorrow'}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-primary/30 bg-card p-6 text-center shadow-md">
              <CheckCircle2 className="mx-auto mb-3 h-14 w-14 text-primary" />
              <h1 className="text-xl font-extrabold text-foreground">Order details sent!</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">{sellerName}</span> will verify your payment and dispatch your parcel through Pata Parcel.
              </p>
              <p className="mt-4 text-xs text-muted-foreground">Your order code</p>
              <p className="font-mono text-lg font-bold text-primary">{doneRef}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 gap-1.5"
                onClick={() => {
                  void navigator.clipboard.writeText(doneRef).then(() => {
                    setCopiedOrderCode(true);
                    setTimeout(() => setCopiedOrderCode(false), 2500);
                  });
                }}
              >
                {copiedOrderCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedOrderCode ? 'Copied' : 'Copy Order Code'}
              </Button>
            </div>
          </>
        ) : noteDone ? (
          /* ── Note submitted success ── */
          <div className="rounded-2xl border border-primary/30 bg-card p-6 text-center shadow-md">
            {noteType === 'thankyou' ? (
              <Heart className="mx-auto mb-3 h-14 w-14 text-pink-500" />
            ) : (
              <CheckCircle2 className="mx-auto mb-3 h-14 w-14 text-primary" />
            )}
            <h1 className="text-xl font-extrabold text-foreground">
              {noteType === 'thankyou' ? 'Thank you sent! 🎉' : 'Your complaint has been sent!'}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {noteType === 'thankyou'
                ? `${sellerName} will see your kind words. Thank you for the love!`
                : `${sellerName} has received your complaint and will follow up with you.`}
            </p>
          </div>
        ) : (
          <>
            {/* ── Seller info card ── */}
            <div className="rounded-2xl border border-border/90 bg-card p-4 shadow-md">
              <div className="flex items-center gap-3">
                <Avatar className="h-16 w-16 border border-border">
                  {avatarUrl && (
                    <AvatarImage src={avatarUrl} alt={`${sellerName} profile picture`} className="object-cover" />
                  )}
                  <AvatarFallback className="text-lg font-bold text-primary">
                    {sellerName.trim().split(/\s+/).slice(0, 2).map((name) => name.charAt(0)).join('').toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">You're connecting with</p>
                  <h1 className="mt-0.5 break-words text-xl font-extrabold text-foreground">{sellerName}</h1>
                  {seller.location && <p className="break-words text-xs text-muted-foreground">{seller.location}</p>}
                </div>
              </div>
              <div className="mt-3 flex gap-3 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1"><PackageCheck className="h-3.5 w-3.5 text-primary" /> Tracked delivery</span>
                <span className="flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-primary" /> Payment checked by seller</span>
              </div>
            </div>

            {/* ── Mode chooser (always visible unless a mode is active on mobile) ── */}
            {mode === 'choose' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setMode('order')}
                  className="flex flex-col items-center gap-2 rounded-2xl border-2 border-primary/30 bg-card p-5 text-center shadow-sm transition hover:border-primary hover:shadow-md active:scale-95"
                >
                  <ShoppingCart className="h-9 w-9 text-primary" />
                  <span className="text-sm font-bold text-foreground">Order Goods</span>
                  <span className="text-[11px] text-muted-foreground leading-snug">Send your delivery details to this seller</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('receipt')}
                  className="flex flex-col items-center gap-2 rounded-2xl border-2 border-emerald-500/30 bg-card p-5 text-center shadow-sm transition hover:border-emerald-600 hover:shadow-md active:scale-95"
                >
                  <FileText className="h-9 w-9 text-emerald-600" />
                  <span className="text-sm font-bold text-foreground">Download Receipt</span>
                  <span className="text-[11px] text-muted-foreground leading-snug">Get your courier receipt using your phone number</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('note')}
                  className="flex flex-col items-center gap-2 rounded-2xl border-2 border-secondary/40 bg-card p-5 text-center shadow-sm transition hover:border-secondary hover:shadow-md active:scale-95"
                >
                  <MessageSquareHeart className="h-9 w-9 text-secondary" />
                  <span className="text-sm font-bold text-foreground">Send a Note</span>
                  <span className="text-[11px] text-muted-foreground leading-snug">Complaint or thank‑you message</span>
                </button>
              </div>
            )}

            {/* ── Download Receipt ── */}
            {mode === 'receipt' && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMode('choose')}
                  className="gap-1.5 border-border bg-card font-semibold text-foreground shadow-xs hover:bg-muted"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <BuyerReceiptDownloadCard orderLinkCode={code} sellerName={sellerName} />
              </>
            )}

            {/* ── Order form ── */}
            {mode === 'order' && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMode('choose')}
                  className="gap-1.5 border-border bg-card font-semibold text-foreground shadow-xs hover:bg-muted"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <DispatchForm mode="buyer" destinations={destinations} onSubmit={submit} />
              </>
            )}

            {/* ── Note form ── */}
            {mode === 'note' && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMode('choose')}
                  className="gap-1.5 border-border bg-card font-semibold text-foreground shadow-xs hover:bg-muted"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>

                <div className="rounded-2xl border border-border/90 bg-card p-5 shadow-md space-y-4">
                  <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                    <MessageSquareHeart className="h-5 w-5 text-secondary" />
                    Send a Note to {sellerName}
                  </h2>

                  {/* Note type toggle */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNoteType('complaint')}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border-2 py-2.5 text-xs font-semibold transition ${
                        noteType === 'complaint'
                          ? 'border-destructive bg-destructive/10 text-destructive'
                          : 'border-border bg-muted/30 text-muted-foreground hover:border-destructive/40'
                      }`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Complaint
                    </button>
                    <button
                      type="button"
                      onClick={() => setNoteType('thankyou')}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border-2 py-2.5 text-xs font-semibold transition ${
                        noteType === 'thankyou'
                          ? 'border-pink-400 bg-pink-50 text-pink-600 dark:bg-pink-950/40 dark:text-pink-400'
                          : 'border-border bg-muted/30 text-muted-foreground hover:border-pink-300'
                      }`}
                    >
                      <Heart className="h-3.5 w-3.5" />
                      Thank You
                    </button>
                  </div>

                  <form onSubmit={submitNote} className="space-y-3">
                    {noteError && (
                      <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-2.5 text-xs text-destructive">
                        {noteError}
                      </div>
                    )}

                    <div className="space-y-1">
                      <label htmlFor="note_name" className="block text-xs font-medium text-foreground">
                        Your Name *
                      </label>
                      <input
                        id="note_name"
                        type="text"
                        required
                        placeholder="e.g. Grace Wanjiku"
                        value={noteName}
                        onChange={(e) => setNoteName(e.target.value)}
                        className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="note_phone" className="block text-xs font-medium text-foreground">
                        Your Phone Number *
                      </label>
                      <input
                        id="note_phone"
                        type="tel"
                        required
                        placeholder="e.g. 0712 345 678"
                        value={notePhone}
                        onChange={(e) => setNotePhone(e.target.value)}
                        className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="note_message" className="block text-xs font-medium text-foreground">
                        {noteType === 'thankyou' ? 'Your Message *' : 'Describe the Issue *'}
                      </label>
                      <textarea
                        id="note_message"
                        required
                        rows={4}
                        placeholder={
                          noteType === 'thankyou'
                            ? 'e.g. My package arrived safely, great service!'
                            : 'e.g. Package not received, wrong size delivered…'
                        }
                        value={noteMessage}
                        onChange={(e) => setNoteMessage(e.target.value)}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 resize-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={noteSubmitting}
                      className={`w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition disabled:opacity-60 ${
                        noteType === 'thankyou'
                          ? 'bg-pink-500 text-white hover:bg-pink-600'
                          : 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                      }`}
                    >
                      {noteSubmitting ? (
                        <><Loader2 className="h-4 w-4 animate-spin" /> Sending…</>
                      ) : noteType === 'thankyou' ? (
                        <><Heart className="h-4 w-4" /> Send Thank You</>
                      ) : (
                        <><AlertTriangle className="h-4 w-4" /> Submit Complaint</>
                      )}
                    </button>
                  </form>
                </div>
              </>
            )}
          </>
        )}
        <p className="pt-2 text-center text-[11px] text-muted-foreground">
          Powered by <Link to="/" className="font-semibold text-primary">Pata Parcel Kenya</Link>
        </p>
      </main>
    </div>
  );
}
