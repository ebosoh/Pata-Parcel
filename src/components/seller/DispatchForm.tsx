import { useState, useMemo, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { normalizeBuyerPhone } from '@/lib/complaints';
import { 
  DELIVERY_SACCO_OPTIONS,
  isValidKenyanPhone, 
  suggestedSendingFee,
  normalizeSaccoName,
  NAIROBI_PICK_POINTS
} from '@/lib/constants';
import type { SendingMethod, Destination } from '@/types/database';
import type { CreateParcelInput } from '@/hooks/useParcels';
import { Send, Loader2, AlertCircle, FileText, Store, Search } from 'lucide-react';
import { STAFF_SENDING_FEE } from '@/lib/internalPickup';
import { DestinationCombobox } from '@/components/seller/DestinationCombobox';
import { trackSellerCreateDispatch } from '@/lib/analytics';
import { ProductScanner } from '@/components/shared/ProductScanner';
import { supabase } from '@/lib/supabase';

// Suggested values shown as placeholders so sellers can clear and retype them
const DEFAULT_SENDING_FEE = 150;

const BUYER_PROFILE_KEY = 'pap_buyer_profile';
const BUYER_PROFILES_BY_PHONE_KEY = 'pap_buyer_profiles_by_phone';

interface SavedBuyerProfile {
  name: string;
  tiktok?: string;
  phone: string;
  town: string;
  deliverySacco?: string;
  pickPoint?: string;
}

function getSavedBuyerByPhone(phone: string): SavedBuyerProfile | null {
  const normalized = normalizeBuyerPhone(phone);
  if (!normalized) return null;
  try {
    const rawMap = localStorage.getItem(BUYER_PROFILES_BY_PHONE_KEY);
    if (rawMap) {
      const map = JSON.parse(rawMap) as Record<string, SavedBuyerProfile>;
      if (map && map[normalized]) return map[normalized];
    }
    const rawSingle = localStorage.getItem(BUYER_PROFILE_KEY);
    if (rawSingle) {
      const single = JSON.parse(rawSingle) as SavedBuyerProfile;
      if (single?.phone && normalizeBuyerPhone(single.phone) === normalized) {
        return single;
      }
    }
  } catch (e) {
    console.error('Failed to read saved buyer profile from localStorage', e);
  }
  return null;
}

function saveBuyerProfile(profile: SavedBuyerProfile, saveAsDefaultBuyer: boolean): void {
  const normalized = normalizeBuyerPhone(profile.phone);
  try {
    if (normalized) {
      const rawMap = localStorage.getItem(BUYER_PROFILES_BY_PHONE_KEY);
      const map = rawMap ? (JSON.parse(rawMap) as Record<string, SavedBuyerProfile>) : {};
      map[normalized] = profile;
      localStorage.setItem(BUYER_PROFILES_BY_PHONE_KEY, JSON.stringify(map));
    }
    if (saveAsDefaultBuyer) {
      localStorage.setItem(BUYER_PROFILE_KEY, JSON.stringify(profile));
    }
  } catch (e) {
    console.error('Failed to save buyer profile to localStorage', e);
  }
}

interface DispatchFormProps {
  destinations: Destination[];
  onSubmit: (input: CreateParcelInput) => Promise<{ data: any; error: any }>;
  onSuccess?: () => void;
  onCancel?: () => void;
  /** 'buyer' = public order-link form; 'staff' = staff dispatch without goods payment */
  mode?: 'seller' | 'buyer' | 'staff';
  /** Explicitly toggle goods payment section visibility */
  hideGoodsPayment?: boolean;
  /** Hide the 2. Sending Fee section (e.g. for PAP Internal Pick-up Hub) */
  hideSendingFee?: boolean;
  /** Allow entering a custom seller name for sellers without an app account (Assistant staff) */
  allowCustomSeller?: boolean;
}

const CUSTOM_SELLER_VALUE = '__custom__';

interface StaffSellerOption {
  id: string;
  business_name: string | null;
  owner_name: string | null;
  phone: string | null;
}

export function DispatchForm({
  destinations,
  onSubmit,
  onSuccess,
  onCancel,
  mode = 'seller',
  hideGoodsPayment: _hideGoodsPayment = false,
  hideSendingFee = false,
  allowCustomSeller = false,
}: DispatchFormProps) {
  const isBuyer = mode === 'buyer';
  const isStaff = mode === 'staff';
  const [sellerDispatchMode, setSellerDispatchMode] = useState<'standard' | 'pickup_point'>('standard');
  const isPickupPoint = !isBuyer && !isStaff && sellerDispatchMode === 'pickup_point';
  // Staff Seller Selection State
  const [sellers, setSellers] = useState<StaffSellerOption[]>([]);
  const [loadingSellers, setLoadingSellers] = useState(false);
  const [sellerSearch, setSellerSearch] = useState('');
  const [selectedSellerId, setSelectedSellerId] = useState('');
  const [customSellerName, setCustomSellerName] = useState('');

  useEffect(() => {
    if (!isStaff) return;
    let cancelled = false;
    setLoadingSellers(true);
    supabase
      .from('profiles')
      .select('id, business_name, owner_name, phone')
      .eq('role', 'seller')
      .order('business_name', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error('Failed to load sellers:', error);
        } else {
          setSellers((data || []) as StaffSellerOption[]);
        }
        setLoadingSellers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isStaff]);

  const filteredSellers = useMemo(() => {
    const q = sellerSearch.trim().toLowerCase();
    if (!q) return sellers;
    return sellers.filter((s) => {
      const biz = s.business_name?.toLowerCase() ?? '';
      const owner = s.owner_name?.toLowerCase() ?? '';
      const phone = s.phone?.toLowerCase() ?? '';
      return biz.includes(q) || owner.includes(q) || phone.includes(q);
    });
  }, [sellers, sellerSearch]);

  // Form State
  const [buyerTiktok, setBuyerTiktok] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [destination, setDestination] = useState('');
  const [sendingMethod, setSendingMethod] = useState<SendingMethod>('pickup_mtaani');
  const [psvSacco, setPsvSacco] = useState('');
  const [deliverySacco, setDeliverySacco] = useState('');
  const [pickPoint, setPickPoint] = useState('');
  const [sendingFee, setSendingFee] = useState<number | null>(isStaff ? STAFF_SENDING_FEE : null);

  // Product screenshot state
  const [productImageFile, setProductImageFile] = useState<File | null>(null);
  const [productImagePreview, setProductImagePreview] = useState<string | null>(null);

  // Item description (buyer mode — alternative/addition to screenshot)
  const [itemDescription, setItemDescription] = useState('');

  useEffect(() => () => {
    if (productImagePreview) URL.revokeObjectURL(productImagePreview);
  }, [productImagePreview]);

  /** Upload the product image to Supabase storage and return its path, or null on failure. */
  const uploadProductImage = async (file: File): Promise<string | null> => {
    try {
      const fileName = `${crypto.randomUUID()}.jpg`;
      const filePath = `product-scans/${fileName}`;
      const { error } = await supabase.storage
        .from('receipts')
        .upload(filePath, file, { contentType: 'image/jpeg', upsert: false });
      if (error) {
        console.warn('Product image upload failed:', error.message);
        return null;
      }
      return filePath;
    } catch (err) {
      console.warn('Product image upload error:', err);
      return null;
    }
  };

  const handleDeliverySaccoChange = (val: string) => {
    setDeliverySacco(val);
    const trimmed = val.trim();
    if (trimmed === 'Pick-up Mtaani') {
      setSendingMethod('pickup_mtaani');
      setPsvSacco('');
      setPickPoint('');
    } else if (trimmed === 'Pickup point' || trimmed === 'Pick-up Point') {
      setSendingMethod('pata_parcel');
      setPsvSacco('');
      setPickPoint('');
    } else if (trimmed === 'Door to Door (Within Nairobi)') {
      setSendingMethod('door_to_door');
      setPsvSacco('');
    } else if (trimmed === 'PSV-Driver') {
      setSendingMethod('psv_driver');
      setPsvSacco('');
      setPickPoint('');
    } else if (trimmed === 'PSV (SACCO)') {
      setSendingMethod('psv');
      setPsvSacco('PSV (SACCO)');
      setPickPoint('');
    } else if (trimmed) {
      setSendingMethod('psv');
      setPsvSacco(trimmed);
      setPickPoint('');
    } else {
      setPsvSacco('');
      setPickPoint('');
    }
  };

  // Prefill the sending fee whenever the method (or SACCO for PSV) changes
  const effectiveMethod = !deliverySacco.trim() ? '' : sendingMethod;
  const suggestedFee = effectiveMethod ? suggestedSendingFee(effectiveMethod, psvSacco) : null;
  const payOnDelivery = suggestedFee === 'on_delivery';

  // Auto-populate sending fee based on selected method
  useEffect(() => {
    if (isStaff || isPickupPoint) {
      setSendingFee(STAFF_SENDING_FEE);
    } else if (suggestedFee !== null && suggestedFee !== 'on_delivery') {
      setSendingFee(suggestedFee);
    } else {
      setSendingFee(null);
    }
  }, [suggestedFee, isStaff, isPickupPoint]);
  const lastAutoFilledPhoneRef = useRef<string | null>(null);

  const applySavedBuyerProfile = (data: SavedBuyerProfile, overwriteExisting = false) => {
    const match = !data.tiktok && data.name ? data.name.match(/^(.*?)\s*\(@([^)]+)\)$/) : null;
    const savedName = match ? (match[1]?.trim() ?? '') : data.name;
    const savedTiktok = data.tiktok ?? (match ? (match[2]?.trim() ?? '') : '');

    if (isBuyer && savedTiktok && (overwriteExisting || !buyerTiktok.trim())) setBuyerTiktok(savedTiktok);
    if (savedName && (overwriteExisting || !buyerName.trim())) setBuyerName(savedName);
    if (data.town && (overwriteExisting || !destination.trim())) setDestination(data.town);
    if (data.deliverySacco && (overwriteExisting || !deliverySacco.trim())) {
      handleDeliverySaccoChange(data.deliverySacco);
    }
    if (data.pickPoint && (overwriteExisting || !pickPoint.trim())) setPickPoint(data.pickPoint);
  };

  const handleBuyerPhoneChange = (val: string) => {
    setBuyerPhone(val);
    const clean = val.replace(/\s/g, '');
    if (!isValidKenyanPhone(clean)) return;
    const normalized = normalizeBuyerPhone(clean);
    if (!normalized || lastAutoFilledPhoneRef.current === normalized) return;
    const saved = getSavedBuyerByPhone(clean);
    if (saved) {
      applySavedBuyerProfile(saved, true);
      lastAutoFilledPhoneRef.current = normalized;
    }
  };

  // Persist buyer details in localStorage for repeat orders
  useEffect(() => {
    if (isBuyer) {
      const stored = localStorage.getItem(BUYER_PROFILE_KEY);
      if (stored) {
        try {
          const data = JSON.parse(stored) as SavedBuyerProfile;
          const match = !data.tiktok && data.name ? data.name.match(/^(.*?)\s*\(@([^)]+)\)$/) : null;
          const savedName = match ? (match[1]?.trim() ?? '') : data.name;
          const savedTiktok = data.tiktok ?? (match ? (match[2]?.trim() ?? '') : '');

          if (savedTiktok) setBuyerTiktok(savedTiktok);
          if (savedName) setBuyerName(savedName);
          if (data.phone) {
            setBuyerPhone(data.phone);
            lastAutoFilledPhoneRef.current = normalizeBuyerPhone(data.phone) || null;
          }
          if (data.town) setDestination(data.town);
          if (data.deliverySacco) handleDeliverySaccoChange(data.deliverySacco);
          if (data.pickPoint) setPickPoint(data.pickPoint);
        } catch (e) {
          console.error('Failed to parse buyer profile from localStorage', e);
        }
      }
    }
  }, [isBuyer]);

  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (formError) errorRef.current?.scrollIntoView({ block: 'center' });
  }, [formError]);

  // Total sending fee as entered by the seller (no multiplication)
  const totalSendingFee = useMemo(
    () => (payOnDelivery && !isPickupPoint ? 0 : Math.max(0, sendingFee ?? (isStaff || isPickupPoint ? STAFF_SENDING_FEE : DEFAULT_SENDING_FEE))),
    [sendingFee, payOnDelivery, isStaff, isPickupPoint],
  );

  // Handle submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Validations
    if (isStaff) {
      if (selectedSellerId === CUSTOM_SELLER_VALUE) {
        if (!customSellerName.trim()) {
          setFormError('Please enter the custom seller name');
          return;
        }
      } else if (!selectedSellerId) {
        setFormError('Please select the seller for this dispatch');
        return;
      }
    }

    const cleanTiktok = !isBuyer ? '' : buyerTiktok.trim().replace(/^@+/, '');
    if (isBuyer && !cleanTiktok) {
      setFormError('Please enter your TikTok name');
      return;
    }

    if (!buyerName.trim()) {
      setFormError(isBuyer ? 'Please enter the receiver name' : 'Please enter the buyer name');
      return;
    }

    const cleanPhone = buyerPhone.replace(/\s/g, '');
    if (!isValidKenyanPhone(cleanPhone)) {
      setFormError('Please enter a valid Kenyan phone number (e.g. 0712345678 or 0112345678)');
      return;
    }

    if (!isStaff && !isPickupPoint) {
      if (!destination) {
        setFormError('Please select a destination town');
        return;
      }

      if (!deliverySacco.trim()) {
        setFormError('Please select a SACCO or delivery method');
        return;
      }

      if (sendingMethod === 'door_to_door' && !pickPoint.trim()) {
        setFormError('Please select or type a Pick-Point for Door to Door delivery');
        return;
      }
    }

    const finalPackageType = isStaff ? 'Parcel' : 'Other';

    setLoading(true);

    // Upload product screenshot if one was captured
    let productImageUrl: string | null = null;
    if (!isStaff && !isPickupPoint && productImageFile) {
      productImageUrl = await uploadProductImage(productImageFile);
    }

    const finalBuyerName = cleanTiktok ? `${buyerName.trim()} (@${cleanTiktok})` : buyerName.trim();

    const result = await onSubmit({
      buyer_name: finalBuyerName,
      buyer_phone: cleanPhone,
      destination: isStaff ? (destination.trim() || 'Nairobi') : isPickupPoint ? 'Nairobi' : destination,
      sending_method: isStaff || isPickupPoint ? 'pata_parcel' : sendingMethod,
      psv_sacco: !isStaff && !isPickupPoint && (sendingMethod === 'psv' || sendingMethod === 'psv_driver') ? (normalizeSaccoName(psvSacco) || null) : null,
      pick_point: !isStaff && !isPickupPoint && sendingMethod === 'door_to_door' ? pickPoint.trim() : null,
      package_type: finalPackageType,
      package_description: isBuyer ? (itemDescription.trim() || null) : null,
      sending_fee: totalSendingFee,
      goods_amount: null,
      payment_code: null,
      product_image_url: productImageUrl,
      ...(isStaff
        ? selectedSellerId === CUSTOM_SELLER_VALUE
          ? { seller_id: null, custom_seller_name: customSellerName.trim() }
          : { seller_id: selectedSellerId }
        : {}),
    });

    setLoading(false);

    if (result.error) {
      setFormError(result.error.message || 'Failed to dispatch parcel. Please check your network.');
    } else {
      if (!isStaff) {
        saveBuyerProfile(
          {
            name: buyerName.trim(),
            ...(cleanTiktok ? { tiktok: cleanTiktok } : {}),
            phone: cleanPhone,
            town: isPickupPoint ? 'Nairobi' : destination,
            deliverySacco: isPickupPoint ? 'Pickup point' : deliverySacco.trim(),
            pickPoint: !isPickupPoint && sendingMethod === 'door_to_door' ? pickPoint.trim() : '',
          },
          isBuyer,
        );
      }
      if (!isBuyer) {
        trackSellerCreateDispatch({
          destination: isPickupPoint ? 'Nairobi' : destination.trim(),
          sending_method: isStaff || isPickupPoint ? 'pata_parcel' : sendingMethod,
          package_type: finalPackageType,
          sending_fee: totalSendingFee,
          goods_amount: null,
        });
      }
      lastAutoFilledPhoneRef.current = null;
      // Reset form
      setSelectedSellerId('');
      setCustomSellerName('');
      setSellerSearch('');
      setBuyerTiktok('');
      setBuyerName('');
      setBuyerPhone('');
      setDestination('');
      setDeliverySacco('');
      setPickPoint('');
      setItemDescription('');
      if (productImagePreview) URL.revokeObjectURL(productImagePreview);
      setProductImageFile(null);
      setProductImagePreview(null);
      if (onSuccess) onSuccess();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {formError && (
        <div ref={errorRef} role="alert" className="flex items-center gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      {/* Seller Dispatch Type Switcher */}
      {!isBuyer && !isStaff && (
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1 border border-border/60">
          <button
            type="button"
            onClick={() => {
              setSellerDispatchMode('standard');
              setFormError(null);
            }}
            className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              sellerDispatchMode === 'standard'
                ? 'bg-background text-primary shadow-xs font-bold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Create Dispatch
          </button>
          <button
            type="button"
            onClick={() => {
              setSellerDispatchMode('pickup_point');
              setFormError(null);
            }}
            className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              sellerDispatchMode === 'pickup_point'
                ? 'bg-background text-primary shadow-xs font-bold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Pickup Point
          </button>
        </div>
      )}

      {/* 1. Seller Selection (Staff only) */}
      {isStaff && (
        <div className="space-y-2.5 rounded-xl border border-border/90 bg-card p-4 shadow-md">
          <h3 className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
            <Store className="h-3.5 w-3.5" />
            1. Select Seller *
          </h3>

          {allowCustomSeller && (
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1 border border-border/60">
              <button
                type="button"
                onClick={() => {
                  if (selectedSellerId === CUSTOM_SELLER_VALUE) {
                    setSelectedSellerId('');
                  }
                }}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  selectedSellerId !== CUSTOM_SELLER_VALUE
                    ? 'bg-background text-primary shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Registered Seller
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedSellerId(CUSTOM_SELLER_VALUE);
                  setSellerSearch('');
                }}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  selectedSellerId === CUSTOM_SELLER_VALUE
                    ? 'bg-background text-primary shadow-xs font-bold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Custom Seller (No Account)
              </button>
            </div>
          )}

          {allowCustomSeller && selectedSellerId === CUSTOM_SELLER_VALUE ? (
            <div className="space-y-1.5 pt-1">
              <Label htmlFor="custom_seller_name" className="text-xs font-medium">
                Custom Seller Name *
              </Label>
              <Input
                id="custom_seller_name"
                type="text"
                placeholder="e.g. Mary Shee Thrifts"
                value={customSellerName}
                onChange={(e) => setCustomSellerName(e.target.value)}
                required
                className="h-10 text-sm"
              />
              <p className="text-[11px] text-muted-foreground">
                Used to generate the parcel Ref # (e.g. MarySheeThrifts-000523).
              </p>
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder="Search seller business or owner name..."
                  value={sellerSearch}
                  onChange={(e) => setSellerSearch(e.target.value)}
                  className="h-9 pl-8 text-xs"
                />
              </div>
              <select
                id="staff_seller_select"
                aria-label="Select Seller"
                value={selectedSellerId}
                onChange={(e) => setSelectedSellerId(e.target.value)}
                required
                disabled={loadingSellers}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
              >
                <option value="">
                  {loadingSellers ? 'Loading sellers...' : '-- Choose Seller --'}
                </option>
                {filteredSellers.map((s) => {
                  const label =
                    s.business_name && s.owner_name
                      ? `${s.business_name} / ${s.owner_name}`
                      : s.business_name || s.owner_name || 'Online Seller';
                  return (
                    <option key={s.id} value={s.id}>
                      {label}
                    </option>
                  );
                })}
              </select>
            </>
          )}
        </div>
      )}

      {/* Buyer Information */}
      <div className="space-y-3 rounded-xl border border-border/90 bg-card p-4 shadow-md">
        {isStaff && (
          <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
            2. Buyer Details
          </h3>
        )}

        {isBuyer && (
          <div className="space-y-2">
            <Label htmlFor="buyer_tiktok" className="text-xs font-medium">
              TikTok Name *
            </Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                @
              </span>
              <Input
                id="buyer_tiktok"
                placeholder=""
                value={buyerTiktok}
                onChange={(e) => setBuyerTiktok(e.target.value)}
                required
                className="h-10 pl-8 text-sm"
              />
            </div>
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="buyer_name" className="text-xs font-medium">
            {isBuyer ? 'Receiver Name *' : isPickupPoint ? 'Name of Buyer *' : 'Name *'}
          </Label>
          <Input
            id="buyer_name"
            placeholder=""
            value={buyerName}
            onChange={(e) => setBuyerName(e.target.value)}
            required
            className="h-10 text-sm"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="buyer_phone" className="text-xs font-medium">
            {isBuyer ? 'Receiver Number *' : isPickupPoint ? 'Phone Number *' : 'Mpesa Number *'}
          </Label>
          <div className="relative">
            <Input
              id="buyer_phone"
              type="tel"
              placeholder=""
              value={buyerPhone}
              onChange={(e) => handleBuyerPhoneChange(e.target.value)}
              className="h-10 pl-3 text-sm"
              required
            />
          </div>
        </div>
      </div>

      {/* 2. Destination & Sending Method */}
      {!isStaff && !isPickupPoint && (
        <div className="space-y-3 rounded-xl border border-border/90 bg-card p-4 shadow-md">
          <div className="space-y-2">
            <Label htmlFor="destination" className="text-xs font-medium">
              Destination Town *
            </Label>
            <DestinationCombobox
              id="destination"
              value={destination}
              onChange={setDestination}
              destinations={destinations}
              placeholder=""
              required
            />
          </div>

          {/* Single "Select SACCO" field with moved sending methods in the options list */}
          <div className="space-y-2">
            <Label htmlFor="delivery_sacco" className="text-xs font-medium">
              Select SACCO *
            </Label>
            <DestinationCombobox
              id="delivery_sacco"
              value={deliverySacco}
              onChange={handleDeliverySaccoChange}
              options={DELIVERY_SACCO_OPTIONS}
              listHeader="All SACCOs & Delivery Methods"
              noun="SACCO / Method"
              placeholder=""
              required
            />
          </div>

          {/* Helper if they chose generic "PSV (SACCO)" */}
          {deliverySacco === 'PSV (SACCO)' && (
            <div className="space-y-2 pt-1 border-t border-dashed border-border/60">
              <Label htmlFor="custom_sacco" className="text-xs font-medium text-primary">
                Specific SACCO Name (optional)
              </Label>
              <Input
                id="custom_sacco"
                placeholder=""
                value={psvSacco === 'PSV (SACCO)' ? '' : psvSacco}
                onChange={(e) => setPsvSacco(e.target.value.trim() ? e.target.value : 'PSV (SACCO)')}
                className="h-10 text-sm"
              />
            </div>
          )}

          {/* Pick-Point selector for Door to Door */}
          {sendingMethod === 'door_to_door' && (
            <div className="space-y-2 pt-1 border-t border-dashed border-border/60">
              <Label htmlFor="pick_point" className="text-xs font-medium text-primary">
                Pick-Point (Within Nairobi) *
              </Label>
              <DestinationCombobox
                id="pick_point"
                value={pickPoint}
                onChange={setPickPoint}
                options={NAIROBI_PICK_POINTS}
                placeholder=""
                required
              />
            </div>
          )}
        </div>
      )}

      {/* 3. Package & Pricing (hidden for staff and seller Pickup Point) */}
      {!isStaff && !isPickupPoint && (
        <div className="space-y-3 rounded-xl border border-border/90 bg-card p-4 shadow-md">
          <div className="space-y-2">
            <Label className="text-xs font-medium">
              Screenshot (Optional)
            </Label>
            <ProductScanner
              file={productImageFile}
              previewUrl={productImagePreview}
              galleryLabel={isBuyer ? 'Import Photo' : 'From Gallery'}
              onChange={(file, url) => {
                if (productImagePreview && productImagePreview !== url) {
                  URL.revokeObjectURL(productImagePreview);
                }
                setProductImageFile(file);
                setProductImagePreview(url);
              }}
            />
          </div>

          {/* Item(s) Description — for live TikTok viewers who can't screenshot */}
          {isBuyer && (
            <div className="space-y-2">
              <Label htmlFor="item_description" className="text-xs font-medium flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-primary" />
                Item(s) Description
                <span className="text-muted-foreground font-normal">(Optional)</span>
              </Label>
              <textarea
                id="item_description"
                rows={3}
                placeholder="e.g. Blue denim jacket, size L — the one shown at 3:45 in the live"
                value={itemDescription}
                onChange={(e) => setItemDescription(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 resize-none"
              />
              <p className="text-[11px] text-muted-foreground leading-snug">
                Can't take a screenshot? Describe the item(s) you're ordering so the seller can identify them.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex gap-2 pt-2">
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={loading}
            className="flex-1"
          >
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          disabled={loading}
          className="flex-1 font-bold text-sm bg-primary text-primary-foreground shadow-md hover:bg-primary/90"
        >
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {isBuyer ? 'Sending...' : 'Creating...'}
            </>
          ) : (
            <>
              <Send className="mr-2 h-4 w-4" />
              {isBuyer ? 'Submit My Order' : 'Create Dispatch'}
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
