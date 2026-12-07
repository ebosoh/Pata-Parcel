import { normalizeSaccoName } from './constants';
import type { SellerCategory, SendingMethod, TrackingStatus } from '@/types/database';

export type Category2Tab = 'pickup_point' | 'self_dispatch' | 'all';

export interface SellerCategoryMeta {
  id: SellerCategory;
  name: string;
  shortLabel: string;
  description: string;
}

export const SELLER_CATEGORIES: readonly SellerCategoryMeta[] = [
  {
    id: 1,
    name: 'Category 1',
    shortLabel: 'Category 1 · All to Pata-Parcel',
    description: 'Seller dispatches all parcels to Pata-Parcel.',
  },
  {
    id: 2,
    name: 'Category 2',
    shortLabel: 'Category 2 · Pickup Point + Self Dispatch',
    description:
      'Seller dispatches only Pickup Point parcels to Pata-Parcel, and self-dispatches the rest directly to SACCOs.',
  },
] as const;

export function normalizeSellerCategory(value: unknown): SellerCategory {
  return value === 2 || value === '2' ? 2 : 1;
}

export function getSellerCategoryMeta(value: unknown): SellerCategoryMeta {
  const cat = normalizeSellerCategory(value);
  return SELLER_CATEGORIES.find((c) => c.id === cat) ?? SELLER_CATEGORIES[0]!;
}

/**
 * Returns true if the parcel's chosen sending method / SACCO is "Pickup point"
 * (handled by Pata-Parcel for both Category 1 and Category 2 sellers).
 */
export function isPickupPointParcel(parcel: {
  sending_method?: SendingMethod | string | null;
  psv_sacco?: string | null;
}): boolean {
  if (parcel.sending_method === 'pata_parcel') return true;
  const normalizedSacco = normalizeSaccoName(parcel.psv_sacco);
  return normalizedSacco === 'Pickup point';
}

/**
 * Returns true when a Category 2 seller is dispatching a non-Pickup-Point parcel
 * (i.e. a parcel in the Self Dispatch table).
 */
export function isCategory2SelfDispatchParcel(
  parcel: {
    sending_method?: SendingMethod | string | null;
    psv_sacco?: string | null;
  },
  sellerCategory?: unknown,
): boolean {
  return normalizeSellerCategory(sellerCategory) === 2 && !isPickupPointParcel(parcel);
}

/**
 * Resolves the SACCO / courier name to display in "Dispatched to {SACCO}"
 * for Category 2 Self-Dispatch parcels.
 */
export function getSelfDispatchTargetName(parcel: {
  sending_method?: SendingMethod | string | null;
  psv_sacco?: string | null;
}): string {
  const normalizedSacco = normalizeSaccoName(parcel.psv_sacco);
  if (normalizedSacco && normalizedSacco.toLowerCase() !== 'psv (sacco)') {
    return normalizedSacco;
  }
  switch (parcel.sending_method) {
    case 'pickup_mtaani':
      return 'Pick-up Mtaani';
    case 'door_to_door':
      return 'Door to Door';
    case 'psv_driver':
      return 'PSV-Driver';
    case 'pata_parcel':
      return 'Pata-Parcel';
    default:
      return 'SACCO';
  }
}

/**
 * Determines which table a parcel belongs to for a Category 2 seller:
 * - 'pickup_point': awaiting verification & Pickup point chosen
 * - 'self_dispatch': awaiting verification & any other SACCO / method chosen
 * - 'all': exited from Pickup Point ('dispatched_to_pap' and onward) or Self Dispatch ('sent' and onward)
 */
export function getCategory2ParcelTable(parcel: {
  sending_method?: SendingMethod | string | null;
  psv_sacco?: string | null;
  tracking_status?: TrackingStatus | string | null;
}): Category2Tab {
  if (parcel.tracking_status === 'awaiting_verification') {
    return isPickupPointParcel(parcel) ? 'pickup_point' : 'self_dispatch';
  }
  return 'all';
}

/**
 * Human-readable status display for seller parcel tables and cards.
 */
export function getSellerParcelStatusDisplay(parcel: {
  tracking_status?: TrackingStatus | string | null;
  sending_method?: SendingMethod | string | null;
  psv_sacco?: string | null;
}): { primary: string; secondary?: string } {
  switch (parcel.tracking_status) {
    case 'awaiting_verification':
      return { primary: 'Awaiting' };
    case 'dispatched_to_pap':
      return { primary: 'Dispatched to Pata-Parcel' };
    case 'sent':
      return {
        primary: 'Sent',
        secondary: `Dispatched to ${getSelfDispatchTargetName(parcel)}`,
      };
    case 'sorting':
      return { primary: 'Sorting at PAP' };
    case 'on_transit':
      return { primary: 'On Transit' };
    case 'delivered':
      return { primary: 'Delivered' };
    default:
      return {
        primary: String(parcel.tracking_status || 'Unknown').replace(/_/g, ' '),
      };
  }
}
