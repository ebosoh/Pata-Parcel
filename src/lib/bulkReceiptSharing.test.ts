import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  MAX_BULK_RECEIPTS,
  buildBulkSellerWhatsAppMessage,
  clampBulkQueueAddition,
  filterBulkSellers,
  getBulkSellerDisplayName,
  isStaffAccount,
} from './bulkReceiptSharing.ts';

test('isStaffAccount allows only pap_staff and pap_admin', () => {
  assert.equal(isStaffAccount('pap_staff'), true);
  assert.equal(isStaffAccount('pap_admin'), true);
  assert.equal(isStaffAccount('seller'), false);
  assert.equal(isStaffAccount('assistant_staff'), false);
  assert.equal(isStaffAccount(null), false);
  assert.equal(isStaffAccount(undefined), false);
});

test('MAX_BULK_RECEIPTS is 100 and clampBulkQueueAddition enforces cap', () => {
  assert.equal(MAX_BULK_RECEIPTS, 100);
  assert.deepEqual(clampBulkQueueAddition(0, 12), { allowed: 12, dropped: 0 });
  assert.deepEqual(clampBulkQueueAddition(95, 10), { allowed: 5, dropped: 5 });
  assert.deepEqual(clampBulkQueueAddition(100, 3), { allowed: 0, dropped: 3 });
});

test('filterBulkSellers matches business name, owner name, and phone', () => {
  const sellers = [
    { id: '1', business_name: 'Kikomba Trends', owner_name: 'Jane Doe', phone: '0712345678' },
    { id: '2', business_name: null, owner_name: 'Peter Kamau', phone: '0722000111' },
  ];
  assert.equal(filterBulkSellers(sellers, '').length, 2);
  assert.equal(filterBulkSellers(sellers, 'kikomba')[0]?.id, '1');
  assert.equal(filterBulkSellers(sellers, 'kamau')[0]?.id, '2');
  assert.equal(filterBulkSellers(sellers, '0722')[0]?.id, '2');
  assert.equal(filterBulkSellers(sellers, 'nonexistent').length, 0);
});

test('getBulkSellerDisplayName formats business and owner cleanly', () => {
  assert.equal(
    getBulkSellerDisplayName({ business_name: 'Kikomba Trends', owner_name: 'Jane Doe' }),
    'Kikomba Trends (Jane Doe)',
  );
  assert.equal(
    getBulkSellerDisplayName({ business_name: 'Jane Doe', owner_name: 'Jane Doe' }),
    'Jane Doe',
  );
  assert.equal(
    getBulkSellerDisplayName({ business_name: null, owner_name: 'Peter Kamau' }),
    'Peter Kamau',
  );
});

test('buildBulkSellerWhatsAppMessage formats single and multiple receipt links', () => {
  const single = buildBulkSellerWhatsAppMessage({
    sellerName: 'Kikomba Trends',
    receiptLinks: ['https://tinyurl.com/abc'],
  });
  assert.ok(single.includes('Hello Kikomba Trends, here is your 1 scanned receipt from Pata Parcel:'));
  assert.ok(single.includes('1. https://tinyurl.com/abc'));

  const multi = buildBulkSellerWhatsAppMessage({
    sellerName: 'Peter Kamau',
    receiptLinks: ['https://tinyurl.com/1', 'https://tinyurl.com/2'],
    note: 'Tuesday morning batch',
  });
  assert.ok(multi.includes('here are your 2 scanned receipts from Pata Parcel:'));
  assert.ok(multi.includes('Note: Tuesday morning batch'));
  assert.ok(multi.includes('1. https://tinyurl.com/1'));
  assert.ok(multi.includes('2. https://tinyurl.com/2'));
});
