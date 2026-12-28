-- Update staff_create_parcel so Custom Seller (No Account) dispatches:
-- 1. Generate reference_number using ONLY the first name of custom_seller_name
--    (e.g. "Jane Doe" -> "Jane-000523" instead of "JaneDoe-000523").
-- 2. Store the full custom_seller_name on parcels so WhatsApp messages and UI
--    can show "Jane Doe" instead of the staff profile / reference prefix.

ALTER TABLE public.parcels
  ADD COLUMN IF NOT EXISTS custom_seller_name text;

CREATE OR REPLACE FUNCTION public.staff_create_parcel(
  _seller_id uuid,
  _input jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_parcel public.parcels%ROWTYPE;
  v_custom_seller text := NULLIF(btrim(COALESCE(_input->>'custom_seller_name', '')), '');
  v_target_seller_id uuid;
  v_custom_ref text := NULL;
  v_first_name text;
  v_prefix text;
  v_seq bigint;
BEGIN
  IF v_caller IS NULL OR NOT (
    public.has_role(v_caller, 'pap_admin')
    OR public.has_role(v_caller, 'pap_staff')
    OR public.has_role(v_caller, 'assistant_staff')
  ) THEN
    RETURN jsonb_build_object('error', 'Only PAP staff or admins can create staff dispatches');
  END IF;

  IF _seller_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE id = _seller_id AND role = 'seller'
    ) THEN
      RETURN jsonb_build_object('error', 'Please select a valid seller');
    END IF;
    v_target_seller_id := _seller_id;
  ELSIF v_custom_seller IS NOT NULL THEN
    v_target_seller_id := v_caller;
    v_seq := nextval('public.parcel_ref_seq');
    -- Use only the first name (first whitespace-separated word) of custom_seller_name
    v_first_name := split_part(regexp_replace(btrim(v_custom_seller), '\s+', ' ', 'g'), ' ', 1);
    v_prefix := regexp_replace(initcap(v_first_name), '[^a-zA-Z0-9]+', '', 'g');
    IF v_prefix IS NULL OR v_prefix = '' THEN
      v_prefix := 'Seller';
    END IF;
    v_custom_ref := v_prefix || '-' || lpad(v_seq::text, 6, '0');
  ELSE
    RETURN jsonb_build_object('error', 'Please select a seller or enter a custom seller name');
  END IF;

  INSERT INTO public.parcels (
    seller_id,
    custom_seller_name,
    reference_number,
    buyer_name,
    buyer_phone,
    destination,
    sending_method,
    psv_sacco,
    pick_point,
    package_type,
    package_description,
    num_packages,
    total_sending_fee,
    goods_amount,
    payment_code,
    product_image_url,
    payment_status,
    tracking_status,
    order_source
  )
  VALUES (
    v_target_seller_id,
    v_custom_seller,
    v_custom_ref,
    btrim(COALESCE(_input->>'buyer_name', '')),
    btrim(COALESCE(_input->>'buyer_phone', '')),
    COALESCE(NULLIF(btrim(_input->>'destination'), ''), 'Nairobi'),
    COALESCE(NULLIF(btrim(_input->>'sending_method'), ''), 'pata_parcel'),
    NULLIF(btrim(_input->>'psv_sacco'), ''),
    NULLIF(btrim(_input->>'pick_point'), ''),
    COALESCE(NULLIF(btrim(_input->>'package_type'), ''), 'Parcel'),
    NULLIF(btrim(_input->>'package_description'), ''),
    1,
    COALESCE((_input->>'sending_fee')::numeric, 0),
    NULLIF(_input->>'goods_amount', '')::numeric,
    NULLIF(btrim(_input->>'payment_code'), ''),
    NULLIF(btrim(_input->>'product_image_url'), ''),
    'paid',
    'sorting',
    'staff'
  )
  RETURNING * INTO v_parcel;

  -- Ensure custom seller Ref # is preserved if the BEFORE INSERT trigger unconditionally
  -- overwrote NEW.reference_number using seller_id (the assistant's profile).
  IF v_custom_ref IS NOT NULL AND v_parcel.reference_number IS DISTINCT FROM v_custom_ref THEN
    UPDATE public.parcels
    SET reference_number = v_custom_ref
    WHERE id = v_parcel.id
    RETURNING * INTO v_parcel;
  END IF;

  INSERT INTO public.parcel_tracking (parcel_id, status, updated_by, notes)
  VALUES (
    v_parcel.id,
    'sorting',
    v_caller,
    CASE
      WHEN v_custom_seller IS NOT NULL THEN
        'Dispatch created directly by PAP staff for custom seller: ' || v_custom_seller
      ELSE
        'Dispatch created directly by PAP staff and received into sorting hub'
    END
  );

  RETURN jsonb_build_object('parcel', to_jsonb(v_parcel));
END;
$$;

GRANT EXECUTE ON FUNCTION public.staff_create_parcel(uuid, jsonb) TO authenticated;
