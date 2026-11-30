-- Migration: Buyer Order Page Seller Avatar Access (without service-role env vars)
-- Allows buyers opening a valid /order/:code link to view only that seller's active
-- profile picture from the private receipts bucket while keeping courier receipts,
-- product scans, and staff/unlinked avatars private.

CREATE OR REPLACE FUNCTION public.normalize_seller_avatar_path(_value TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  _path TEXT;
BEGIN
  IF _value IS NULL OR btrim(_value) = '' THEN
    RETURN NULL;
  END IF;

  _path := btrim(_value);

  IF _path ~* '^https?://' THEN
    _path := substring(_path FROM '/storage/v1/object/(?:public|sign|authenticated)/receipts/([^?]+)');
    IF _path IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;

  IF _path ~* '^avatars/[a-f0-9-]{36}-([0-9]+|[a-f0-9-]{36})\.(jpe?g|jfif|png|webp|gif|avif|heic|heif)$' THEN
    RETURN _path;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_order_seller_avatar(_code TEXT)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.normalize_seller_avatar_path(p.profile_picture_url)
  FROM public.profiles p
  WHERE _code ~ '^[a-f0-9]{10}$'
    AND p.order_link_code = _code
    AND NOT EXISTS (
      SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id
    )
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_seller_order_avatar(_object_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _object_name IS NOT NULL
    AND public.normalize_seller_avatar_path(_object_name) = _object_name
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE public.normalize_seller_avatar_path(p.profile_picture_url) = _object_name
        AND p.order_link_code IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id
        )
    );
$$;

GRANT EXECUTE ON FUNCTION public.normalize_seller_avatar_path(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_order_seller_avatar(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_seller_order_avatar(TEXT) TO anon, authenticated;

DROP POLICY IF EXISTS "Buyer order links read active seller avatars" ON storage.objects;
CREATE POLICY "Buyer order links read active seller avatars" ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (
    bucket_id = 'receipts'
    AND (storage.foldername(name))[1] = 'avatars'
    AND cardinality(storage.foldername(name)) = 1
    AND public.is_seller_order_avatar(name)
  );
