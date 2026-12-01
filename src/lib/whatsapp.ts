export interface NavigatorLike {
  userAgent?: string | undefined;
  platform?: string | undefined;
  maxTouchPoints?: number | undefined;
  userAgentData?:
    | {
        mobile?: boolean | undefined;
      }
    | undefined;
}

/**
 * Normalizes a Kenyan or international phone string into digits for WhatsApp (e.g. 2547XXXXXXXX).
 */
export function formatWhatsAppPhone(phone?: string | null): string {
  if (!phone) return '';
  const clean = phone.replace(/\D/g, '');
  if (!clean) return '';
  if (clean.startsWith('0')) return `254${clean.slice(1)}`;
  if (clean.startsWith('254')) return clean;
  return `254${clean}`;
}

/**
 * Detects whether the current browser is running on a desktop OS (Windows, macOS, Linux, ChromeOS)
 * rather than a mobile/tablet device (Android, iOS, iPadOS).
 */
export function isDesktopDevice(nav?: NavigatorLike): boolean {
  const n: NavigatorLike | undefined =
    nav ?? (typeof navigator !== 'undefined' ? (navigator as NavigatorLike) : undefined);
  if (!n) return false;

  if (n.userAgentData?.mobile === true) {
    return false;
  }

  const ua = n.userAgent ?? '';

  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return false;
  }

  // iPadOS 13+ Safari in desktop mode reports Macintosh with multi-touch support
  if (/Macintosh/i.test(ua) && (n.maxTouchPoints ?? 0) > 1) {
    return false;
  }

  return /Windows|Macintosh|Linux|CrOS|X11/i.test(ua) || n.userAgentData?.mobile === false;
}

export interface WhatsAppUrlOptions {
  phone?: string | null | undefined;
  text?: string | undefined;
  desktop?: boolean | undefined;
}

/**
 * Builds a WhatsApp link:
 * - Desktop (`desktop: true`): `whatsapp://send?...` to launch the installed WhatsApp Desktop app directly
 *   without opening WhatsApp Web or a new browser tab.
 * - Mobile / SSR fallback (`desktop: false`): `https://wa.me/...` universal link.
 */
export function buildWhatsAppUrl({ phone, text, desktop = false }: WhatsAppUrlOptions): string {
  const digits = formatWhatsAppPhone(phone);
  const hasText = typeof text === 'string' && text.length > 0;

  if (desktop) {
    const params: string[] = [];
    if (digits) params.push(`phone=${digits}`);
    if (hasText) params.push(`text=${encodeURIComponent(text)}`);
    return params.length > 0 ? `whatsapp://send?${params.join('&')}` : 'whatsapp://';
  }

  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  const query = hasText ? `?text=${encodeURIComponent(text)}` : '';
  return `${base}${query}`;
}

/**
 * Launches a WhatsApp URL via a temporary anchor click so desktop protocol links (`whatsapp://`)
 * open the native app without opening a blank browser tab or disrupting active WebSocket connections.
 */
export function triggerWhatsAppUrl(url: string): void {
  if (typeof window === 'undefined') return;
  if (typeof document !== 'undefined' && document.body) {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return;
  }
  window.location.assign(url);
}
