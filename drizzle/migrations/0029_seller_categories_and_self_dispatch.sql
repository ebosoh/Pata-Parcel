-- Migration: Seller Dispatch Categories (Category 1 & Category 2) and Self-Dispatch Status ('sent')
-- Category 1: Seller dispatches all parcels to Pata-Parcel.
-- Category 2: Seller dispatches Pickup Point parcels to Pata-Parcel and self-dispatches all other parcels to SACCOs (status -> 'sent', no receipt upload required).

-- 1. Add seller_category to profiles (defaults to Category 1)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS seller_category integer NOT NULL DEFAULT 1;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_seller_category_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_seller_category_check CHECK (seller_category IN (1, 2));

-- 2. Protect seller_category and role from self-modification by non-admin authenticated callers
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      NEW.role := OLD.role;
    END IF;
    IF NEW.seller_category IS DISTINCT FROM OLD.seller_category THEN
      NEW.seller_category := OLD.seller_category;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS protect_profile_role ON public.profiles;
CREATE TRIGGER protect_profile_role
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_role();

-- 3. Allow 'sent' in tracking_status enum (if enum exists) and parcels CHECK constraint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tracking_status') THEN
    ALTER TYPE public.tracking_status ADD VALUE IF NOT EXISTS 'awaiting_verification';
    ALTER TYPE public.tracking_status ADD VALUE IF NOT EXISTS 'sent';
  END IF;
END $$;

ALTER TABLE public.parcels
  ADD COLUMN IF NOT EXISTS receipt_not_required boolean NOT NULL DEFAULT false;

ALTER TABLE public.parcels
  DROP CONSTRAINT IF EXISTS parcels_tracking_status_check;

ALTER TABLE public.parcels
  ADD CONSTRAINT parcels_tracking_status_check
  CHECK (tracking_status::text = ANY (ARRAY[
    'awaiting_verification',
    'dispatched_to_pap',
    'sorting',
    'on_transit',
    'delivered',
    'sent'
  ]));

-- 4. Admin RPC to assign a seller to Category 1 or Category 2
CREATE OR REPLACE FUNCTION public.admin_set_seller_category(_seller_id uuid, _category integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  saved public.profiles%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'pap_admin') THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;

  IF _category IS NULL OR _category NOT IN (1, 2) THEN
    RAISE EXCEPTION 'Invalid seller category. Choose Category 1 or Category 2.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _seller_id)
     OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _seller_id) THEN
    RAISE EXCEPTION 'Seller profile not found';
  END IF;

  UPDATE public.profiles
     SET seller_category = _category,
         updated_at = now()
   WHERE id = _seller_id
   RETURNING * INTO saved;

  RETURN to_jsonb(saved);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_seller_category(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_seller_category(uuid, integer) TO authenticated;

-- 5. Extend admin_update_seller_profile to optionally save seller_category as well
CREATE OR REPLACE FUNCTION public.admin_update_seller_profile(_seller_id uuid, _input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing public.profiles%ROWTYPE;
  saved public.profiles%ROWTYPE;
  picture text;
  next_category integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'pap_admin') THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO existing FROM public.profiles WHERE id = _seller_id FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _seller_id) THEN
    RAISE EXCEPTION 'Seller profile not found';
  END IF;
  IF nullif(btrim(_input->>'owner_name'), '') IS NULL THEN
    RAISE EXCEPTION 'Seller name is required';
  END IF;
  IF public.normalize_phone(_input->>'phone') !~ '^[17][0-9]{8}$' OR nullif(btrim(_input->>'phone'), '') IS NULL THEN
    RAISE EXCEPTION 'A valid Kenyan phone number is required';
  END IF;
  picture := nullif(btrim(_input->>'profile_picture_url'), '');
  IF picture IS NOT NULL AND picture IS DISTINCT FROM existing.profile_picture_url THEN
    IF NOT starts_with(picture, 'avatars/' || auth.uid()::text || '-') OR NOT EXISTS (
      SELECT 1 FROM storage.objects WHERE bucket_id = 'receipts' AND name = picture AND owner_id = auth.uid()::text
    ) THEN
      RAISE EXCEPTION 'Upload a profile picture before saving' USING ERRCODE = '42501';
    END IF;
  END IF;

  next_category := COALESCE(existing.seller_category, 1);
  IF _input ? 'seller_category' AND nullif(btrim(_input->>'seller_category'), '') IS NOT NULL THEN
    next_category := (_input->>'seller_category')::integer;
    IF next_category NOT IN (1, 2) THEN
      RAISE EXCEPTION 'Invalid seller category';
    END IF;
  END IF;

  UPDATE public.profiles SET
    owner_name = btrim(_input->>'owner_name'),
    business_name = nullif(btrim(_input->>'business_name'), ''),
    phone = btrim(_input->>'phone'),
    business_type = nullif(btrim(_input->>'business_type'), ''),
    location = nullif(btrim(_input->>'location'), ''),
    profile_picture_url = picture,
    seller_category = next_category,
    updated_at = now()
  WHERE id = _seller_id RETURNING * INTO saved;
  RETURN to_jsonb(saved);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_seller_profile(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_seller_profile(uuid, jsonb) TO authenticated;

-- 6. Update seller_verify_and_dispatch to support Category 2 Self-Dispatch -> 'sent'
CREATE OR REPLACE FUNCTION public.seller_verify_and_dispatch(_parcel_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_parcel public.parcels%ROWTYPE;
  v_category integer := 1;
  v_is_pickup_point boolean := false;
  v_target_sacco text;
BEGIN
  SELECT *
    INTO v_parcel
    FROM public.parcels
   WHERE id = _parcel_id
     AND tracking_status::text = 'awaiting_verification'
     AND (seller_id = auth.uid() OR public.is_pap_staff(auth.uid()))
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parcel not found or already dispatched';
  END IF;

  SELECT COALESCE(seller_category, 1)
    INTO v_category
    FROM public.profiles
   WHERE id = v_parcel.seller_id;

  v_is_pickup_point := (v_parcel.sending_method::text = 'pata_parcel')
    OR (lower(btrim(coalesce(v_parcel.psv_sacco, ''))) IN (
      'pickup point',
      'pick-up point',
      'pata parcel(pap pick-up points)',
      'pata parcel (pap pick-up points)',
      'pata parcel (pap points)'
    ));

  IF v_category = 2 AND NOT v_is_pickup_point AND coalesce(v_parcel.order_source, 'seller') <> 'staff' THEN
    v_target_sacco := nullif(btrim(coalesce(v_parcel.psv_sacco, '')), '');
    IF v_target_sacco IS NULL OR lower(v_target_sacco) = 'psv (sacco)' THEN
      v_target_sacco := CASE v_parcel.sending_method::text
        WHEN 'pickup_mtaani' THEN 'Pick-up Mtaani'
        WHEN 'door_to_door' THEN 'Door to Door'
        WHEN 'psv_driver' THEN 'PSV-Driver'
        ELSE 'SACCO'
      END;
    END IF;

    UPDATE public.parcels
       SET goods_paid = true,
           tracking_status = 'sent',
           receipt_not_required = true,
           updated_at = now()
     WHERE id = _parcel_id;

    INSERT INTO public.parcel_tracking (parcel_id, status, updated_by, notes)
    VALUES (
      _parcel_id,
      'sent',
      auth.uid(),
      'Dispatched to ' || v_target_sacco || ' — Sent by seller'
    );
  ELSE
    UPDATE public.parcels
       SET goods_paid = true,
           tracking_status = 'dispatched_to_pap',
           updated_at = now()
     WHERE id = _parcel_id;

    INSERT INTO public.parcel_tracking (parcel_id, status, updated_by, notes)
    VALUES (
      _parcel_id,
      'dispatched_to_pap',
      auth.uid(),
      'Payment verified by seller; dispatched to Pata-Parcel'
    );
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.seller_verify_and_dispatch(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.seller_verify_and_dispatch(uuid) TO authenticated;
