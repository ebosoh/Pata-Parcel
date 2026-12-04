const PENDING_RECEIPTS_CHANGED_EVENT = 'pap:pending-receipts-changed';
const PENDING_RECEIPTS_CHANNEL = 'pap:pending-receipts';

/**
 * Notifies any mounted PendingReceiptsBanner (in this tab or other open tabs)
 * to refresh its pending receipt count immediately.
 */
export function notifyPendingReceiptsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PENDING_RECEIPTS_CHANGED_EVENT));
  }
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(PENDING_RECEIPTS_CHANNEL);
      channel.postMessage({ type: 'refresh' });
      channel.close();
    } catch {
      // Ignore environments where BroadcastChannel is restricted
    }
  }
}

/**
 * Subscribes to local and cross-tab pending-receipt change notifications.
 */
export function subscribePendingReceiptsChanged(onChange: () => void): () => void {
  const handleWindowEvent = () => onChange();
  if (typeof window !== 'undefined') {
    window.addEventListener(PENDING_RECEIPTS_CHANGED_EVENT, handleWindowEvent);
  }

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(PENDING_RECEIPTS_CHANNEL);
      channel.onmessage = () => onChange();
    } catch {
      channel = null;
    }
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener(PENDING_RECEIPTS_CHANGED_EVENT, handleWindowEvent);
    }
    if (channel) {
      channel.close();
    }
  };
}
