import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  SlidingWindowLimiter,
  isValidReceiptId,
  normalizeKePhoneLast9,
  validateBuyerReceiptLookupInput,
} from './buyerReceipts.ts';

test('normalizeKePhoneLast9 normalizes Kenyan phone formats', () => {
  assert.equal(normalizeKePhoneLast9('0712345678'), '712345678');
  assert.equal(normalizeKePhoneLast9('+254712345678'), '712345678');
  assert.equal(normalizeKePhoneLast9('254 112 345 678'), '112345678');
  assert.equal(normalizeKePhoneLast9('712345678'), '712345678');
  assert.equal(normalizeKePhoneLast9('12345'), null);
  assert.equal(normalizeKePhoneLast9('0812345678'), null);
  assert.equal(normalizeKePhoneLast9(null), null);
});

test('validateBuyerReceiptLookupInput enforces seller code and phone, while order code is optional', () => {
  const withOrderCode = validateBuyerReceiptLookupInput({
    code: 'a1b2c3d4e5',
    phone: '0712 345 678',
    orderCode: 'Seller-012345',
  });
  assert.deepEqual(withOrderCode, {
    ok: true,
    code: 'a1b2c3d4e5',
    phone: '712345678',
    orderCode: 'Seller-012345',
  });

  const phoneOnly = validateBuyerReceiptLookupInput({
    code: 'a1b2c3d4e5',
    phone: '0712345678',
  });
  assert.deepEqual(phoneOnly, {
    ok: true,
    code: 'a1b2c3d4e5',
    phone: '712345678',
    orderCode: '',
  });

  const badCode = validateBuyerReceiptLookupInput({
    code: 'not-valid',
    phone: '0712345678',
  });
  assert.equal(badCode.ok, false);

  const badPhone = validateBuyerReceiptLookupInput({
    code: 'a1b2c3d4e5',
    phone: '123',
  });
  assert.equal(badPhone.ok, false);
});

test('isValidReceiptId validates UUID format', () => {
  assert.equal(isValidReceiptId('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidReceiptId('not-a-uuid'), false);
  assert.equal(isValidReceiptId(null), false);
});

test('SlidingWindowLimiter blocks requests beyond maxHits within window', () => {
  const limiter = new SlidingWindowLimiter(2, 1000);
  assert.equal(limiter.allow('ip1', 100), true);
  assert.equal(limiter.allow('ip1', 200), true);
  assert.equal(limiter.allow('ip1', 300), false);
  assert.equal(limiter.allow('ip2', 300), true);
  assert.equal(limiter.allow('ip1', 1200), true);
});
