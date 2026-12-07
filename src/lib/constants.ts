// Package types for the dispatch form
export const PACKAGE_TYPES = [
  'Clothing',
  'Shoes',
  'Utensils',
  'Electronics',
  'Furniture',
  'Beauty Products',
  'Accessories',
  'Bags',
  'Home Decor',
  'Other',
] as const;

// Business types for seller profiles
export const BUSINESS_TYPES = [
  'Fashion',
  'Utensils',
  'Electronics',
  'Furniture',
  'Beauty & Cosmetics',
  'Shoes',
  'Accessories',
  'Home & Living',
  'Mixed/General',
  'Other',
] as const;

// Sending methods
export const SENDING_METHODS = [
  { value: 'pickup_mtaani', label: 'Pick-up Mtaani' },
  { value: 'pata_parcel', label: 'Pickup point' },
  { value: 'door_to_door', label: 'Door to Door (Within Nairobi)' },
  { value: 'psv', label: 'PSV (SACCO)' },
  { value: 'psv_driver', label: 'PSV-Driver' },
] as const;

// SACCOs available for PSV (SACCO) and PSV-Driver dispatches
export const SACCO_NAMES = [
  'Tulaga',
  'Latema',
  'Nawaku',
  'Lopha',
  'Unique',
  'Luxury',
  'Ketro',
  'Meiso',
  'Ena Coach',
  'Neno',
  'Tahmid',
  'Tawaka',
  'Dream Line',
  'Buscar',
  'Kukena',
  '2NK',
  '4NT',
  'Enabled',
  'Super Metro',
  'Forward',
  'CountyLink',
  'Kinatwa',
  'South Rift',
  'North Rift',
  'Great Rift',
  'Kam',
  'Makos',
  'Remboclassic',
  'Naekana',
  'NNUS',
  'GTC',
  'MTN',
  'Super Premior',
  'Narok Line',
  'Molo Line',
  'Kagumo Travellers',
  'Quick Shuttle',
  'Maralal Safaris',
  'Chania Genesis',
  'Chania cool',
  'Likana',
  'Double M',
  'Ganaki',
  'Guardian',
] as const;

// Combined options for simplified buyer and seller dispatch forms: sending methods moved into the SACCO list
export const BUYER_SACCO_OPTIONS = [
  'Pick-up Mtaani',
  'Pickup point',
  'Door to Door (Within Nairobi)',
  'PSV (SACCO)',
  'PSV-Driver',
  ...SACCO_NAMES,
] as const;

export const DELIVERY_SACCO_OPTIONS = BUYER_SACCO_OPTIONS;

// Sending fee (KES) per method; PSV (SACCO) depends on the SACCO; PSV-Driver is paid on delivery.
export const METHOD_SENDING_FEES: Record<'pickup_mtaani' | 'pata_parcel' | 'door_to_door', number> = {
  pickup_mtaani: 140,
  pata_parcel: 50,
  door_to_door: 100,
};

export const SACCO_SENDING_FEES: Record<(typeof SACCO_NAMES)[number], number> = {
  Tulaga: 200, Latema: 100, Nawaku: 100, Lopha: 150, Unique: 200, Luxury: 200, Ketro: 200, Meiso: 200,
  'Ena Coach': 300, Neno: 200, Tahmid: 300, Tawaka: 350, 'Dream Line': 350, Buscar: 300, Kukena: 200,
  '2NK': 200, '4NT': 200, Enabled: 100, 'Super Metro': 150, Forward: 100, CountyLink: 100, Kinatwa: 200,
  'South Rift': 300, 'North Rift': 300, 'Great Rift': 300, Kam: 200, Makos: 200, Remboclassic: 100,
  Naekana: 300, NNUS: 200, GTC: 150, MTN: 200, 'Super Premior': 200, 'Narok Line': 200, 'Molo Line': 300,
  'Kagumo Travellers': 200, 'Quick Shuttle': 300, 'Maralal Safaris': 300, 'Chania Genesis': 350,
  'Chania cool': 350, Likana: 100, 'Double M': 100, Ganaki: 100, Guardian: 350,
};

const SACCO_ALIASES: Record<string, string> = {
  '2nk': '2NK',
  '2nk sacco': '2NK',
  '2nk-sacco': '2NK',
  'bus car': 'Buscar',
  buscar: 'Buscar',
  'county link': 'CountyLink',
  countylink: 'CountyLink',
  naekana: 'Naekana',
  'naekana sacco': 'Naekana',
  naekena: 'Naekana',
  'naekena sacco': 'Naekana',
  neno: 'Neno',
  'neno sacco': 'Neno',
  'pata parcel(pap pick-up points)': 'Pickup point',
  'pata parcel (pap pick-up points)': 'Pickup point',
  'pata parcel (pap points)': 'Pickup point',
  'pick-up point': 'Pickup point',
  'pickup point': 'Pickup point',
  'rembo classic': 'Remboclassic',
  'rembo classic office': 'Remboclassic',
  remboclassic: 'Remboclassic',
};

/** Normalize known SACCO / pickup-point spelling variants to their canonical name. */
export function normalizeSaccoName(sacco?: string | null): string | null {
  const trimmed = sacco?.trim();
  if (!trimmed) return null;
  const key = trimmed.toLowerCase().replace(/\s+/g, ' ');
  return SACCO_ALIASES[key] ?? trimmed;
}

/**
 * The sending fee to prefill: a number in KES, 'on_delivery' for PSV-Driver,
 * or null when it depends on a SACCO that hasn't been picked yet.
 */
export function suggestedSendingFee(method: string, sacco?: string | null): number | 'on_delivery' | null {
  if (method === 'psv_driver') return 'on_delivery';
  if (method === 'psv') {
    const normalized = normalizeSaccoName(sacco);
    const raw = (normalized ?? '').trim().toLowerCase();
    const match = SACCO_NAMES.find((n) => {
      const lower = n.toLowerCase();
      return lower === raw || lower === raw.replace(/^the\s+/, '') || raw === `the ${lower}`;
    });
    return match ? SACCO_SENDING_FEES[match] : null;
  }
  return (METHOD_SENDING_FEES as Record<string, number>)[method] ?? null;
}

// Platform fee per package in KES
/** Platform service fee: 15% of the parcel's total sending fee, rounded to whole shillings. */
export const PLATFORM_FEE_RATE = 0.15;

export function computePlatformFee(totalSendingFee: number): number {
  return Math.round(totalSendingFee * PLATFORM_FEE_RATE);
}

// All Kenyan destination towns
export const KENYAN_TOWNS = [
  'Mombasa',
  'Kwale',
  'Ukunda',
  'Msambweni',
  'Kinango',
  'Lunga Lunga',
  'Kilifi',
  'Malindi',
  'Kaloleni',
  'Mariakani',
  'Hola',
  'Garsen',
  'Lamu',
  'Mwatate',
  'Taveta',
  'Mitto Andei',
  'Garissa',
  'Masalani',
  'Ijara',
  'Dadaab',
  'Bura East',
  'Wajir',
  'Habaswein',
  'Mandera',
  'El Wak',
  'Takaba',
  'Rhamu',
  'Marsabit',
  'Moyale',
  'Sololo',
  'Loiyangalani',
  'Isiolo',
  'Garbatulla',
  'Merti',
  'Meru',
  'Maua',
  'Nkubu',
  'Kathwana',
  'Embu',
  'Siakago',
  'Runyenjes',
  'Kitui',
  'Mwingi',
  'Machakos',
  'Kangundo-Tala',
  'Mavoko (Athi River)',
  'Matuu',
  'Kathiani',
  'Wote',
  'Makindu',
  'Emali',
  'Sultan Hamud',
  'Kibwezi',
  'Ol Kalou',
  'Nyeri',
  'Karatina',
  'Othaya',
  'Naro Moru',
  'Kerugoya',
  'Kutus',
  'Kagumo',
  'Kianyaga',
  "Murang'a",
  'Kenol',
  'Kangema',
  'Maragua',
  'Kangari',
  'Kiambu',
  'Thika',
  'Ruiru',
  'Kikuyu',
  'Limuru',
  'Juja',
  'Githunguri',
  'Gatundu',
  'Lodwar',
  'Lokichogio',
  'Kapenguria',
  'Kacheliba',
  'Maralal',
  'Baragoi',
  'Kitale',
  'Endebess',
  'Cherangany',
  'Eldoret',
  'Moiben',
  'Iten',
  'Kapsowar',
  'Kapsabet',
  'Nandi Hills',
  'Kabiyet',
  'Kabarnet',
  'Eldama Ravine',
  'Mogotio',
  'Marigat',
  'Nanyuki',
  'Nyahururu',
  'Rumuruti',
  'Nakuru',
  'Naivasha',
  'Gilgil',
  'Molo',
  'Bahati',
  'Narok',
  'Kilgoris',
  'Kajiado',
  'Ngong',
  'Namanga',
  'Kericho',
  'Londiani',
  'Chepsion',
  'Bomet',
  'Kakamega',
  'Mumias',
  'Butere',
  'Malava',
  'Mbale (Vihiga)',
  'Bungoma',
  'Webuye',
  'Kimilili',
  'Chwele',
  'Busia',
  'Malaba',
  'Siaya',
  'Bondo',
  'Ugunja',
  'Ukwala',
  'Yala',
  'Usenge',
  'Kisumu',
  'Ahero',
  'Muhoroni',
  'Chemelli',
  'Maseno',
  'Awasi',
  'Homa Bay',
  'Oyugis',
  'Mbita',
  'Kendu Bay',
  'Rodi Kopany',
  'Migori',
  'Rongo',
  'Kehancha',
  'Kisii',
  'Ogembo',
  'Keroka',
  'Kenyenya',
  'Tabaka',
  'Nyamira',
] as const;

// Destination towns list including Nairobi
export const DESTINATION_TOWNS = [
  'Nairobi',
  ...KENYAN_TOWNS,
];

// Nairobi Pick-Points for Door-to-Door delivery
export const NAIROBI_PICK_POINTS = [
  'Pangani',
  'Muthaiga',
  'Garden Estate',
  'Kasarani',
  'Roysambu',
  'Zimmerman',
  'Kahawa Wendani',
  'Kahawa Sukari',
  'Githurai 44',
  'Githurai 45',
  'Mwiki',
  'Sunton',
  'Ruiru',
  'Juja',
  'Juja Farm',
  'Kinoo',
  'Uthiru',
  'Kangemi',
  'Mountain View',
  'ABC Place',
  'Safaricom',
  'Sarit',
  'Westlands',
  'Chiromo',
  'Kabete Police',
  'Coperation',
  'White House',
  'Muthiga',
  'Gitaru',
  'Wida Motel',
  'Zambezi',
  'Kwambira',
  'Limuru',
  'Nyayo Stadium',
  'Cabanas (City Cabanas)',
  'GM',
  'Belleview',
  'Mlolongo',
  'Kenyatta National Hospital',
  'Prestige Plaza',
  'Adams Arcade',
  'Junction Mall',
  'Dagoretti Corner',
  'Jamhuri Sports Ground',
  'Karen Shopping Centre',
  'Ngong Bus Park',
  'Krep/Equity',
  'Rusinga School',
  'Waithaka',
  'Kawangware Mwisho',
  'Stage Maragoli',
  'Kongo',
  'Mlango ya Soko',
  'BP Kawangare',
  'Muthama',
  'Centre',
  'Kihunguro',
  'Kikuyu Hospital',
  'Kidfarmaco',
  'Thogoto Madukani',
  'Jaza',
  'Gichuru Memorial School',
  'Ruthigiti',
  'Kamangu',
  'Shell',
  'Ndunyu',
  'Wilson Airport',
  'T-Mall / Langata Road',
  'Bomas of Kenya',
  'Galleria Mall',
  'The Hub Karen',
  'Hardy',
  'Langata / Otiende',
  'Multimedia university',
  'Catholic University',
  'Ongata Rongai Town',
  'City Stadium',
  'Kaloleni',
  'Makongeni',
  'Maziwa',
  'Makadara',
  'Uchumi Jogoo Road',
  'Total Jogoo Road',
  'Tom Mboya Hall',
  'Hamza',
  'Donholm Roundabout',
  'Mama Lucy Junction',
  'Kayole Junction',
  'Umoja Junction',
  'Njiru',
  'Saika',
  'Supa Loaf',
  'Junction-Komarock Road N Kangundo',
  'Eastleigh',
  'Huruma',
  'Kariobangi',
  'Mulango Kubwa',
  'St. Teresa',
  'Muranga Road',
  'Muthuruwa',
  'Runda',
  'Ruaka',
  'Banana Hill',
] as const;

// Helper to filter destination towns by query
export function filterTowns(query: string, townsList: readonly string[] | string[] = DESTINATION_TOWNS): string[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return [...townsList];
  
  const startsWith: string[] = [];
  const contains: string[] = [];
  
  for (const town of townsList) {
    const lower = town.toLowerCase();
    if (lower.startsWith(clean)) {
      startsWith.push(town);
    } else if (lower.includes(clean)) {
      contains.push(town);
    }
  }
  
  return [...startsWith, ...contains];
}

// Tracking stages for progress bar
export const TRACKING_STAGES = [
  { key: 'awaiting_verification', label: 'Awaiting Payment Verification', step: 0 },
  { key: 'dispatched_to_pap', label: 'Dispatched to Pata-Parcel', step: 1 },
  { key: 'sorting', label: 'Sorting', step: 2 },
  { key: 'on_transit', label: 'On Transit', step: 3 },
  { key: 'delivered', label: 'Delivered', step: 4 },
  { key: 'sent', label: 'Sent (Self-Dispatch)', step: 4 },
] as const;

// Kenyan phone number regex (07XX or 01XX, 10 digits)
export const KENYAN_PHONE_REGEX = /^(07|01)\d{8}$/;

// Validate Kenyan phone number
export function isValidKenyanPhone(phone: string): boolean {
  return KENYAN_PHONE_REGEX.test(phone.replace(/\s/g, ''));
}

// Format phone for display: 0712 345 678
export function formatPhoneDisplay(phone: string): string {
  const clean = phone.replace(/\D/g, '');
  if (clean.length === 10) {
    return `${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`;
  }
  return phone;
}
