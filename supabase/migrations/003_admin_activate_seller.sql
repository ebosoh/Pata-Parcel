-- Migration: Admin Activate Seller Account
-- Allows admins to manually confirm a seller's email (bypass email delivery issues)
-- so they can log in, using the protected user_roles admin check and preserving account blocks.

CREATE OR REPLACE FUNCTION public.admin_activate_seller(_seller_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  _target_email TEXT;
  _banned_until TIMESTAMPTZ;
BEGIN
  -- 1. Verify caller is a protected pap_admin via user_roles (never trust profiles.role)
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'pap_admin') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only admins can activate seller accounts.');
  END IF;

  -- 2. Verify target exists in profiles and holds no staff/admin role
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _seller_id)
     OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _seller_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'This action is only available for seller accounts.');
  END IF;

  -- 3. Load auth account and enforce block protection
  SELECT email::TEXT, banned_until
    INTO _target_email, _banned_until
    FROM auth.users
   WHERE id = _seller_id
     FOR UPDATE;

  IF NOT FOUND OR _target_email IS NULL OR btrim(_target_email) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'No email address found for this seller.');
  END IF;

  IF _banned_until IS NOT NULL AND _banned_until > NOW() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'This account is blocked. Email activation cannot remove an account block.'
    );
  END IF;

  -- 4. Confirm only the selected seller's email (never lift bans or touch recovery tokens)
  UPDATE auth.users
     SET email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
         confirmation_token = '',
         updated_at         = NOW()
   WHERE id = _seller_id;

  UPDATE auth.identities
     SET identity_data = jsonb_set(COALESCE(identity_data, '{}'::jsonb), '{email_verified}', 'true'::jsonb, true),
         updated_at    = NOW()
   WHERE user_id = _seller_id
     AND provider = 'email';

  RETURN jsonb_build_object(
    'success', true,
    'email',   _target_email,
    'message', 'Seller account activated successfully.'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_sellers_auth_status()
RETURNS TABLE(
  id              UUID,
  email           TEXT,
  email_confirmed BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'pap_admin') THEN
    RAISE EXCEPTION 'Only admins can access seller auth status.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    COALESCE(u.email::TEXT, ''),
    (u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until <= NOW())) AS email_confirmed
  FROM auth.users u
  INNER JOIN public.profiles p ON p.id = u.id
  WHERE NOT EXISTS (
    SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_activate_seller(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_get_sellers_auth_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_activate_seller(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_sellers_auth_status() TO authenticated;
