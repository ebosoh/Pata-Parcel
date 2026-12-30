-- Public aggregate homepage stats anchored at the current baseline counts:
--   - App Downloads: 700+ (grows with each new seller account created after baseline)
--   - Parcels Dispatched: 10,000+ (grows with each new parcel created after baseline)
--   - Happy Buyers: 1,000+ (grows with each new unique buyer phone after baseline)
-- Exposes ONLY aggregate integer counts (zero PII, zero row data).

CREATE TABLE IF NOT EXISTS public.homepage_stat_baselines (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  baseline_at timestamptz NOT NULL DEFAULT now(),
  app_downloads_base integer NOT NULL DEFAULT 700,
  parcels_dispatched_base integer NOT NULL DEFAULT 10000,
  happy_buyers_base integer NOT NULL DEFAULT 1000,
  partner_saccos_count integer NOT NULL DEFAULT 100,
  county_reach_count integer NOT NULL DEFAULT 30,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.homepage_stat_baselines ENABLE ROW LEVEL SECURITY;

-- Lock down direct table access; expose only via the aggregate RPC below.
REVOKE ALL ON TABLE public.homepage_stat_baselines FROM anon, authenticated;

INSERT INTO public.homepage_stat_baselines (
  id,
  baseline_at,
  app_downloads_base,
  parcels_dispatched_base,
  happy_buyers_base,
  partner_saccos_count,
  county_reach_count
)
VALUES (1, now(), 700, 10000, 1000, 100, 30)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_public_homepage_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_base public.homepage_stat_baselines%ROWTYPE;
  v_new_downloads integer := 0;
  v_new_parcels integer := 0;
  v_new_buyers integer := 0;
BEGIN
  SELECT * INTO v_base
  FROM public.homepage_stat_baselines
  WHERE id = 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'downloads', 700,
      'parcels', 10000,
      'saccos', 100,
      'buyers', 1000,
      'counties', 30
    );
  END IF;

  SELECT COUNT(*)::integer
  INTO v_new_downloads
  FROM public.profiles
  WHERE role = 'seller'
    AND created_at > v_base.baseline_at;

  SELECT COUNT(*)::integer
  INTO v_new_parcels
  FROM public.parcels
  WHERE created_at > v_base.baseline_at;

  SELECT COUNT(DISTINCT btrim(buyer_phone))::integer
  INTO v_new_buyers
  FROM public.parcels
  WHERE created_at > v_base.baseline_at
    AND NULLIF(btrim(COALESCE(buyer_phone, '')), '') IS NOT NULL;

  RETURN jsonb_build_object(
    'downloads', v_base.app_downloads_base + COALESCE(v_new_downloads, 0),
    'parcels', v_base.parcels_dispatched_base + COALESCE(v_new_parcels, 0),
    'saccos', v_base.partner_saccos_count,
    'buyers', v_base.happy_buyers_base + COALESCE(v_new_buyers, 0),
    'counties', v_base.county_reach_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_homepage_stats() TO anon, authenticated;
