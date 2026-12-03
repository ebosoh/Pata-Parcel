-- Migration: Buyer Self-Service Receipt Download & Staff Receipt Upload Queue
-- 1. Optional escape hatch for staff to dismiss a PSV parcel that does not require a receipt
ALTER TABLE public.parcels
  ADD COLUMN IF NOT EXISTS receipt_not_required BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Ephemeral 30-second download grants so anon buyers can download ONLY receipts
--    they proved ownership of via (order_link_code + phone + order_code).
CREATE TABLE IF NOT EXISTS public.buyer_receipt_download_grants (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  object_name TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 seconds')
);

CREATE INDEX IF NOT EXISTS idx_buyer_receipt_grants_lookup
  ON public.buyer_receipt_download_grants (object_name, expires_at);

ALTER TABLE public.buyer_receipt_download_grants ENABLE ROW LEVEL SECURITY;
-- No direct table policies: only SECURITY DEFINER RPCs and Storage RLS read/write this table.

-- Normalize any Kenyan phone format (07..., +2547..., 2547..., 7...) to its last 9 digits
CREATE OR REPLACE FUNCTION public.normalize_ke_phone_last9(_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  _digits TEXT;
BEGIN
  IF _phone IS NULL THEN
    RETURN NULL;
  END IF;
  _digits := regexp_replace(_phone, '\D', '', 'g');
  IF length(_digits) < 9 THEN
    RETURN NULL;
  END IF;
  RETURN right(_digits, 9);
END;
$$;

-- 3. Buyer lookup RPC: verifies seller order_link_code + buyer phone + order code,
--    then returns that order AND older orders' receipts for the same buyer phone with that seller.
CREATE OR REPLACE FUNCTION public.get_buyer_order_receipts(
  _order_link_code TEXT,
  _phone TEXT,
  _tracking_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _seller_id UUID;
  _phone9 TEXT;
  _code_clean TEXT;
  _matched_parcel public.parcels%ROWTYPE;
  _orders JSONB;
BEGIN
  IF _order_link_code IS NULL OR _order_link_code !~ '^[a-f0-9]{10}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid seller link.');
  END IF;

  _phone9 := public.normalize_ke_phone_last9(_phone);
  _code_clean := btrim(COALESCE(_tracking_code, ''));

  IF _phone9 IS NULL OR _code_clean = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter both your phone number and order code.');
  END IF;

  SELECT p.id INTO _seller_id
  FROM public.profiles p
  WHERE p.order_link_code = _order_link_code
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id)
  LIMIT 1;

  IF _seller_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid seller link.');
  END IF;

  -- Verify exact match on seller + tracking code + normalized buyer phone
  SELECT * INTO _matched_parcel
  FROM public.parcels pr
  WHERE pr.seller_id = _seller_id
    AND lower(pr.reference_number) = lower(_code_clean)
    AND public.normalize_ke_phone_last9(pr.buyer_phone) = _phone9
  LIMIT 1;

  IF _matched_parcel.id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'No matching order found for that phone number and order code.'
    );
  END IF;

  -- Return matched order and any older orders for this same buyer phone with this seller
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'parcel_id', o.id,
        'reference_number', o.reference_number,
        'tracking_status', o.tracking_status,
        'sending_method', o.sending_method,
        'destination', o.destination,
        'psv_sacco', o.psv_sacco,
        'created_at', o.created_at,
        'receipts', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id', r.id,
                'created_at', r.created_at
              )
              ORDER BY r.created_at DESC
            ),
            '[]'::jsonb
          )
          FROM public.parcel_receipts r
          WHERE r.parcel_id = o.id
        )
      )
      ORDER BY o.created_at DESC
    ),
    '[]'::jsonb
  ) INTO _orders
  FROM public.parcels o
  WHERE o.seller_id = _seller_id
    AND public.normalize_ke_phone_last9(o.buyer_phone) = _phone9
    AND o.created_at <= _matched_parcel.created_at;

  RETURN jsonb_build_object(
    'ok', true,
    'orders', _orders
  );
END;
$$;

-- 4. Verify & grant a 30-second Storage read for a specific receipt download
CREATE OR REPLACE FUNCTION public.grant_buyer_receipt_download(
  _order_link_code TEXT,
  _phone TEXT,
  _tracking_code TEXT,
  _receipt_id UUID
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _seller_id UUID;
  _phone9 TEXT;
  _code_clean TEXT;
  _matched_created_at TIMESTAMPTZ;
  _object_path TEXT;
BEGIN
  IF _order_link_code IS NULL OR _order_link_code !~ '^[a-f0-9]{10}$' OR _receipt_id IS NULL THEN
    RETURN NULL;
  END IF;

  _phone9 := public.normalize_ke_phone_last9(_phone);
  _code_clean := btrim(COALESCE(_tracking_code, ''));
  IF _phone9 IS NULL OR _code_clean = '' THEN
    RETURN NULL;
  END IF;

  SELECT p.id INTO _seller_id
  FROM public.profiles p
  WHERE p.order_link_code = _order_link_code
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id)
  LIMIT 1;

  IF _seller_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT pr.created_at INTO _matched_created_at
  FROM public.parcels pr
  WHERE pr.seller_id = _seller_id
    AND lower(pr.reference_number) = lower(_code_clean)
    AND public.normalize_ke_phone_last9(pr.buyer_phone) = _phone9
  LIMIT 1;

  IF _matched_created_at IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT r.receipt_image_url INTO _object_path
  FROM public.parcel_receipts r
  JOIN public.parcels o ON o.id = r.parcel_id
  WHERE r.id = _receipt_id
    AND o.seller_id = _seller_id
    AND public.normalize_ke_phone_last9(o.buyer_phone) = _phone9
    AND o.created_at <= _matched_created_at
  LIMIT 1;

  IF _object_path IS NULL THEN
    RETURN NULL;
  END IF;

  IF _object_path ~* '^https?://' THEN
    _object_path := substring(_object_path FROM '/storage/v1/object/(?:public|sign|authenticated)/receipts/([^?]+)');
  END IF;

  IF _object_path IS NULL OR _object_path !~ '^receipts/' THEN
    RETURN NULL;
  END IF;

  -- Prune expired grants and insert a 30-second grant for this exact file
  DELETE FROM public.buyer_receipt_download_grants WHERE expires_at <= NOW();
  INSERT INTO public.buyer_receipt_download_grants (object_name, expires_at)
  VALUES (_object_path, NOW() + INTERVAL '30 seconds');

  RETURN _object_path;
END;
$$;

-- 5. SECURITY DEFINER helper + Storage RLS policy allowing anon download ONLY for active 30-second verified grants
CREATE OR REPLACE FUNCTION public.has_active_buyer_receipt_grant(_object_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _object_name IS NOT NULL
    AND _object_name ~ '^receipts/'
    AND EXISTS (
      SELECT 1
      FROM public.buyer_receipt_download_grants g
      WHERE g.object_name = _object_name
        AND g.expires_at > NOW()
    );
$$;

REVOKE ALL ON FUNCTION public.has_active_buyer_receipt_grant(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_active_buyer_receipt_grant(TEXT) TO anon, authenticated;

DROP POLICY IF EXISTS "Verified buyer receipt downloads" ON storage.objects;
CREATE POLICY "Verified buyer receipt downloads" ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (
    bucket_id = 'receipts'
    AND (storage.foldername(name))[1] = 'receipts'
    AND public.has_active_buyer_receipt_grant(name)
  );

REVOKE ALL ON FUNCTION public.get_buyer_order_receipts(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_buyer_order_receipts(TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.grant_buyer_receipt_download(TEXT, TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grant_buyer_receipt_download(TEXT, TEXT, TEXT, UUID) TO anon, authenticated;
