-- Migration: Admin Activate Seller Account
-- Allows admins to manually confirm a seller's email (bypass email issues)
-- and mark their account as active so they can log in.

-- Drop existing functions if they exist
DROP FUNCTION IF EXISTS admin_activate_seller(UUID);
DROP FUNCTION IF EXISTS admin_get_sellers_auth_status();

-- RPC: admin_activate_seller
-- Confirms the seller's email in auth.users (email_confirmed_at)
-- so the user can log in even if they never received/clicked the confirmation email.
-- Only callable by pap_admin users.
CREATE OR REPLACE FUNCTION admin_activate_seller(_seller_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  _caller_role user_role;
  _target_email TEXT;
BEGIN
  -- 1. Verify caller is a pap_admin
  SELECT role INTO _caller_role
  FROM profiles
  WHERE id = auth.uid();

  IF _caller_role IS DISTINCT FROM 'pap_admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only admins can activate seller accounts.');
  END IF;

  -- 2. Verify target seller exists and is a seller (not staff/admin)
  IF NOT EXISTS (
    SELECT 1 FROM profiles WHERE id = _seller_id AND role = 'seller'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Seller not found or is not a seller account.');
  END IF;

  -- 3. Get the seller's email from auth.users
  SELECT email INTO _target_email
  FROM auth.users
  WHERE id = _seller_id;

  IF _target_email IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No auth account found for this seller.');
  END IF;

  -- 4. Confirm the seller's email and clear any ban/suspended state
  UPDATE auth.users
  SET
    email_confirmed_at   = COALESCE(email_confirmed_at, NOW()),
    confirmation_token   = '',
    recovery_token       = '',
    banned_until         = NULL,
    updated_at           = NOW()
  WHERE id = _seller_id;

  RETURN jsonb_build_object(
    'success', true,
    'email',   _target_email,
    'message', 'Seller account activated successfully.'
  );
END;
$$;

-- RPC: admin_get_sellers_auth_status
-- Returns email and email_confirmed_at for all seller accounts.
-- Only callable by pap_admin users.
CREATE OR REPLACE FUNCTION admin_get_sellers_auth_status()
RETURNS TABLE(
  id              UUID,
  email           TEXT,
  email_confirmed BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  _caller_role user_role;
BEGIN
  SELECT role INTO _caller_role
  FROM profiles
  WHERE id = auth.uid();

  IF _caller_role IS DISTINCT FROM 'pap_admin' THEN
    RAISE EXCEPTION 'Only admins can access seller auth status.';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.email::TEXT,
    (u.email_confirmed_at IS NOT NULL) AS email_confirmed
  FROM auth.users u
  INNER JOIN profiles p ON p.id = u.id
  WHERE p.role = 'seller';
END;
$$;

-- Grant execute to authenticated users (the functions themselves enforce admin-only)
GRANT EXECUTE ON FUNCTION admin_activate_seller(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION admin_get_sellers_auth_status() TO authenticated;
