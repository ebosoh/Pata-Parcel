export interface SignupResultData {
  session: unknown | null;
  user: {
    identities?: unknown[];
    created_at?: string | undefined;
    confirmation_sent_at?: string | undefined;
  } | null;
}

// An address that registered earlier and never confirmed gets a fresh link, but
// Auth keeps the FIRST password: the one typed on this later attempt is ignored.
const REPEAT_SIGNUP_GAP_MS = 10_000;

export function signupOutcome(data: SignupResultData) {
  if (data.session) return 'signed-in';
  // Auth deliberately returns an empty identity list for an existing confirmed
  // account. It does not send another confirmation email in this case.
  if (data.user?.identities?.length === 0) return 'existing-account';
  if (!data.user) return 'incomplete';
  const created = Date.parse(data.user.created_at ?? '');
  const sent = Date.parse(data.user.confirmation_sent_at ?? '');
  if (Number.isFinite(created) && Number.isFinite(sent) && sent - created > REPEAT_SIGNUP_GAP_MS) {
    return 'already-registered-unconfirmed';
  }
  return 'confirmation-required';
}

export type SignInProblem = 'wrong-credentials' | 'unconfirmed' | 'other';

/** Turns a sign-in failure into what the person can do about it. */
export function signInProblem(error: { message?: string | undefined; code?: string | undefined } | null | undefined): {
  kind: SignInProblem;
  message: string;
} {
  const code = error?.code ?? '';
  const text = (error?.message ?? '').toLowerCase();
  if (code === 'email_not_confirmed' || text.includes('email not confirmed')) {
    return {
      kind: 'unconfirmed',
      message: 'Your email is not confirmed yet. Open the newest confirmation email we sent you, or send a new one below.',
    };
  }
  if (code === 'invalid_credentials' || text.includes('invalid login credentials')) {
    return {
      kind: 'wrong-credentials',
      message: 'The email or password is not correct. Check the email for typing mistakes, or set a new password below.',
    };
  }
  return { kind: 'other', message: error?.message || 'Sign in failed. Please try again.' };
}

/** Reads the failure Auth appends to the address when an emailed link no longer works. */
export function emailLinkProblem(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (!params.get('error') && !params.get('error_code')) return null;
  return 'That email link has expired or was already used. If your account is already confirmed, just sign in. Otherwise use the newest email we sent, or ask for a new link below.';
}

// Auth subscribers run while the auth client's session lock is held. Schedule
// database work after the subscriber returns, and ignore stale/unmounted reads.
export function deferredAuthUpdate<T>(apply: (value: T, isCurrent: () => boolean) => Promise<void>) {
  let revision = 0;
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    schedule(value: T) {
      const currentRevision = ++revision;
      clearTimeout(timer);
      timer = setTimeout(() => {
        void apply(value, () => active && currentRevision === revision);
      }, 0);
    },
    dispose() {
      active = false;
      ++revision;
      clearTimeout(timer);
    },
  };
}