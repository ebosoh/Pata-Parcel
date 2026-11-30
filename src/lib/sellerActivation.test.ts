import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sellerAccountAction } from './sellerActivation';

function access(admin = true, seller = true, blocked = false) {
  let confirmed = false;
  let writes = 0;
  return {
    isAdmin: async () => admin,
    isSeller: async () => seller,
    getStatus: async () => ({ email: 'seller@example.test', active: confirmed, blocked }),
    confirmEmail: async () => { writes++; confirmed = true; },
    writes: () => writes,
  };
}

test('an admin can activate an unconfirmed seller and read back active status', async () => {
  const client = access();
  assert.equal((await sellerAccountAction(client, 'seller', true)).active, true);
  assert.equal(client.writes(), 1);
});
test('non-admins cannot activate sellers', async () => {
  const client = access(false);
  await assert.rejects(sellerAccountAction(client, 'seller', true), /Only admins/);
  assert.equal(client.writes(), 0);
});
test('activation cannot target a staff account', async () => {
  const client = access(true, false);
  await assert.rejects(sellerAccountAction(client, 'staff', true), /only available for seller/);
  assert.equal(client.writes(), 0);
});
test('reading account status never confirms email', async () => {
  const client = access();
  assert.equal((await sellerAccountAction(client, 'seller', false)).active, false);
  assert.equal(client.writes(), 0);
});
test('activation cannot lift an account block', async () => {
  const client = access(true, true, true);
  await assert.rejects(sellerAccountAction(client, 'seller', true), /blocked/);
  assert.equal(client.writes(), 0);
});