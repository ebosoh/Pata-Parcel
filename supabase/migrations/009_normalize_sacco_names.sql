-- Normalize legacy SACCO and pickup point names in parcels, saccos, and drivers.

UPDATE public.parcels
SET psv_sacco = CASE
  WHEN lower(btrim(psv_sacco)) IN ('2nk', '2nk sacco', '2nk-sacco') THEN '2NK'
  WHEN lower(btrim(psv_sacco)) IN ('bus car', 'buscar') THEN 'Buscar'
  WHEN lower(btrim(psv_sacco)) IN ('county link', 'countylink') THEN 'CountyLink'
  WHEN lower(btrim(psv_sacco)) IN ('naekana', 'naekana sacco', 'naekena', 'naekena sacco') THEN 'Naekana'
  WHEN lower(btrim(psv_sacco)) IN ('neno', 'neno sacco') THEN 'Neno'
  WHEN lower(btrim(psv_sacco)) IN ('pata parcel(pap pick-up points)', 'pata parcel (pap pick-up points)', 'pata parcel (pap points)', 'pick-up point', 'pickup point') THEN 'Pickup point'
  WHEN lower(btrim(psv_sacco)) IN ('rembo classic', 'rembo classic office', 'remboclassic') THEN 'Remboclassic'
  ELSE psv_sacco
END
WHERE psv_sacco IS NOT NULL
  AND lower(btrim(psv_sacco)) IN (
    '2nk', '2nk sacco', '2nk-sacco',
    'bus car', 'buscar',
    'county link', 'countylink',
    'naekana', 'naekana sacco', 'naekena', 'naekena sacco',
    'neno', 'neno sacco',
    'pata parcel(pap pick-up points)', 'pata parcel (pap pick-up points)', 'pata parcel (pap points)', 'pick-up point', 'pickup point',
    'rembo classic', 'rembo classic office', 'remboclassic'
  );

UPDATE public.saccos
SET name = CASE
  WHEN lower(btrim(name)) IN ('2nk', '2nk sacco', '2nk-sacco') THEN '2NK'
  WHEN lower(btrim(name)) IN ('bus car', 'buscar') THEN 'Buscar'
  WHEN lower(btrim(name)) IN ('county link', 'countylink') THEN 'CountyLink'
  WHEN lower(btrim(name)) IN ('naekana', 'naekana sacco', 'naekena', 'naekena sacco') THEN 'Naekana'
  WHEN lower(btrim(name)) IN ('neno', 'neno sacco') THEN 'Neno'
  WHEN lower(btrim(name)) IN ('rembo classic', 'rembo classic office', 'remboclassic') THEN 'Remboclassic'
  ELSE name
END
WHERE lower(btrim(name)) IN (
  '2nk', '2nk sacco', '2nk-sacco',
  'bus car', 'buscar',
  'county link', 'countylink',
  'naekana', 'naekana sacco', 'naekena', 'naekena sacco',
  'neno', 'neno sacco',
  'rembo classic', 'rembo classic office', 'remboclassic'
);

UPDATE public.drivers
SET sacco_name = CASE
  WHEN lower(btrim(sacco_name)) IN ('2nk', '2nk sacco', '2nk-sacco') THEN '2NK'
  WHEN lower(btrim(sacco_name)) IN ('bus car', 'buscar') THEN 'Buscar'
  WHEN lower(btrim(sacco_name)) IN ('county link', 'countylink') THEN 'CountyLink'
  WHEN lower(btrim(sacco_name)) IN ('naekana', 'naekana sacco', 'naekena', 'naekena sacco') THEN 'Naekana'
  WHEN lower(btrim(sacco_name)) IN ('neno', 'neno sacco') THEN 'Neno'
  WHEN lower(btrim(sacco_name)) IN ('rembo classic', 'rembo classic office', 'remboclassic') THEN 'Remboclassic'
  ELSE sacco_name
END
WHERE sacco_name IS NOT NULL
  AND lower(btrim(sacco_name)) IN (
    '2nk', '2nk sacco', '2nk-sacco',
    'bus car', 'buscar',
    'county link', 'countylink',
    'naekana', 'naekana sacco', 'naekena', 'naekena sacco',
    'neno', 'neno sacco',
    'rembo classic', 'rembo classic office', 'remboclassic'
  );
