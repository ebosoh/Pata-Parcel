import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOrderLinkCode, orderAvatarPath } from './orderAvatar';

const photo = 'avatars/5fb4b3fa-dca2-4d4f-9ee2-545036e09115-1795014476671.jpeg';
const adminUploadedPhoto = 'avatars/5fb4b3fa-dca2-4d4f-9ee2-545036e09115-8f31c2b4-1234-4a5b-9c8d-112233445566.png';

test('buyer avatar access requires a seller order link, not a parcel tracking code', () => {
  assert.equal(isOrderLinkCode('8d328c6d0f'), true);
  assert.equal(isOrderLinkCode('HudsonEboso-012548'), false);
  assert.equal(isOrderLinkCode('../receipts'), false);
});

test('buyer photo lookup permits saved seller avatars (self- and admin-uploaded) but rejects courier receipts', () => {
  assert.equal(orderAvatarPath(photo), photo);
  assert.equal(orderAvatarPath(adminUploadedPhoto), adminUploadedPhoto);
  assert.equal(orderAvatarPath('parcels/receipt.jpeg'), null);
  assert.equal(orderAvatarPath('receipts/receipt.jpeg'), null);
  assert.equal(orderAvatarPath('avatars/../receipt.jpeg'), null);
  assert.equal(orderAvatarPath(null), null);
});

test('legacy storage links resolve only avatar paths and never fetch an external URL', () => {
  assert.equal(orderAvatarPath(`https://storage.example/storage/v1/object/public/receipts/${photo}`), photo);
  assert.equal(orderAvatarPath('https://example.com/photo.jpeg'), null);
  assert.equal(orderAvatarPath('https://storage.example/storage/v1/object/sign/receipts/parcels/receipt.jpeg'), null);
});
