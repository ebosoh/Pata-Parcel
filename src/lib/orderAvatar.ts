/** Order links act as capabilities; never accept a caller-supplied storage path. */
export function isOrderLinkCode(code: string): boolean {
  return /^[a-f0-9]{10}$/.test(code);
}

/** Only seller avatars can be exposed through the buyer link, never receipt photos. */
export function orderAvatarPath(value: string | null | undefined): string | null {
  if (!value) return null;
  let path = value.trim();
  if (path.startsWith('https://') || path.startsWith('http://')) {
    try {
      const url = new URL(path);
      const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/receipts\/(.+)$/);
      if (!match?.[1]) return null;
      path = decodeURIComponent(match[1]);
    } catch {
      return null;
    }
  }
  return /^avatars\/[a-f0-9-]{36}-(?:\d+|[a-f0-9-]{36})\.(?:jpe?g|jfif|png|webp|gif|avif|heic|heif)$/i.test(path)
    ? path
    : null;
}
