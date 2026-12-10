import type { UserRole } from '../types/database.ts';

/**
 * Admins and Assistant Staff can edit parcel details.
 */
export function canEditParcel(role?: UserRole | string | null): boolean {
  return role === 'pap_admin' || role === 'assistant_staff';
}

/**
 * Only Admins can permanently delete parcels.
 */
export function canDeleteParcel(role?: UserRole | string | null): boolean {
  return role === 'pap_admin';
}

/**
 * Tracking audit note recorded when a parcel's stage is changed via the edit dialog.
 */
export function getParcelStageChangeNote(role?: UserRole | string | null): string {
  return role === 'assistant_staff'
    ? 'Stage changed by assistant staff'
    : 'Stage changed by admin';
}
