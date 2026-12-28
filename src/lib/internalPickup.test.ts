import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  INTERNAL_PICKUP_GRACE_DAYS,
  STAFF_SENDING_FEE,
  buildInternalPickupWhatsAppMessage,
  extractCustomSellerFromNote,
  formatStay,
  internalPickupTotalDue,
  internalPickupReference,
  isInternalPickup,
} from './internalPickup.ts';

const now = new Date('2026-11-26T12:00:00Z');
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();

test('staff dispatches prefill a sending fee of KES 50 and 4-day grace period', () => {
  assert.equal(STAFF_SENDING_FEE, 50);
  assert.equal(INTERNAL_PICKUP_GRACE_DAYS, 4);
});

test('total due is KES 50 for a stay of up to 4 days', () => {
  assert.equal(internalPickupTotalDue(ago(2), now), 50);
  assert.equal(internalPickupTotalDue(ago(73), now), 50);
  assert.equal(internalPickupTotalDue(ago(95), now), 50);
  assert.equal(internalPickupTotalDue(ago(96), now), 50);
});

test('total due is KES 100 after 4 days', () => {
  assert.equal(internalPickupTotalDue(ago(97), now), 100);
  assert.equal(internalPickupTotalDue(ago(24 * 10), now), 100);
});

test('WhatsApp message reflects the 4-day collection fee window', () => {
  const msg = buildInternalPickupWhatsAppMessage('ZuriStyles-000101', 'Zuri Styles');
  assert.ok(msg.includes('within 4 days'));
});

test('WhatsApp message uses Business Name instead of the owner-based tracking-code prefix', () => {
  const msg = buildInternalPickupWhatsAppMessage('HudsonEboso-012548', 'Hudson Fashion');
  assert.ok(msg.includes('Your parcel from Hudson Fashion is ready for pickup!'));
  assert.ok(!msg.includes('Your parcel from HudsonEboso'));
});

test('WhatsApp message uses full custom seller name instead of ref prefix or pata_parcel', () => {
  const msg = buildInternalPickupWhatsAppMessage('pata_parcel-000202', 'pata_parcel', 'Jane Doe');
  assert.ok(msg.includes('Your parcel from Jane Doe is ready for pickup!'));
  assert.ok(!msg.includes('pata_parcel'));

  const msgFromFirstNameRef = buildInternalPickupWhatsAppMessage('Jane-000203', 'Assistant Staff', 'Jane Doe');
  assert.ok(msgFromFirstNameRef.includes('Your parcel from Jane Doe is ready for pickup!'));
});

test('extractCustomSellerFromNote extracts full name from staff tracking note', () => {
  assert.equal(
    extractCustomSellerFromNote('Dispatch created directly by PAP staff for custom seller: Jane Doe'),
    'Jane Doe',
  );
  assert.equal(
    extractCustomSellerFromNote('Dispatch created directly by PAP staff and received into sorting hub'),
    null,
  );
  assert.equal(extractCustomSellerFromNote(null), null);
});

test('stay is shown in hours under a day and in days after', () => {
  assert.equal(formatStay(ago(5), now), '5 hrs');
  assert.equal(formatStay(ago(24 * 4), now), '4 days');
  assert.equal(formatStay(ago(24 * 2 + 3), now), '2 days 3 hrs');
});

test('Internal Pick-up Ref uses the full Business Name and keeps the unique number', () => {
  assert.equal(internalPickupReference('HudsonEboso-012548', 'L and L'), 'L and L-012548');
  assert.equal(internalPickupReference('Owner-000970', "Cate's thrift"), "Cate's thrift-000970");
  assert.equal(internalPickupReference('Owner-000971', '  Cate’s thrift  '), 'Cate’s thrift-000971');
});

test('Internal Pick-up Ref retains the original code when no Business Name is saved', () => {
  assert.equal(internalPickupReference('HudsonEboso-012548', '  '), 'HudsonEboso-012548');
  assert.equal(internalPickupReference(null, 'L and L'), 'L and L');
  assert.equal(internalPickupReference(null, null), 'PAP-PENDING');
});

test('Internal Pick-up Ref preserves custom seller Ref # instead of staff business name', () => {
  assert.equal(internalPickupReference('Test-001901', 'Pata_Parcel', 'Test'), 'Test-001901');
  assert.equal(internalPickupReference('Jane-001902', 'Pata_Parcel', 'Jane Doe'), 'Jane-001902');
});

test('only staff-created dispatches count as internal pick-up', () => {
  assert.equal(isInternalPickup({ order_source: 'staff' }), true);
  assert.equal(isInternalPickup({ order_source: 'seller' }), false);
  assert.equal(isInternalPickup({ order_source: 'buyer_link' }), false);
});
