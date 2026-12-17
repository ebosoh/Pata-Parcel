import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { deferredAuthUpdate, emailLinkProblem, signInProblem, signupOutcome } from './authFlow';

test('a signup with a session never asks for email confirmation again', () => {
  assert.equal(signupOutcome({ session: { user: { id: 'confirmed-user' } }, user: { identities: [{}] } }), 'signed-in');
});

test('a confirmed existing account response leads to sign in, not another confirmation prompt', () => {
  assert.equal(signupOutcome({ session: null, user: { identities: [] } }), 'existing-account');
});

test('a new account without a session still requires its first email confirmation', () => {
  assert.equal(signupOutcome({ session: null, user: { identities: [{}] } }), 'confirmation-required');
});

test('an incomplete signup is not reported as a confirmation email being sent', () => {
  assert.equal(signupOutcome({ session: null, user: null }), 'incomplete');
});

test('profile reads run only after the auth callback releases its session lock', async () => {
  let lockHeld = true;
  let callbackRan = false;
  const update = deferredAuthUpdate(async () => {
    callbackRan = true;
    assert.equal(lockHeld, false);
  });
  update.schedule('confirmed-session');
  lockHeld = false;
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(callbackRan, true);
  update.dispose();
});

test('a newer auth event supersedes older session work', async () => {
  const applied: string[] = [];
  const update = deferredAuthUpdate<string>(async (value, isCurrent) => {
    await new Promise(resolve => setTimeout(resolve, value === 'old-session' ? 25 : 0));
    if (isCurrent()) applied.push(value);
  });
  update.schedule('old-session');
  await new Promise(resolve => setTimeout(resolve, 5));
  update.schedule('confirmed-session');
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.deepEqual(applied, ['confirmed-session']);
  update.dispose();
});

test('leaving the login page cancels pending session updates', async () => {
  const applied: string[] = [];
  const update = deferredAuthUpdate<string>(async value => { applied.push(value); });
  update.schedule('confirmed-session');
  update.dispose();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(applied, []);
});

test('registering again before confirming warns that the first password still applies', () => {
  assert.equal(
    signupOutcome({
      session: null,
      user: { identities: [{}], created_at: '2026-12-17T08:41:13.5Z', confirmation_sent_at: '2026-12-17T08:42:18.5Z' },
    }),
    'already-registered-unconfirmed',
  );
});

test('a first registration is not mistaken for a repeat one', () => {
  assert.equal(
    signupOutcome({
      session: null,
      user: { identities: [{}], created_at: '2026-12-16T11:07:55.65Z', confirmation_sent_at: '2026-12-16T11:07:55.72Z' },
    }),
    'confirmation-required',
  );
});

test('a wrong password offers a password reset, an unconfirmed email offers a new link', () => {
  assert.equal(signInProblem({ message: 'Invalid login credentials', code: 'invalid_credentials' }).kind, 'wrong-credentials');
  assert.equal(signInProblem({ message: 'Email not confirmed' }).kind, 'unconfirmed');
  assert.equal(signInProblem({ message: 'Network down' }).kind, 'other');
});

test('an expired email link is explained, a normal address is not', () => {
  assert.ok(emailLinkProblem('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'));
  assert.equal(emailLinkProblem(''), null);
  assert.equal(emailLinkProblem('#access_token=abc&type=signup'), null);
});
