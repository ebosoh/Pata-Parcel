import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  filterAndSortArrivalParcels,
  formatArrivalBannerMessage,
  getArrivalSellerName,
  groupArrivalParcelsBySeller,
  isArrivalQueueParcel,
  isHubPickupParcel,
  isReceivedHubPickupParcel,
  type ArrivalQueueParcelLike,
} from './arrivalQueue.ts';

const sampleParcels: ArrivalQueueParcelLike[] = [
  {
    id: 'p1',
    reference_number: 'ZuriStyles-000101',
    seller_id: 's-zuri',
    buyer_name: 'Alice Wanjiku',
    buyer_phone: '0711000111',
    destination: 'Nairobi',
    sending_method: 'pata_parcel',
    tracking_status: 'dispatched_to_pap',
    created_at: '2026-12-06T09:00:00.000Z',
    seller: { business_name: 'Zuri Styles', owner_name: 'Zuri Njeri', phone: '0700111222' },
  },
  {
    id: 'p2',
    reference_number: 'AlphaShoes-000102',
    seller_id: 's-alpha',
    buyer_name: 'Brian Otieno',
    buyer_phone: '0722000222',
    destination: 'Nairobi',
    sending_method: 'pata_parcel',
    tracking_status: 'dispatched_to_pap',
    created_at: '2026-12-08T08:30:00.000Z',
    seller: { business_name: 'Alpha Shoes', owner_name: 'Peter Alpha', phone: '0700333444' },
  },
  {
    id: 'p3',
    reference_number: 'AlphaShoes-000103',
    seller_id: 's-alpha',
    buyer_name: 'Cynthia Chebet',
    buyer_phone: '0733000333',
    destination: 'Nairobi',
    sending_method: 'pata_parcel',
    tracking_status: 'dispatched_to_pap',
    created_at: '2026-12-07T14:15:00.000Z',
    seller: { business_name: 'Alpha Shoes', owner_name: 'Peter Alpha', phone: '0700333444' },
  },
  {
    id: 'p4',
    reference_number: 'MamaBoho-000104',
    seller_id: 's-mama',
    buyer_name: 'David Mwangi',
    buyer_phone: '0744000444',
    destination: 'Nairobi',
    sending_method: 'pata_parcel',
    tracking_status: 'sorting',
    created_at: '2026-12-08T10:00:00.000Z',
    seller: { business_name: 'Mama Boho', owner_name: 'Mary Wambui', phone: '0700555666' },
  },
];

test('arriving parcels wait in Arrival Queue and do not enter Pending Pick-up until received', () => {
  // Unverified buyer order link is neither in Arrival Queue nor Pending Pick-up
  assert.equal(
    isArrivalQueueParcel({ sending_method: 'pata_parcel', tracking_status: 'awaiting_verification' }),
    false,
  );
  assert.equal(
    isReceivedHubPickupParcel({ sending_method: 'pata_parcel', tracking_status: 'awaiting_verification' }),
    false,
  );

  // Seller-dispatched Pickup Point parcel enters Arrival Queue, NOT Pending Pick-up
  assert.equal(
    isArrivalQueueParcel({ sending_method: 'pata_parcel', tracking_status: 'dispatched_to_pap' }),
    true,
  );
  assert.equal(
    isReceivedHubPickupParcel({ sending_method: 'pata_parcel', tracking_status: 'dispatched_to_pap' }),
    false,
  );

  // Once received ('sorting'), it leaves Arrival Queue and joins Pending Pick-up
  assert.equal(
    isArrivalQueueParcel({ sending_method: 'pata_parcel', tracking_status: 'sorting' }),
    false,
  );
  assert.equal(
    isReceivedHubPickupParcel({ sending_method: 'pata_parcel', tracking_status: 'sorting' }),
    true,
  );

  // External SACCO parcel is not a hub pickup parcel
  assert.equal(
    isHubPickupParcel({ sending_method: 'psv', psv_sacco: '2NK', order_source: 'seller' }),
    false,
  );
  assert.equal(
    isArrivalQueueParcel({ sending_method: 'psv', psv_sacco: '2NK', tracking_status: 'dispatched_to_pap' }),
    false,
  );
});

test('filterAndSortArrivalParcels searches by seller, buyer, phone, reference, and filters by seller/date', () => {
  const arriving = sampleParcels.filter(isArrivalQueueParcel);
  assert.equal(arriving.length, 3);

  // Search by seller name
  const zuri = filterAndSortArrivalParcels(arriving, { searchQuery: 'zuri' });
  assert.deepEqual(zuri.map((p) => p.id), ['p1']);

  // Search by buyer name
  const cynthia = filterAndSortArrivalParcels(arriving, { searchQuery: 'cynthia' });
  assert.deepEqual(cynthia.map((p) => p.id), ['p3']);

  // Filter by seller ID
  const alphaOnly = filterAndSortArrivalParcels(arriving, { sellerFilter: 's-alpha' });
  assert.equal(alphaOnly.length, 2);

  // Filter by date
  const dec8 = filterAndSortArrivalParcels(arriving, { dateFilter: '2026-12-08' });
  assert.deepEqual(dec8.map((p) => p.id), ['p2']);
});

test('filterAndSortArrivalParcels sorts by date (newest/oldest) and seller (A-Z/Z-A)', () => {
  const arriving = sampleParcels.filter(isArrivalQueueParcel);

  assert.deepEqual(
    filterAndSortArrivalParcels(arriving, { sortBy: 'date_desc' }).map((p) => p.id),
    ['p2', 'p3', 'p1'],
  );

  assert.deepEqual(
    filterAndSortArrivalParcels(arriving, { sortBy: 'date_asc' }).map((p) => p.id),
    ['p1', 'p3', 'p2'],
  );

  assert.deepEqual(
    filterAndSortArrivalParcels(arriving, { sortBy: 'seller_asc' }).map((p) => p.id),
    ['p2', 'p3', 'p1'],
  );

  assert.deepEqual(
    filterAndSortArrivalParcels(arriving, { sortBy: 'seller_desc' }).map((p) => p.id),
    ['p1', 'p2', 'p3'],
  );
});

test('groupArrivalParcelsBySeller orders seller groups by seller name or arrival date', () => {
  const arriving = sampleParcels.filter(isArrivalQueueParcel);

  const bySellerAsc = groupArrivalParcelsBySeller(arriving, 'seller_asc');
  assert.deepEqual(bySellerAsc.map((g) => g.sellerName), ['Alpha Shoes', 'Zuri Styles']);

  const bySellerDesc = groupArrivalParcelsBySeller(arriving, 'seller_desc');
  assert.deepEqual(bySellerDesc.map((g) => g.sellerName), ['Zuri Styles', 'Alpha Shoes']);

  const byOldest = groupArrivalParcelsBySeller(arriving, 'date_asc');
  assert.deepEqual(byOldest.map((g) => g.sellerName), ['Zuri Styles', 'Alpha Shoes']);
});

test('getArrivalSellerName falls back to reference prefix and formatArrivalBannerMessage pluralizes', () => {
  assert.equal(
    getArrivalSellerName({ reference_number: 'ReginahWangui-000522', seller: null }),
    'ReginahWangui',
  );
  assert.equal(formatArrivalBannerMessage(0), '');
  assert.equal(
    formatArrivalBannerMessage(1),
    '1 parcel waiting to be received in The Arrival Queue',
  );
  assert.equal(
    formatArrivalBannerMessage(4),
    '4 parcels waiting to be received in The Arrival Queue',
  );
});
