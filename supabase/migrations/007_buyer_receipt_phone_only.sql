-- Allow buyers to lookup and download their receipts using only their phone number
-- on the seller's order link (tracking code is now optional).

CREATE OR REPLACE FUNCTION public.get_buyer_order_receipts(
  _order_link_code TEXT,
  _phone TEXT,
  _tracking_code TEXT DEFAULT ''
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

  IF _phone9 IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter a valid Kenyan phone number.');
  END IF;

  SELECT p.id INTO _seller_id
  FROM public.profiles p
  WHERE p.order_link_code = _order_link_code
  LIMIT 1;

  IF _seller_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid seller link.');
  END IF;

  -- If tracking code was provided, verify exact match
  IF _code_clean <> '' THEN
    SELECT * INTO _matched_parcel
    FROM public.parcels pr
    WHERE lower(btrim(pr.reference_number)) = lower(_code_clean)
      AND public.normalize_ke_phone_last9(pr.buyer_phone) = _phone9
    LIMIT 1;

    IF _matched_parcel.id IS NULL THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error', 'No matching order found for that phone number and order code.'
      );
    END IF;
  END IF;

  -- Return matched order and any older/all orders for this same buyer phone with this seller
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
  WHERE public.normalize_ke_phone_last9(o.buyer_phone) = _phone9
    AND (
      o.seller_id = _seller_id
      OR (_matched_parcel.seller_id IS NOT NULL AND o.seller_id = _matched_parcel.seller_id)
    )
    AND (_matched_parcel.created_at IS NULL OR o.created_at <= _matched_parcel.created_at);

  IF _orders IS NULL OR jsonb_array_length(_orders) = 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'No orders found for this phone number with this seller.'
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'orders', _orders
  );
END;
$$;

-- Allow receipt download grant with optional tracking code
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
  _matched_parcel public.parcels%ROWTYPE;
  _object_path TEXT;
BEGIN
  IF _order_link_code IS NULL OR _order_link_code !~ '^[a-f0-9]{10}$' OR _receipt_id IS NULL THEN
    RETURN NULL;
  END IF;

  _phone9 := public.normalize_ke_phone_last9(_phone);
  _code_clean := btrim(COALESCE(_tracking_code, ''));
  IF _phone9 IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT p.id INTO _seller_id
  FROM public.profiles p
  WHERE p.order_link_code = _order_link_code
  LIMIT 1;

  IF _seller_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF _code_clean <> '' THEN
    SELECT * INTO _matched_parcel
    FROM public.parcels pr
    WHERE lower(btrim(pr.reference_number)) = lower(_code_clean)
      AND public.normalize_ke_phone_last9(pr.buyer_phone) = _phone9
    LIMIT 1;
  END IF;

  SELECT r.receipt_image_url INTO _object_path
  FROM public.parcel_receipts r
  JOIN public.parcels o ON o.id = r.parcel_id
  WHERE r.id = _receipt_id
    AND public.normalize_ke_phone_last9(o.buyer_phone) = _phone9
    AND (
      o.seller_id = _seller_id
      OR (_matched_parcel.seller_id IS NOT NULL AND o.seller_id = _matched_parcel.seller_id)
    )
    AND (_matched_parcel.created_at IS NULL OR o.created_at <= _matched_parcel.created_at)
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

  DELETE FROM public.buyer_receipt_download_grants WHERE expires_at <= NOW();
  INSERT INTO public.buyer_receipt_download_grants (object_name, expires_at)
  VALUES (_object_path, NOW() + INTERVAL '30 seconds');

  RETURN _object_path;
END;
$$;

-- Overload for grant_buyer_receipt_download with 3 args (without tracking code)
CREATE OR REPLACE FUNCTION public.grant_buyer_receipt_download(
  _order_link_code TEXT,
  _phone TEXT,
  _receipt_id UUID
)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.grant_buyer_receipt_download(_order_link_code, _phone, '', _receipt_id);
$$;

REVOKE ALL ON FUNCTION public.get_buyer_order_receipts(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_buyer_order_receipts(TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.grant_buyer_receipt_download(TEXT, TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grant_buyer_receipt_download(TEXT, TEXT, TEXT, UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.grant_buyer_receipt_download(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grant_buyer_receipt_download(TEXT, TEXT, UUID) TO anon, authenticated;
