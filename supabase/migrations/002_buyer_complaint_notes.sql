-- Migration: Add buyer-submitted complaint/thank-you notes
-- Adds a 'source' column to complaints to distinguish buyer vs seller entries,
-- and an 'note_type' column for complaint vs thank_you.
-- Also adds a secure RPC for unauthenticated buyers to submit notes.

-- 1. Add source column (default 'seller' so existing rows stay correct)
ALTER TABLE complaints
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'seller'
    CHECK (source IN ('seller', 'buyer'));

-- 2. Add note_type column (default 'complaint' for backwards compat)
ALTER TABLE complaints
  ADD COLUMN IF NOT EXISTS note_type TEXT NOT NULL DEFAULT 'complaint'
    CHECK (note_type IN ('complaint', 'thankyou'));

-- 3. Allow anonymous/public SELECT on complaints so the RPC can resolve the seller
--    (the RPC itself uses SECURITY DEFINER, so direct table access is not needed)

-- 4. Create the RPC that lets a buyer submit a note/complaint via the order code
CREATE OR REPLACE FUNCTION submit_buyer_note(
  _code            TEXT,
  _buyer_name      TEXT,
  _buyer_phone     TEXT,
  _note_type       TEXT,   -- 'complaint' | 'thankyou'
  _note_message    TEXT
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id UUID;
BEGIN
  -- Resolve seller from code (same logic as get_order_seller)
  SELECT id INTO v_seller_id
  FROM profiles
  WHERE order_link_code = _code
  LIMIT 1;

  IF v_seller_id IS NULL THEN
    RAISE EXCEPTION 'Invalid order link code';
  END IF;

  -- Validate note_type
  IF _note_type NOT IN ('complaint', 'thankyou') THEN
    RAISE EXCEPTION 'Invalid note type';
  END IF;

  -- Insert the complaint/note
  INSERT INTO complaints (
    seller_id,
    buyer_name,
    buyer_phone,
    destination,
    package_type,
    issue_description,
    status,
    source,
    note_type
  ) VALUES (
    v_seller_id,
    trim(_buyer_name),
    trim(_buyer_phone),
    '',                    -- not relevant for buyer notes
    '',                    -- not relevant for buyer notes
    trim(_note_message),
    'open',
    'buyer',
    _note_type
  );
END;
$$;

-- Allow anon/public to call this function
GRANT EXECUTE ON FUNCTION submit_buyer_note(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
