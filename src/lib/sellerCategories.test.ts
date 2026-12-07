import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  normalizeSellerCategory,
  isPickupPointParcel,
  isCategory2SelfDispatchParcel,
  getSelfDispatchTargetName,
  getCategory2ParcelTable,
  getSellerParcelStatusDisplay,
} from './sellerCategories';

test('normalizeSellerCategory defaults to 1 unless 2 is specified', () => {
  assert.equal(normalizeSellerCategory(undefined), 1);
  assert.equal(normalizeSellerCategory(null), 1);
  assert.equal(normalizeSellerCategory(1), 1);
  assert.equal(normalizeSellerCategory('1'), 1);
  assert.equal(normalizeSellerCategory(2), 2);
  assert.equal(normalizeSellerCategory('2'), 2);
});

test('isPickupPointParcel identifies Pickup point orders and excludes SACCOs and other methods', () => {
  assert.equal(isPickupPointParcel({ sending_method: 'pata_parcel', psv_sacco: null }), true);
  assert.equal(isPickupPointParcel({ sending_method: 'psv', psv_sacco: 'Pickup point' }), true);
  assert.equal(isPickupPointParcel({ sending_method: 'psv', psv_sacco: '2NK' }), false);
  assert.equal(isPickupPointParcel({ sending_method: 'pickup_mtaani', psv_sacco: null }), false);
  assert.equal(isPickupPointParcel({ sending_method: 'door_to_door', psv_sacco: null }), false);
  assert.equal(isPickupPointParcel({ sending_method: 'psv_driver', psv_sacco: null }), false);
});

test('isCategory2SelfDispatchParcel only matches Category 2 non-Pickup-Point orders', () => {
  assert.equal(isCategory2SelfDispatchParcel({ sending_method: 'psv', psv_sacco: '2NK' }, 1), false);
  assert.equal(isCategory2SelfDispatchParcel({ sending_method: 'pata_parcel', psv_sacco: null }, 2), false);
  assert.equal(isCategory2SelfDispatchParcel({ sending_method: 'psv', psv_sacco: '2NK' }, 2), true);
  assert.equal(isCategory2SelfDispatchParcel({ sending_method: 'pickup_mtaani', psv_sacco: null }, 2), true);
});

test('getSelfDispatchTargetName formats SACCO and fallback method names cleanly', () => {
  assert.equal(getSelfDispatchTargetName({ sending_method: 'psv', psv_sacco: '2nk sacco' }), '2NK');
  assert.equal(getSelfDispatchTargetName({ sending_method: 'psv', psv_sacco: 'Ena Coach' }), 'Ena Coach');
  assert.equal(getSelfDispatchTargetName({ sending_method: 'pickup_mtaani', psv_sacco: null }), 'Pick-up Mtaani');
  assert.equal(getSelfDispatchTargetName({ sending_method: 'door_to_door', psv_sacco: null }), 'Door to Door');
  assert.equal(getSelfDispatchTargetName({ sending_method: 'psv_driver', psv_sacco: null }), 'PSV-Driver');
});

test('getCategory2ParcelTable routes queued orders to pickup_point or self_dispatch and dispatched orders to all', () => {
  assert.equal(
    getCategory2ParcelTable({
      sending_method: 'pata_parcel',
      psv_sacco: null,
      tracking_status: 'awaiting_verification',
    }),
    'pickup_point',
  );
  assert.equal(
    getCategory2ParcelTable({
      sending_method: 'psv',
      psv_sacco: 'Super Metro',
      tracking_status: 'awaiting_verification',
    }),
    'self_dispatch',
  );
  assert.equal(
    getCategory2ParcelTable({
      sending_method: 'pata_parcel',
      psv_sacco: null,
      tracking_status: 'dispatched_to_pap',
    }),
    'all',
  );
  assert.equal(
    getCategory2ParcelTable({
      sending_method: 'psv',
      psv_sacco: 'Super Metro',
      tracking_status: 'sent',
    }),
    'all',
  );
});

test('getSellerParcelStatusDisplay formats Dispatched to Pata-Parcel and Sent / Dispatched to {SACCO}', () => {
  assert.deepEqual(
    getSellerParcelStatusDisplay({
      tracking_status: 'dispatched_to_pap',
      sending_method: 'pata_parcel',
      psv_sacco: null,
    }),
    { primary: 'Dispatched to Pata-Parcel' },
  );
  assert.deepEqual(
    getSellerParcelStatusDisplay({
      tracking_status: 'sent',
      sending_method: 'psv',
      psv_sacco: '2nk',
    }),
    { primary: 'Sent', secondary: 'Dispatched to 2NK' },
  );
});
