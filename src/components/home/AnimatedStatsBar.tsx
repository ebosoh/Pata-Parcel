import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Package,
  Building2,
  Smile,
  MapPin,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface StatConfig {
  id: 'downloads' | 'parcels' | 'saccos' | 'buyers' | 'counties';
  label: string;
  sublabel: string;
  baseline: number;
  suffix: string;
  formatComma?: boolean;
  isLive?: boolean;
  accent: 'gold' | 'emerald';
  icon: React.ComponentType<{ className?: string }>;
}

const STATS: StatConfig[] = [
  {
    id: 'downloads',
    label: 'App Downloads',
    sublabel: 'Active sellers on mobile',
    baseline: 700,
    suffix: '+',
    formatComma: false,
    isLive: true,
    accent: 'emerald',
    icon: Download,
  },
  {
    id: 'parcels',
    label: 'Parcels Dispatched',
    sublabel: 'Delivered countrywide',
    baseline: 10000,
    suffix: '+',
    formatComma: true,
    isLive: true,
    accent: 'gold',
    icon: Package,
  },
  {
    id: 'saccos',
    label: 'Partner SACCOs',
    sublabel: 'Verified route offices',
    baseline: 100,
    suffix: '+',
    formatComma: false,
    accent: 'emerald',
    icon: Building2,
  },
  {
    id: 'buyers',
    label: 'Happy Buyers',
    sublabel: 'Proof sent on WhatsApp',
    baseline: 1000,
    suffix: '+',
    formatComma: true,
    isLive: true,
    accent: 'gold',
    icon: Smile,
  },
  {
    id: 'counties',
    label: 'County Reach',
    sublabel: 'Across 47 counties',
    baseline: 30,
    suffix: '+',
    formatComma: false,
    accent: 'emerald',
    icon: MapPin,
  },
];

type StatTargets = Record<StatConfig['id'], number>;

const INITIAL_TARGETS: StatTargets = {
  downloads: 700,
  parcels: 10000,
  saccos: 100,
  buyers: 1000,
  counties: 30,
};

function sanitizeCount(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < fallback) return fallback;
  return Math.floor(num);
}

export function AnimatedStatsBar() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [targets, setTargets] = useState<StatTargets>(INITIAL_TARGETS);
  const [displayCounts, setDisplayCounts] = useState<StatTargets>({
    downloads: 0,
    parcels: 0,
    saccos: 0,
    buyers: 0,
    counties: 0,
  });
  const [liveConnected, setLiveConnected] = useState(false);
  const prevDisplayRef = useRef<StatTargets>({
    downloads: 0,
    parcels: 0,
    saccos: 0,
    buyers: 0,
    counties: 0,
  });

  // Start counting when visible in viewport
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setHasStarted(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );

    if (containerRef.current) {
      observer.observe(containerRef.current);
    }

    const fallbackTimer = setTimeout(() => {
      setHasStarted(true);
    }, 350);

    return () => {
      observer.disconnect();
      clearTimeout(fallbackTimer);
    };
  }, []);

  // Fetch live aggregate counts from Supabase RPC (starts from current baselines)
  useEffect(() => {
    let cancelled = false;

    const fetchLiveStats = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const { data, error } = await supabase.rpc('get_public_homepage_stats' as never);
        if (cancelled || error || !data || typeof data !== 'object') return;

        const payload = data as Partial<Record<StatConfig['id'], unknown>>;
        setLiveConnected(true);
        setTargets((prev) => ({
          downloads: sanitizeCount(payload.downloads, Math.max(INITIAL_TARGETS.downloads, prev.downloads)),
          parcels: sanitizeCount(payload.parcels, Math.max(INITIAL_TARGETS.parcels, prev.parcels)),
          saccos: sanitizeCount(payload.saccos, Math.max(INITIAL_TARGETS.saccos, prev.saccos)),
          buyers: sanitizeCount(payload.buyers, Math.max(INITIAL_TARGETS.buyers, prev.buyers)),
          counties: sanitizeCount(payload.counties, Math.max(INITIAL_TARGETS.counties, prev.counties)),
        }));
      } catch {
        // Silently keep baseline figures when offline or before migration is applied
      }
    };

    void fetchLiveStats();
    const interval = window.setInterval(() => {
      void fetchLiveStats();
    }, 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  // Smoothly animate from previous displayed values to latest targets
  useEffect(() => {
    if (!hasStarted) return;

    const from = { ...prevDisplayRef.current };
    const isInitialRoll = from.parcels === 0;
    const duration = isInitialRoll ? 2100 : 900;
    const startTime = performance.now();
    let animationFrameId: number;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const rawProgress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - rawProgress, 3);

      const next: StatTargets = {
        downloads: Math.round(from.downloads + (targets.downloads - from.downloads) * eased),
        parcels: Math.round(from.parcels + (targets.parcels - from.parcels) * eased),
        saccos: Math.round(from.saccos + (targets.saccos - from.saccos) * eased),
        buyers: Math.round(from.buyers + (targets.buyers - from.buyers) * eased),
        counties: Math.round(from.counties + (targets.counties - from.counties) * eased),
      };

      prevDisplayRef.current = next;
      setDisplayCounts(next);

      if (rawProgress < 1) {
        animationFrameId = requestAnimationFrame(tick);
      }
    };

    animationFrameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationFrameId);
  }, [hasStarted, targets]);

  return (
    <div ref={containerRef} className="w-full">
      <div className="relative overflow-hidden rounded-3xl border border-[#4c7f22]/50 bg-gradient-to-br from-[#162b09] via-[#1f3b0f] to-[#112207] shadow-[0_24px_70px_-15px_rgba(22,43,9,0.55)]">
        {/* Top corporate gold-to-emerald luminous bar */}
        <div className="h-[3px] w-full bg-gradient-to-r from-emerald-500/40 via-[#f2c94c] to-lime-400/70" />

        {/* Ambient interior spotlights */}
        <div className="pointer-events-none absolute -top-24 left-1/4 h-56 w-72 rounded-full bg-lime-400/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-1/4 h-56 w-72 rounded-full bg-[#f2c94c]/15 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.9) 1px, transparent 0)',
            backgroundSize: '24px 24px',
          }}
        />

        <div className="relative z-10 p-4 sm:p-6 lg:p-7">
          {/* Executive Header Strip */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5">
            <div className="inline-flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-lime-400" />
              </span>
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-lime-200/95">
                {liveConnected ? 'Live Platform Metrics' : 'Trusted Scale Across Kenya'}
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#f2c94c]/30 bg-white/[0.06] px-3 py-1 text-[10px] sm:text-[11px] font-semibold text-[#f8e18d] backdrop-blur-sm">
              <ShieldCheck className="h-3.5 w-3.5 text-[#f2c94c]" />
              <span>Verified Countrywide Dispatch Network</span>
            </div>
          </div>

          {/* 5 Elevated Stat Tiles — single row on desktop (lg+) */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
            {STATS.map((stat, index) => {
              const Icon = stat.icon;
              const currentVal = displayCounts[stat.id];
              const displayVal = stat.formatComma
                ? currentVal.toLocaleString()
                : currentVal.toString();
              const isGold = stat.accent === 'gold';
              const isLastOddMobile = index === STATS.length - 1;

              return (
                <div
                  key={stat.id}
                  className={`group relative flex flex-col items-center justify-between rounded-2xl border border-white/12 bg-gradient-to-b from-white/[0.09] to-white/[0.03] px-3 py-4 sm:px-4 sm:py-5 text-center backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:border-[#f2c94c]/55 hover:from-white/[0.14] hover:to-white/[0.05] hover:shadow-[0_14px_30px_-10px_rgba(0,0,0,0.45)] ${
                    isLastOddMobile ? 'col-span-2 md:col-span-1' : ''
                  }`}
                >
                  {/* Subtle top tile accent hairline */}
                  <div
                    className={`pointer-events-none absolute inset-x-4 top-0 h-[2px] rounded-full transition-opacity duration-300 opacity-75 group-hover:opacity-100 ${
                      isGold
                        ? 'bg-gradient-to-r from-transparent via-[#f2c94c] to-transparent'
                        : 'bg-gradient-to-r from-transparent via-lime-400 to-transparent'
                    }`}
                  />

                  {/* Icon + Live Indicator */}
                  <div className="relative mb-3 flex items-center justify-center">
                    <div
                      className={`flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-xl border shadow-inner transition-transform duration-300 group-hover:scale-105 ${
                        isGold
                          ? 'border-[#f2c94c]/40 bg-[#f2c94c]/15 text-[#f7da73]'
                          : 'border-lime-400/35 bg-lime-400/15 text-lime-300'
                      }`}
                    >
                      <Icon className="h-5 w-5 sm:h-[22px] sm:w-[22px]" />
                    </div>
                  </div>

                  {/* Animated Tabular Number */}
                  <div className="flex items-baseline justify-center tabular-nums">
                    <span className="text-[1.75rem] sm:text-[2rem] lg:text-[2.1rem] font-black tracking-tight text-white leading-none drop-shadow-sm">
                      {displayVal}
                    </span>
                    <span
                      className={`ml-0.5 text-xl sm:text-2xl font-black leading-none ${
                        isGold ? 'text-[#f2c94c]' : 'text-lime-400'
                      }`}
                    >
                      {stat.suffix}
                    </span>
                  </div>

                  {/* Label */}
                  <span className="mt-2 text-xs sm:text-sm font-extrabold tracking-tight text-white">
                    {stat.label}
                  </span>

                  {/* Sublabel */}
                  <span className="mt-0.5 text-[10px] sm:text-[11px] font-medium text-lime-100/70">
                    {stat.sublabel}
                  </span>

                  {/* Live Counting Micro-Badge for dynamic metrics */}
                  {stat.isLive && (
                    <span className="mt-2.5 inline-flex items-center gap-1 rounded-full border border-lime-400/25 bg-lime-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-lime-200">
                      <TrendingUp className="h-2.5 w-2.5 text-lime-300" />
                      Counting Live
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
