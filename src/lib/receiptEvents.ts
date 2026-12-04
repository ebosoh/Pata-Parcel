/** In-app signal that parcels or receipts changed, so counters such as the pending-receipts banner refresh at once. */
const RECEIPTS_CHANGED_EVENT = 'pap:receipts-changed';

export function notifyReceiptsChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(RECEIPTS_CHANGED_EVENT));
}

export function onReceiptsChanged(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(RECEIPTS_CHANGED_EVENT, callback);
  return () => window.removeEventListener(RECEIPTS_CHANGED_EVENT, callback);
}

/** How often open staff screens re-check the server when no live update arrives. */
export const RECEIPTS_REFRESH_INTERVAL_MS = 20_000;

/**
 * Runs `refresh` when the tab becomes visible or focused and on a fixed interval while visible,
 * as a safety net for missed live updates. Returns a cleanup function.
 */
export function watchForStaleReceipts(refresh: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const whenVisible = () => {
    if (document.visibilityState === 'visible') refresh();
  };
  document.addEventListener('visibilitychange', whenVisible);
  window.addEventListener('focus', whenVisible);
  window.addEventListener('online', whenVisible);
  const timer = window.setInterval(whenVisible, RECEIPTS_REFRESH_INTERVAL_MS);
  return () => {
    document.removeEventListener('visibilitychange', whenVisible);
    window.removeEventListener('focus', whenVisible);
    window.removeEventListener('online', whenVisible);
    window.clearInterval(timer);
  };
}
