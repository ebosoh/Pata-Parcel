import { extractRefSellerName, isInternalPickup } from './internalPickup.ts';
import { normalizeSaccoName } from './constants.ts';
import type { SendingMethod, TrackingStatus } from '../types/database.ts';

export type ArrivalSortOption = 'date_desc' | 'date_asc' | 'seller_asc' | 'seller_desc';

export interface ArrivalQueueParcelLike {
  id: string;
  reference_number?: string | null | undefined;
  seller_id: string;
  buyer_name?: string | null | undefined;
  buyer_phone?: string | null | undefined;
  destination?: string | null | undefined;
  pick_point?: string | null | undefined;
  sending_method?: SendingMethod | string | null | undefined;
  psv_sacco?: string | null | undefined;
  order_source?: string | null | undefined;
  tracking_status?: TrackingStatus | string | null | undefined;
  num_packages?: number | null | undefined;
  created_at: string;
  seller?:
    | {
        business_name?: string | null | undefined;
        owner_name?: string | null | undefined;
        phone?: string | null | undefined;
      }
    | null
    | undefined;
}

export interface ArrivalSellerGroup<T extends ArrivalQueueParcelLike = ArrivalQueueParcelLike> {
  sellerKey: string;
  sellerId: string;
  sellerName: string;
  ownerName: string;
  phone: string;
  parcels: T[];
  totalPackages: number;
  latestArrival: number;
  earliestArrival: number;
}

/**
 * Returns true if a parcel is managed at the PAP Internal Pick-up hub
 * (either staff-created internal pick-up or seller Pickup Point dispatch).
 */
export function isHubPickupParcel(parcel: {
  order_source?: string | null | undefined;
  sending_method?: SendingMethod | string | null | undefined;
  psv_sacco?: string | null | undefined;
}): boolean {
  if (isInternalPickup({ order_source: parcel.order_source ?? null })) return true;
  if (parcel.sending_method === 'pata_parcel') return true;
  return normalizeSaccoName(parcel.psv_sacco) === 'Pickup point';
}

/**
 * Returns true when a hub pick-up parcel has been dispatched to PAP
 * ('dispatched_to_pap') and is waiting in The Arrival Queue to be received
 * before joining Pending Pick-up.
 */
export function isArrivalQueueParcel(parcel: {
  order_source?: string | null | undefined;
  sending_method?: SendingMethod | string | null | undefined;
  psv_sacco?: string | null | undefined;
  tracking_status?: TrackingStatus | string | null | undefined;
}): boolean {
  return isHubPickupParcel(parcel) && parcel.tracking_status === 'dispatched_to_pap';
}

/**
 * Returns true when a hub pick-up parcel has already been received into the hub
 * ('sorting', 'on_transit', or 'delivered') and belongs to Internal Pick-up
 * (Pending Pick-up or Completed). Excludes 'awaiting_verification',
 * 'dispatched_to_pap', and 'sent'.
 */
export function isReceivedHubPickupParcel(parcel: {
  order_source?: string | null | undefined;
  sending_method?: SendingMethod | string | null | undefined;
  psv_sacco?: string | null | undefined;
  tracking_status?: TrackingStatus | string | null | undefined;
}): boolean {
  if (!isHubPickupParcel(parcel)) return false;
  return (
    parcel.tracking_status === 'sorting' ||
    parcel.tracking_status === 'on_transit' ||
    parcel.tracking_status === 'delivered'
  );
}

/**
 * Resolves the display name of the seller for an arrival queue parcel,
 * falling back to the reference number prefix when profile business/owner names are absent.
 */
export function getArrivalSellerName(parcel: {
  reference_number?: string | null | undefined;
  seller?:
    | {
        business_name?: string | null | undefined;
        owner_name?: string | null | undefined;
      }
    | null
    | undefined;
}): string {
  const biz = parcel.seller?.business_name?.trim();
  if (biz) return biz;
  const owner = parcel.seller?.owner_name?.trim();
  if (owner) return owner;
  return extractRefSellerName(parcel.reference_number, 'Online Seller');
}

/**
 * Checks whether an ISO timestamp matches a YYYY-MM-DD date filter in either local or UTC date.
 */
export function matchesArrivalDate(dateStr: string, filterDate: string): boolean {
  if (!filterDate) return true;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return false;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const localDate = `${y}-${m}-${day}`;
  const isoDate = d.toISOString().split('T')[0];
  return localDate === filterDate || isoDate === filterDate;
}

/**
 * Builds the sorted list of unique sellers present in the arrival queue.
 */
export function getArrivalSellerOptions<T extends ArrivalQueueParcelLike>(
  parcels: readonly T[],
): Array<{ id: string; name: string; count: number }> {
  const map = new Map<string, { id: string; name: string; count: number }>();
  for (const p of parcels) {
    const id = p.seller_id;
    const name = getArrivalSellerName(p);
    const existing = map.get(id);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(id, { id, name, count: 1 });
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
}

/**
 * Filters and sorts arrival queue parcels by search query, seller filter, date filter,
 * and sort order (by date or by seller).
 */
export function filterAndSortArrivalParcels<T extends ArrivalQueueParcelLike>(
  parcels: readonly T[],
  options: {
    searchQuery?: string | undefined;
    sellerFilter?: string | undefined;
    dateFilter?: string | undefined;
    sortBy?: ArrivalSortOption | undefined;
  } = {},
): T[] {
  const {
    searchQuery = '',
    sellerFilter = 'all',
    dateFilter = '',
    sortBy = 'date_desc',
  } = options;

  let result = parcels.slice();

  if (sellerFilter && sellerFilter !== 'all') {
    result = result.filter((p) => p.seller_id === sellerFilter);
  }

  if (dateFilter) {
    result = result.filter((p) => matchesArrivalDate(p.created_at, dateFilter));
  }

  const trimmedQuery = searchQuery.trim().toLowerCase();
  if (trimmedQuery) {
    result = result.filter((p) => {
      const sellerName = getArrivalSellerName(p).toLowerCase();
      const bizName = p.seller?.business_name?.toLowerCase() ?? '';
      const ownerName = p.seller?.owner_name?.toLowerCase() ?? '';
      const sellerPhone = p.seller?.phone?.toLowerCase() ?? '';
      const buyerName = p.buyer_name?.toLowerCase() ?? '';
      const buyerPhone = p.buyer_phone?.toLowerCase() ?? '';
      const dest = p.destination?.toLowerCase() ?? '';
      const pickPoint = p.pick_point?.toLowerCase() ?? '';
      const ref = p.reference_number?.toLowerCase() ?? '';
      const createdDate = p.created_at?.toLowerCase() ?? '';
      const formattedDate = Number.isNaN(new Date(p.created_at).getTime())
        ? ''
        : new Date(p.created_at)
            .toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })
            .toLowerCase();

      return (
        sellerName.includes(trimmedQuery) ||
        bizName.includes(trimmedQuery) ||
        ownerName.includes(trimmedQuery) ||
        sellerPhone.includes(trimmedQuery) ||
        buyerName.includes(trimmedQuery) ||
        buyerPhone.includes(trimmedQuery) ||
        dest.includes(trimmedQuery) ||
        pickPoint.includes(trimmedQuery) ||
        ref.includes(trimmedQuery) ||
        createdDate.includes(trimmedQuery) ||
        formattedDate.includes(trimmedQuery)
      );
    });
  }

  result.sort((a, b) => {
    const timeA = new Date(a.created_at).getTime();
    const timeB = new Date(b.created_at).getTime();

    if (sortBy === 'seller_asc' || sortBy === 'seller_desc') {
      const sellerA = getArrivalSellerName(a);
      const sellerB = getArrivalSellerName(b);
      const cmp = sellerA.localeCompare(sellerB, undefined, { sensitivity: 'base' });
      if (cmp !== 0) {
        return sortBy === 'seller_asc' ? cmp : -cmp;
      }
      return timeB - timeA;
    }

    return sortBy === 'date_asc' ? timeA - timeB : timeB - timeA;
  });

  return result;
}

/**
 * Groups filtered arrival queue parcels by seller and orders groups according to sortBy.
 */
export function groupArrivalParcelsBySeller<T extends ArrivalQueueParcelLike>(
  parcels: readonly T[],
  sortBy: ArrivalSortOption = 'date_desc',
): ArrivalSellerGroup<T>[] {
  const groupsMap = new Map<string, ArrivalSellerGroup<T>>();

  for (const parcel of parcels) {
    const key = parcel.seller_id;
    const time = new Date(parcel.created_at).getTime();
    let group = groupsMap.get(key);

    if (!group) {
      group = {
        sellerKey: key,
        sellerId: parcel.seller_id,
        sellerName: getArrivalSellerName(parcel),
        ownerName: parcel.seller?.owner_name?.trim() || '',
        phone: parcel.seller?.phone?.trim() || '',
        parcels: [],
        totalPackages: 0,
        latestArrival: time,
        earliestArrival: time,
      };
      groupsMap.set(key, group);
    }

    group.parcels.push(parcel);
    group.totalPackages += parcel.num_packages || 1;
    if (time > group.latestArrival) group.latestArrival = time;
    if (time < group.earliestArrival) group.earliestArrival = time;
  }

  const groups = Array.from(groupsMap.values());

  for (const group of groups) {
    group.parcels.sort((a, b) => {
      const timeA = new Date(a.created_at).getTime();
      const timeB = new Date(b.created_at).getTime();
      return sortBy === 'date_asc' ? timeA - timeB : timeB - timeA;
    });
  }

  groups.sort((a, b) => {
    if (sortBy === 'seller_asc' || sortBy === 'seller_desc') {
      const cmp = a.sellerName.localeCompare(b.sellerName, undefined, { sensitivity: 'base' });
      if (cmp !== 0) {
        return sortBy === 'seller_asc' ? cmp : -cmp;
      }
      return b.latestArrival - a.latestArrival;
    }
    return sortBy === 'date_asc'
      ? a.earliestArrival - b.earliestArrival
      : b.latestArrival - a.latestArrival;
  });

  return groups;
}

/**
 * Formats the red banner message showing how many arrived parcels are waiting to be received.
 */
export function formatArrivalBannerMessage(count: number): string {
  if (count <= 0) return '';
  return count === 1
    ? '1 parcel waiting to be received in The Arrival Queue'
    : `${count} parcels waiting to be received in The Arrival Queue`;
}
