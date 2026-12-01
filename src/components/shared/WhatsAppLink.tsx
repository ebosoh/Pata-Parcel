import { forwardRef, useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react';
import { buildWhatsAppUrl, isDesktopDevice, triggerWhatsAppUrl } from '@/lib/whatsapp';

export interface WhatsAppLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  phone?: string | null | undefined;
  text?: string | undefined;
}

/**
 * Anchor link for WhatsApp actions across Seller, Staff, Assistant Staff, and Admin views.
 * - On desktop: uses `whatsapp://send?...` without `target="_blank"` so the installed WhatsApp app
 *   opens directly and no browser tab / WhatsApp Web page is loaded.
 * - On mobile: uses `https://wa.me/...` in a new tab so OS universal links open the mobile app.
 */
export const WhatsAppLink = forwardRef<HTMLAnchorElement, WhatsAppLinkProps>(
  function WhatsAppLink({ phone, text, onClick, target, rel, children, ...rest }, ref) {
    const [desktop, setDesktop] = useState(false);

    useEffect(() => {
      setDesktop(isDesktopDevice());
    }, []);

    const href = buildWhatsAppUrl({ phone, text, desktop });

    const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(e);
      if (e.defaultPrevented) return;

      // Guard against clicks occurring before the client hydration effect updates `desktop`
      if (!desktop && isDesktopDevice()) {
        e.preventDefault();
        triggerWhatsAppUrl(buildWhatsAppUrl({ phone, text, desktop: true }));
      }
    };

    return (
      <a
        ref={ref}
        href={href}
        target={desktop ? undefined : (target ?? '_blank')}
        rel={desktop ? rel : (rel ?? 'noopener noreferrer')}
        onClick={handleClick}
        {...rest}
      >
        {children}
      </a>
    );
  },
);
