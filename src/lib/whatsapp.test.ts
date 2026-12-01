import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { buildWhatsAppUrl, formatWhatsAppPhone, isDesktopDevice } from './whatsapp.ts';

test('formatWhatsAppPhone normalizes Kenyan and international numbers to 254 digits', () => {
  assert.equal(formatWhatsAppPhone('0712345678'), '254712345678');
  assert.equal(formatWhatsAppPhone('0112345678'), '254112345678');
  assert.equal(formatWhatsAppPhone('+254 712 345 678'), '254712345678');
  assert.equal(formatWhatsAppPhone('254712345678'), '254712345678');
  assert.equal(formatWhatsAppPhone('712345678'), '254712345678');
  assert.equal(formatWhatsAppPhone(''), '');
  assert.equal(formatWhatsAppPhone(null), '');
});

test('isDesktopDevice distinguishes desktop OS browsers from mobile and iPadOS', () => {
  // Windows desktop (including touchscreen laptops)
  assert.equal(
    isDesktopDevice({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      maxTouchPoints: 10,
      userAgentData: { mobile: false },
    }),
    true,
  );

  // macOS desktop
  assert.equal(
    isDesktopDevice({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
      maxTouchPoints: 0,
    }),
    true,
  );

  // Linux desktop
  assert.equal(
    isDesktopDevice({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0',
      maxTouchPoints: 0,
    }),
    true,
  );

  // Android phone
  assert.equal(
    isDesktopDevice({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
      maxTouchPoints: 5,
      userAgentData: { mobile: true },
    }),
    false,
  );

  // iPhone
  assert.equal(
    isDesktopDevice({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
      maxTouchPoints: 5,
    }),
    false,
  );

  // iPadOS 13+ requesting desktop site
  assert.equal(
    isDesktopDevice({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
      maxTouchPoints: 5,
    }),
    false,
  );
});

test('buildWhatsAppUrl returns whatsapp://send protocol URLs for desktop users', () => {
  assert.equal(
    buildWhatsAppUrl({ phone: '0712345678', desktop: true }),
    'whatsapp://send?phone=254712345678',
  );

  assert.equal(
    buildWhatsAppUrl({ phone: '254712345678', text: 'Hello Jane!', desktop: true }),
    'whatsapp://send?phone=254712345678&text=Hello%20Jane!',
  );

  assert.equal(
    buildWhatsAppUrl({ text: 'Order here: https://example.com/order/abc', desktop: true }),
    'whatsapp://send?text=Order%20here%3A%20https%3A%2F%2Fexample.com%2Forder%2Fabc',
  );
});

test('buildWhatsAppUrl returns https://wa.me URLs for mobile users', () => {
  assert.equal(
    buildWhatsAppUrl({ phone: '0712345678', desktop: false }),
    'https://wa.me/254712345678',
  );

  assert.equal(
    buildWhatsAppUrl({ phone: '254712345678', text: 'Hello Jane!', desktop: false }),
    'https://wa.me/254712345678?text=Hello%20Jane!',
  );

  assert.equal(
    buildWhatsAppUrl({ text: 'Order here', desktop: false }),
    'https://wa.me/?text=Order%20here',
  );
});
