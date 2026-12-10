import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  canDeleteParcel,
  canEditParcel,
  getParcelStageChangeNote,
} from './parcelControls.ts';

test('canEditParcel allows pap_admin and assistant_staff only', () => {
  assert.equal(canEditParcel('pap_admin'), true);
  assert.equal(canEditParcel('assistant_staff'), true);
  assert.equal(canEditParcel('pap_staff'), false);
  assert.equal(canEditParcel('seller'), false);
  assert.equal(canEditParcel(null), false);
  assert.equal(canEditParcel(undefined), false);
});

test('canDeleteParcel allows pap_admin only and excludes assistant_staff', () => {
  assert.equal(canDeleteParcel('pap_admin'), true);
  assert.equal(canDeleteParcel('assistant_staff'), false);
  assert.equal(canDeleteParcel('pap_staff'), false);
  assert.equal(canDeleteParcel('seller'), false);
  assert.equal(canDeleteParcel(null), false);
  assert.equal(canDeleteParcel(undefined), false);
});

test('getParcelStageChangeNote attributes stage change to the acting role', () => {
  assert.equal(getParcelStageChangeNote('assistant_staff'), 'Stage changed by assistant staff');
  assert.equal(getParcelStageChangeNote('pap_admin'), 'Stage changed by admin');
});
