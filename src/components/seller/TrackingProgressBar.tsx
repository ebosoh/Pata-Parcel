import { Check, Clock, Truck, PackageCheck, Send } from 'lucide-react';
import { getSelfDispatchTargetName } from '@/lib/sellerCategories';
import type { SendingMethod, TrackingStatus } from '@/types/database';

interface TrackingProgressBarProps {
  status: TrackingStatus;
  sendingMethod?: SendingMethod | string | null;
  psvSacco?: string | null;
  className?: string;
  compact?: boolean;
}

const PAP_STAGES: {
  key: TrackingStatus;
  step: number;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    key: 'dispatched_to_pap',
    step: 1,
    label: 'Dispatched to Pata-Parcel',
    shortLabel: 'Dispatched',
    icon: Send,
  },
  {
    key: 'sorting',
    step: 2,
    label: 'Sorting at PAP',
    shortLabel: 'Sorting',
    icon: Clock,
  },
  {
    key: 'on_transit',
    step: 3,
    label: 'On Transit to Buyer',
    shortLabel: 'On Transit',
    icon: Truck,
  },
  {
    key: 'delivered',
    step: 4,
    label: 'Delivered',
    shortLabel: 'Delivered',
    icon: PackageCheck,
  },
];

function getStageStep(status: TrackingStatus): number {
  switch (status) {
    case 'awaiting_verification':
      return 0;
    case 'dispatched_to_pap':
      return 1;
    case 'sorting':
      return 2;
    case 'on_transit':
      return 3;
    case 'delivered':
      return 4;
    default:
      return 1;
  }
}

export function TrackingProgressBar({
  status,
  sendingMethod,
  psvSacco,
  className = '',
  compact = false,
}: TrackingProgressBarProps) {
  if (status === 'sent') {
    const saccoTarget = getSelfDispatchTargetName({
      sending_method: sendingMethod ?? null,
      psv_sacco: psvSacco ?? null,
    });
    const selfStages = [
      {
        key: 'dispatched_sacco',
        label: `Dispatched to ${saccoTarget}`,
        shortLabel: `Dispatched to ${saccoTarget}`,
        completed: true,
        current: false,
      },
      {
        key: 'sent',
        label: 'Sent',
        shortLabel: 'Sent',
        completed: false,
        current: true,
      },
    ];

    return (
      <div className={`w-full py-2 ${className}`}>
        <div className="relative flex items-center justify-between px-2">
          <div className="absolute left-6 right-6 top-[14px] h-1 bg-primary rounded-full z-0" />
          {selfStages.map((s) => (
            <div key={s.key} className="relative z-10 flex flex-col items-center">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-all ${
                  s.completed
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-emerald-600 text-white border-2 border-emerald-700 shadow-md'
                }`}
              >
                <Check className="h-4 w-4 stroke-[3]" />
              </div>
              <div className="mt-1 max-w-[130px] text-center">
                <p
                  className={`text-[11px] font-semibold leading-tight ${
                    s.current ? 'text-emerald-700 dark:text-emerald-400 font-bold' : 'text-foreground'
                  }`}
                >
                  {compact ? s.shortLabel : s.label}
                </p>
                {s.current && (
                  <span className="inline-block mt-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Sent
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const currentStep = getStageStep(status);

  return (
    <div className={`w-full py-2 ${className}`}>
      {/* Progress Track */}
      <div className="relative flex items-center justify-between">
        {/* Connecting Line Background */}
        <div className="absolute left-4 right-4 top-[14px] h-1 bg-muted rounded-full z-0" />

        {/* Filled Connecting Line */}
        <div
          className="absolute left-4 top-[14px] h-1 bg-primary rounded-full z-0 transition-all duration-500 ease-out"
          style={{
            width: `calc(${(Math.max(0, currentStep - 1) / (PAP_STAGES.length - 1)) * 100}% - 16px)`,
          }}
        />

        {/* Step Nodes */}
        {PAP_STAGES.map((s) => {
          const isCompleted = s.step < currentStep;
          const isCurrent = s.step === currentStep;
          const Icon = s.icon;

          return (
            <div key={s.key} className="relative z-10 flex flex-col items-center">
              {/* Step Circle */}
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-all duration-300 ${
                  isCompleted
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : isCurrent
                    ? 'bg-secondary text-primary border-2 border-primary shadow-md ring-4 ring-secondary/40 animate-pulse'
                    : 'bg-card text-muted-foreground border-2 border-muted'
                }`}
              >
                {isCompleted ? (
                  <Check className="h-4 w-4 stroke-[3]" />
                ) : (
                  <Icon className="h-3.5 w-3.5" />
                )}
              </div>

              {/* Step Label */}
              <div className="mt-1 max-w-[78px] text-center">
                <p
                  className={`text-[11px] font-semibold leading-tight ${
                    isCurrent
                      ? 'text-primary font-bold'
                      : isCompleted
                      ? 'text-foreground'
                      : 'text-muted-foreground'
                  }`}
                >
                  {compact ? s.shortLabel : s.label}
                </p>
                {isCurrent && (
                  <span className="inline-block mt-0.5 rounded-full bg-secondary/80 px-1.5 py-0.2 text-[9px] font-medium text-foreground">
                    Current
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
