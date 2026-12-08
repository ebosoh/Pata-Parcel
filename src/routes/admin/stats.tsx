import { useEffect, useMemo, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, Loader2, Printer, Store } from 'lucide-react';

export const Route = createFileRoute('/admin/stats')({
  head: () => ({
    meta: [
      { title: 'Platform Statistics — Pata Parcel Admin' },
      { name: 'description', content: 'Parcel, seller, and destination statistics for Pata Parcel admins.' },
      { property: 'og:title', content: 'Platform Statistics — Pata Parcel Admin' },
      { property: 'og:description', content: 'Parcel, seller, and destination statistics for Pata Parcel admins.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary' },
    ],
  }),
  component: StatsPage,
});

type Period = 'day' | 'week' | 'month' | 'year' | 'all';
const PERIODS: { v: Period; label: string; days: number | null }[] = [
  { v: 'day', label: 'Today', days: 1 },
  { v: 'week', label: '7 days', days: 7 },
  { v: 'month', label: '30 days', days: 30 },
  { v: 'year', label: '12 months', days: 365 },
  { v: 'all', label: 'All time', days: null },
];

interface P { id: string; reference_number: string; seller_id: string; destination: string; sending_method: string; num_packages: number; total_sending_fee: number; platform_fee: number; platform_fee_paid: boolean; tracking_status: string; payment_status: string; created_at: string }
interface C { id: string; seller_id: string; destination: string; status: string; issue_description: string; created_at: string }
interface Pr { id: string; owner_name: string; business_name: string | null }

const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;

function countBy<X>(rows: X[], key: (r: X) => string) {
  const m = new Map<string, number>();
  rows.forEach(r => m.set(key(r), (m.get(key(r)) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

const MAX_ITEMS_PER_CARD = 10;

function Bars({ title, data }: { title: string; data: [string, number][] }) {
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [data]);

  const totalItems = data.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / MAX_ITEMS_PER_CARD));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (safePage - 1) * MAX_ITEMS_PER_CARD;
  const visibleData = data.slice(startIdx, startIdx + MAX_ITEMS_PER_CARD);
  const startItem = totalItems === 0 ? 0 : startIdx + 1;
  const endItem = Math.min(startIdx + MAX_ITEMS_PER_CARD, totalItems);

  const max = Math.max(1, ...data.map(d => d[1]));

  return (
    <Card className="p-4 break-inside-avoid flex flex-col justify-between">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{title}</h2>
          {totalItems > 0 && (
            <span className="text-[11px] text-muted-foreground">
              {startItem}–{endItem} of {totalItems}
            </span>
          )}
        </div>

        {totalItems === 0 ? (
          <p className="text-xs text-muted-foreground">No data for this period.</p>
        ) : (
          <ul className="space-y-1.5">
            {visibleData.map(([k, v]) => (
              <li key={k} className="text-xs">
                <div className="flex justify-between gap-2">
                  <span className="truncate">{k}</span>
                  <span className="font-semibold shrink-0">{v}</span>
                </div>
                <div className="h-1.5 rounded bg-muted">
                  <div
                    className="h-1.5 rounded bg-primary"
                    style={{ width: `${(v / max) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {totalPages > 1 && (
        <div className="mt-3 pt-2.5 border-t border-border/60 flex items-center justify-between gap-2 text-xs print:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPage(Math.max(1, safePage - 1))}
            disabled={safePage <= 1}
            className="h-7 px-2 text-xs cursor-pointer"
            aria-label={`Previous page for ${title}`}
          >
            <ChevronLeft className="h-3.5 w-3.5 mr-0.5" />
            Prev
          </Button>

          <span className="text-[11px] font-medium text-muted-foreground">
            Page <strong className="text-foreground">{safePage}</strong> of{' '}
            <strong className="text-foreground">{totalPages}</strong>
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPage(Math.min(totalPages, safePage + 1))}
            disabled={safePage >= totalPages}
            className="h-7 px-2 text-xs cursor-pointer"
            aria-label={`Next page for ${title}`}
          >
            Next
            <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
          </Button>
        </div>
      )}
    </Card>
  );
}

function StatsPage() {
  const { profile, loading: authLoading } = useAuth();
  const [period, setPeriod] = useState<Period>('month');
  const [loading, setLoading] = useState(true);
  const [parcels, setParcels] = useState<P[]>([]);
  const [complaints, setComplaints] = useState<C[]>([]);
  const [profiles, setProfiles] = useState<Pr[]>([]);
  const isAdmin = profile?.role === 'pap_admin';
  const [generatedAt, setGeneratedAt] = useState('');
  useEffect(() => { setGeneratedAt(new Date().toLocaleString()); }, [parcels]);

  useEffect(() => {
    if (!isAdmin) return;
    const days = PERIODS.find(p => p.v === period)!.days;
    const since = days ? new Date(Date.now() - days * 86400000).toISOString() : '1970-01-01';
    setLoading(true);
    Promise.all([
      supabase.from('parcels').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(5000),
      supabase.from('complaints').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(1000),
      supabase.from('profiles').select('id, owner_name, business_name'),
    ]).then(([a, c, d]) => {
      setParcels((a.data as P[]) ?? []);
      setComplaints((c.data as C[]) ?? []);
      setProfiles((d.data as Pr[]) ?? []);
      setLoading(false);
    });
  }, [period, isAdmin]);

  const nameOf = useMemo(() => {
    const m = new Map(profiles.map(p => [p.id, p.business_name || p.owner_name || 'Unnamed']));
    return (id: string) => m.get(id) ?? 'Unknown';
  }, [profiles]);

  const daily = useMemo(
    () => countBy(parcels, p => p.created_at.slice(0, 10)).sort((a, b) => b[0].localeCompare(a[0])),
    [parcels],
  );
  const byDestination = useMemo(() => countBy(parcels, p => p.destination), [parcels]);
  const bySeller = useMemo(() => countBy(parcels, p => nameOf(p.seller_id)), [parcels, nameOf]);
  const byMethod = useMemo(
    () => countBy(parcels, p => p.sending_method.replace(/_/g, ' ')),
    [parcels],
  );
  const byTrackingStatus = useMemo(
    () => countBy(parcels, p => p.tracking_status.replace(/_/g, ' ')),
    [parcels],
  );
  const byPaymentStatus = useMemo(() => countBy(parcels, p => p.payment_status), [parcels]);

  if (!authLoading && !profile) {
    return <AppShell role="seller"><p className="py-10 text-center text-sm text-muted-foreground">Please sign in with an admin account to view statistics.</p></AppShell>;
  }
  if (!authLoading && profile && !isAdmin) {
    return <AppShell role={profile.role as any}><p className="py-10 text-center text-sm text-muted-foreground">Only Pata Parcel admins can open this page.</p></AppShell>;
  }

  const pkgs = parcels.reduce((s, p) => s + p.num_packages, 0);
  const sumFee = (pred: (p: P) => boolean) => parcels.filter(pred).reduce((s, p) => s + Number(p.total_sending_fee), 0);
  const payStats: [string, string, string][] = [
    ['Paid', kes(sumFee(p => p.payment_status === 'paid')), `${parcels.filter(p => p.payment_status === 'paid').length} parcels`],
    ['Unpaid', kes(sumFee(p => p.payment_status === 'unpaid')), `${parcels.filter(p => p.payment_status === 'unpaid').length} parcels`],
    ['Pay on delivery', kes(sumFee(p => p.payment_status === 'pay_on_delivery')), `${parcels.filter(p => p.payment_status === 'pay_on_delivery').length} parcels`],
    ['Platform fees collected', kes(parcels.filter(p => p.platform_fee_paid).reduce((s, p) => s + Number(p.platform_fee), 0)), `${parcels.filter(p => p.platform_fee_paid).length} parcels`],
    ['Platform fees pending', kes(parcels.filter(p => !p.platform_fee_paid).reduce((s, p) => s + Number(p.platform_fee), 0)), `${parcels.filter(p => !p.platform_fee_paid).length} parcels`],
  ];
  const label = PERIODS.find(p => p.v === period)!.label;
  const kpis: [string, string][] = [
    ['Parcels', String(parcels.length)],
    ['Packages', String(pkgs)],
    ['Delivered', String(parcels.filter(p => p.tracking_status === 'delivered').length)],
    ['Active sellers', String(new Set(parcels.map(p => p.seller_id)).size)],
    ['Sending fees', kes(parcels.reduce((s, p) => s + Number(p.total_sending_fee), 0))],
    ['Platform fees', kes(parcels.reduce((s, p) => s + Number(p.platform_fee), 0))],
    ['Issues raised', String(complaints.length)],
    ['Open issues', String(complaints.filter(c => c.status === 'open').length)],
  ];

  return (
    <AppShell role="pap_admin">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">Platform Statistics</h1>
            <p className="text-xs text-muted-foreground">Period: {label} · generated {generatedAt}</p>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            {PERIODS.map(p => (
              <Button key={p.v} size="sm" variant={period === p.v ? 'default' : 'outline'} onClick={() => setPeriod(p.v)}>{p.label}</Button>
            ))}
            <Button size="sm" variant="secondary" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Save as PDF</Button>
            <Button size="sm" variant="outline" asChild>
              <Link to="/admin/sellers">
                <Store className="mr-1 h-4 w-4 text-primary" /> Sellers Directory
              </Link>
            </Button>
          </div>
        </div>
        {loading ? <Loader2 className="mx-auto h-6 w-6 animate-spin" /> : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {kpis.map(([k, v]) => <Card key={k} className="p-3"><p className="text-xs text-muted-foreground">{k}</p><p className="text-lg font-bold">{v}</p></Card>)}
            </div>
            <div>
              <h2 className="mb-2 text-sm font-semibold">Payments</h2>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                {payStats.map(([k, v, sub]) => (
                  <Card key={k} className="p-3">
                    <p className="text-xs text-muted-foreground">{k}</p>
                    <p className="text-lg font-bold">{v}</p>
                    <p className="text-[11px] text-muted-foreground">{sub}</p>
                  </Card>
                ))}
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Bars title="Parcels per day" data={daily} />
              <Bars title="Parcels by destination" data={byDestination} />
              <Bars title="Parcels by seller" data={bySeller} />
              <Bars title="Parcels by sending method" data={byMethod} />
              <Bars title="Tracking status" data={byTrackingStatus} />
              <Bars title="Payment status" data={byPaymentStatus} />
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
