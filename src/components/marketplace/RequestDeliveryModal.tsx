'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  Truck,
  ShieldCheck,
  ArrowRight,
  CreditCard,
  Banknote,
  QrCode,
  Package,
  Store,
  LocateFixed,
  Loader2,
  CheckCircle2,
  Tag,
} from 'lucide-react';
import { Listing, DeliveryVehicleType } from '@/types';
import { usePortex } from '@/lib/store/portexStore';

interface RequestDeliveryModalProps {
  listing: Listing;
  offerPrice?: number;
  initialMode?: 'PORTER_DELIVERY' | 'SELF_PICKUP';
  codOnly?: boolean;
  onClose: () => void;
}

interface PlaceSuggestion {
  placeId: string;
  name: string;
  address: string;
  lat?: number;
  lng?: number;
}

export default function RequestDeliveryModal({
  listing,
  offerPrice,
  initialMode = 'PORTER_DELIVERY',
  codOnly = false,
  onClose,
}: RequestDeliveryModalProps) {
  const router = useRouter();
  const { currentUser, isLoggedIn, showToast } = usePortex();

  const [fulfillmentMode, setFulfillmentMode] = useState<'PORTER_DELIVERY' | 'SELF_PICKUP'>(initialMode);
  const [selectedVehicleType, setSelectedVehicleType] = useState<DeliveryVehicleType>(
    listing.recommendedVehicle || 'TWO_WHEELER'
  );
  const [paymentMethod, setPaymentMethod] = useState<'ONLINE_UPI' | 'CASH_ON_DELIVERY' | 'CARD' | 'NETBANKING' | 'WALLET'>(
    codOnly ? 'CASH_ON_DELIVERY' : 'ONLINE_UPI'
  );
  const [dropAddress, setDropAddress] = useState('E-3/776, Sector-I Aliganj, Lucknow, UP 226024');
  const [dropLat, setDropLat] = useState(26.8854);
  const [dropLng, setDropLng] = useState(80.9452);
  const [contactPhone, setContactPhone] = useState(currentUser.phone || '+91 98765 43210');
  const [specialInstructions, setSpecialInstructions] = useState('Handle with care, call on reaching gate.');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Autocomplete & live quote state
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [quotes, setQuotes] = useState<any[]>([]);
  const [distanceKm, setDistanceKm] = useState(6.2);
  const [durationMins, setDurationMins] = useState(24);
  const [quoting, setQuoting] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [promoMessage, setPromoMessage] = useState<string | null>(null);
  const [promoIsError, setPromoIsError] = useState(false);
  const [promoApplyTick, setPromoApplyTick] = useState(0);

  const applyPromoCode = (override?: string) => {
    const code = (override !== undefined ? override : promoInput).trim().toUpperCase();
    setPromoInput(code);
    setAppliedPromoCode(code);
    if (!code) {
      setPromoMessage(null);
      setPromoIsError(false);
    }
    setPromoApplyTick(t => t + 1);
  };

  const clearPromoCode = () => {
    setPromoInput('');
    setAppliedPromoCode('');
    setPromoMessage(null);
    setPromoIsError(false);
  };

  const effectiveProductPrice = offerPrice || listing.price;
  const platformEscrowFee = Math.round(effectiveProductPrice * 0.025 * 100) / 100;

  // Fetch real multi-vehicle weight+dimensions quotes whenever drop coords or mode changes
  useEffect(() => {
    if (fulfillmentMode !== 'PORTER_DELIVERY') return;
    let cancelled = false;
    setQuoting(true);
    fetch('/api/pricing/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pickup: { lat: listing.location.lat, lng: listing.location.lng, city: listing.location.city },
        drop: { lat: dropLat, lng: dropLng, city: listing.location.city },
        vehicleType: selectedVehicleType,
        weightKg: listing.weightKg || 5,
        dimensions: listing.dimensions || '40 x 30 x 20 cm',
        promoCode: appliedPromoCode || undefined,
      }),
    })
      .then(r => r.json())
      .then(d => {
        if (cancelled || !d.success) return;
        setDistanceKm(d.distanceKm);
        setDurationMins(d.durationMins || 24);
        if (Array.isArray(d.quotes)) {
          setQuotes(d.quotes);
          const cur = d.quotes.find((q: any) => q.vehicle.type === selectedVehicleType);
          const effectiveQ =
            cur && cur.isCompatible
              ? cur
              : d.quotes.find((q: any) => q.vehicle.type === d.recommendedVehicleType) || d.quotes[0];
          const promoSaved = Number(effectiveQ?.pricing?.promoDiscount || 0);
          if (d.promoError) {
            setPromoMessage(d.promoError);
            setPromoIsError(true);
          } else if (d.appliedPromoCode && promoSaved > 0) {
            setPromoMessage(`Promo ${d.appliedPromoCode} applied (-₹${promoSaved.toFixed(2)})!`);
            setPromoIsError(false);
          } else if (appliedPromoCode) {
            setPromoMessage(`Promo "${appliedPromoCode}" is not eligible for the selected vehicle or minimum fare.`);
            setPromoIsError(true);
          } else {
            setPromoMessage(null);
            setPromoIsError(false);
          }
          if ((!cur || !cur.isCompatible) && d.recommendedVehicleType) {
            setSelectedVehicleType(d.recommendedVehicleType);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setQuoting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    fulfillmentMode,
    listing.location.lat,
    listing.location.lng,
    listing.location.city,
    listing.weightKg,
    listing.dimensions,
    dropLat,
    dropLng,
    selectedVehicleType,
    appliedPromoCode,
    promoApplyTick,
  ]);

  const activeQuote =
    quotes.find(q => q.vehicle.type === selectedVehicleType) ||
    quotes.find(q => q.isCompatible) ||
    quotes[0];

  const handleSearchDrop = (query: string) => {
    setDropAddress(query);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (query.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    setSearchingPlace(true);
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/olamaps/places/autocomplete?input=${encodeURIComponent(query.trim())}&lat=${listing.location.lat}&lng=${listing.location.lng}`
        );
        const d = await res.json();
        setSuggestions(d.success && Array.isArray(d.predictions) ? d.predictions : []);
      } catch {
        setSuggestions([]);
      } finally {
        setSearchingPlace(false);
      }
    }, 220);
  };

  const selectDropSuggestion = async (item: PlaceSuggestion) => {
    let lat = item.lat;
    let lng = item.lng;
    let addr = item.address || item.name;
    if (lat === undefined || lng === undefined) {
      try {
        const geo = await fetch(`/api/olamaps/geocode?address=${encodeURIComponent(addr)}`).then(r => r.json());
        if (geo.success && geo.result) {
          lat = geo.result.lat;
          lng = geo.result.lng;
          addr = geo.result.formattedAddress || addr;
        }
      } catch {}
    }
    setDropAddress(addr);
    if (typeof lat === 'number') setDropLat(lat);
    if (typeof lng === 'number') setDropLng(lng);
    setSuggestions([]);
  };

  const useCurrentGps = () => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      async pos => {
        const { latitude, longitude } = pos.coords;
        setDropLat(latitude);
        setDropLng(longitude);
        try {
          const rev = await fetch(`/api/olamaps/geocode?lat=${latitude}&lng=${longitude}`).then(r => r.json());
          if (rev.success && rev.result?.formattedAddress) {
            setDropAddress(rev.result.formattedAddress);
          } else {
            setDropAddress(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
          }
        } catch {
          setDropAddress(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
        }
        showToast('Delivery GPS location set!');
      },
      () => showToast('Location permission denied.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const deliveryFee = fulfillmentMode === 'PORTER_DELIVERY' ? (activeQuote?.pricing?.totalAmount ?? 150) : 0;
  const grandTotal = Math.round((effectiveProductPrice + deliveryFee + platformEscrowFee) * 100) / 100;

  const handleConfirm = async () => {
    if (!isLoggedIn) {
      showToast('Please sign in first to place an order or book delivery.');
      onClose();
      router.push(`/login?next=/listings/${listing.id}`);
      return;
    }

    if (fulfillmentMode === 'PORTER_DELIVERY' && activeQuote && !activeQuote.isCompatible) {
      showToast(activeQuote.compatibilityReason || 'Selected vehicle cannot carry this product weight/size.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: listing.id,
          fulfillmentMode,
          offerPrice: offerPrice || undefined,
          dropAddress: fulfillmentMode === 'PORTER_DELIVERY' ? dropAddress : undefined,
          dropLat,
          dropLng,
          dropCity: listing.location.city,
          dropContactPhone: contactPhone,
          vehicleType: fulfillmentMode === 'PORTER_DELIVERY' ? selectedVehicleType : undefined,
          promoCode:
            fulfillmentMode === 'PORTER_DELIVERY' && activeQuote?.pricing?.promoDiscount > 0
              ? appliedPromoCode
              : undefined,
          specialInstructions,
          paymentMethod:
            codOnly || paymentMethod === 'CASH_ON_DELIVERY'
              ? 'CASH_ON_DELIVERY'
              : `RAZORPAY_${paymentMethod}`,
          confirmSandboxImmediate: true,
        }),
      });
      if (res.status === 401) {
        showToast('Please sign in to complete your Marketplace purchase.');
        onClose();
        router.push(`/login?next=/listings/${listing.id}`);
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Could not place order.');
        return;
      }

      if (fulfillmentMode === 'SELF_PICKUP') {
        showToast(
          `Self-Pickup Order #${data.order.orderNumber} placed! Show Handover Code ${data.order.handoverCodePreview || ''} to the seller.`
        );
        onClose();
        router.push('/dashboard?tab=orders');
        return;
      }

      if (data.delivery) {
        showToast(`Order #${data.order.orderNumber} placed & PORTEX Cargo driver dispatch started!`);
        onClose();
        router.push(`/tracking/${data.delivery.id}`);
      }
    } catch {
      showToast('Network error placing order.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-white dark:bg-[#101D32] rounded-3xl shadow-2xl border border-[#FF9800]/30 overflow-hidden max-h-[92vh] flex flex-col text-slate-900 dark:text-white">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between bg-slate-50 dark:bg-[#141724]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#FF9800]/10 text-[#F57C00] dark:text-[#FF9800] border border-[#FF9800]/20">
              {fulfillmentMode === 'SELF_PICKUP' ? <Store className="w-5 h-5" /> : <Truck className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Checkout &amp; Fulfillment Selection
              </h3>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Choose Self-Pickup or Integrated PORTEX Home Delivery with Escrow Protection
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-600 dark:text-zinc-400 hover:bg-[#EEF2F7] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Option A vs Option B Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setFulfillmentMode('SELF_PICKUP')}
              className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                fulfillmentMode === 'SELF_PICKUP'
                  ? 'border-sky-400 bg-[#FF9800]/15 ring-1 ring-sky-400 shadow-lg'
                  : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 hover:border-[#FF9800]/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-[#FF9800]/15 text-[#F57C00] dark:text-[#FF9800]">
                  Option A &bull; Free
                </span>
                {fulfillmentMode === 'SELF_PICKUP' && <CheckCircle2 className="w-4 h-4 text-sky-400" />}
              </div>
              <div className="font-black text-xs text-slate-900 dark:text-white mt-2">
                I&apos;ll collect the product myself
              </div>
              <p className="text-[11px] text-slate-600 dark:text-zinc-400 mt-1">
                Direct seller handover using a 4-digit confirmation code. No driver assigned.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setFulfillmentMode('PORTER_DELIVERY')}
              className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                fulfillmentMode === 'PORTER_DELIVERY'
                  ? 'border-sky-400 bg-[#FF9800]/15 ring-1 ring-sky-400 shadow-lg'
                  : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 hover:border-[#FF9800]/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  Option B &bull; Doorstep Fleet
                </span>
                {fulfillmentMode === 'PORTER_DELIVERY' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
              </div>
              <div className="font-black text-xs text-slate-900 dark:text-white mt-2">
                Deliver this product to my address
              </div>
              <p className="text-[11px] text-slate-600 dark:text-zinc-400 mt-1">
                Same PORTEX unified driver dispatch, live Ola Maps GPS tracking &amp; dual OTP security.
              </p>
            </button>
          </div>

          {/* Item Summary */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 flex items-center gap-3">
            <img
              src={listing.images[0]}
              alt={listing.title}
              onError={e => {
                (e.currentTarget as HTMLImageElement).src =
                  'https://images.unsplash.com/photo-1589384267710-7a170981ca78?auto=format&fit=crop&w=400&q=80';
              }}
              className="w-14 h-14 rounded-xl object-cover flex-shrink-0 border border-slate-200 dark:border-zinc-800"
            />
            <div className="flex-1 min-w-0">
              <h4 className="font-semibold text-xs text-slate-900 dark:text-zinc-100 truncate">{listing.title}</h4>
              <div className="text-[11px] text-slate-600 dark:text-zinc-400 flex items-center gap-3 mt-1 flex-wrap">
                <span>Weight: <strong className="text-slate-800 dark:text-zinc-200">{listing.weightKg} kg</strong></span>
                <span>Dim: <strong className="text-slate-800 dark:text-zinc-200">{listing.dimensions}</strong></span>
                <span>
                  Item Price: <strong className="text-[#F57C00] dark:text-[#FF9800] font-bold">₹{effectiveProductPrice.toLocaleString('en-IN')}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Seller Pickup Location */}
          <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F57C00] dark:text-[#FF9800]">
              <span className="w-2 h-2 rounded-full bg-[#FF9800]" />
              <span>SELLER PICKUP LOCATION ({listing.sellerName})</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-zinc-300 pl-4 font-medium">
              {listing.location.address}, {listing.location.city} ({listing.location.pincode})
            </p>
            {fulfillmentMode === 'SELF_PICKUP' && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 pl-4">
                Seller confirms product readiness first, then shares exact handover slot &amp; contact confirmation.
              </p>
            )}
          </div>

          {/* PORTER HOME DELIVERY DETAILS */}
          {fulfillmentMode === 'PORTER_DELIVERY' && (
            <>
              <div className="p-3.5 rounded-2xl border border-[#FF9800]/30 bg-[#FF9800]/5 space-y-2.5 relative">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#F57C00] dark:text-[#FFB52E]">
                    <span className="w-2 h-2 rounded-full bg-[#FF9800]" />
                    <span>DROP DESTINATION (Your Delivery Address)</span>
                  </div>
                  <button
                    type="button"
                    onClick={useCurrentGps}
                    className="text-[11px] font-bold text-[#F57C00] dark:text-sky-300 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <LocateFixed className="w-3.5 h-3.5" /> Use My GPS
                  </button>
                </div>

                <input
                  type="text"
                  value={dropAddress}
                  onChange={e => handleSearchDrop(e.target.value)}
                  placeholder="Search delivery address via Ola Maps..."
                  className="w-full text-xs font-medium bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl p-2.5 text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-sky-400"
                />

                {(searchingPlace || suggestions.length > 0) && (
                  <div className="absolute left-3 right-3 top-20 z-30 rounded-2xl bg-white dark:bg-[#151828] border border-slate-200 dark:border-zinc-700 shadow-2xl max-h-44 overflow-y-auto divide-y divide-[#FF9800]/30 dark:divide-zinc-800">
                    {searchingPlace && (
                      <div className="p-2.5 text-[11px] text-slate-500 flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching Ola Maps...
                      </div>
                    )}
                    {suggestions.map(s => (
                      <button
                        key={s.placeId}
                        type="button"
                        onClick={() => selectDropSuggestion(s)}
                        className="w-full px-3 py-2 text-left hover:bg-[#EEF2F7] dark:hover:bg-zinc-800 text-xs text-slate-900 dark:text-white cursor-pointer"
                      >
                        <div className="font-bold truncate">{s.name}</div>
                        <div className="text-[10px] text-slate-600 dark:text-zinc-400 truncate">{s.address}</div>
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={contactPhone}
                    onChange={e => setContactPhone(e.target.value)}
                    placeholder="Buyer Receiver Phone"
                    className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-zinc-200"
                  />
                  <input
                    type="text"
                    value={specialInstructions}
                    onChange={e => setSpecialInstructions(e.target.value)}
                    placeholder="Instructions for driver..."
                    className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-zinc-200"
                  />
                </div>
              </div>

              {/* Compatible Fleet Selection based on Listing Weight + Dimensions */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400 block">
                    Matched Porter Vehicle ({listing.weightKg}kg &bull; {listing.dimensions})
                  </label>
                  {quoting && <span className="text-[11px] text-sky-400 animate-pulse">Calculating quote...</span>}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {quotes.slice(0, 4).map(q => (
                    <button
                      key={q.vehicle.type}
                      type="button"
                      disabled={!q.isCompatible}
                      onClick={() => q.isCompatible && setSelectedVehicleType(q.vehicle.type)}
                      className={`p-3 rounded-2xl border text-left transition-all relative ${
                        selectedVehicleType === q.vehicle.type
                          ? 'border-sky-400 bg-[#FF9800]/15 shadow-lg ring-1 ring-sky-400 cursor-pointer'
                          : !q.isCompatible
                          ? 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/30 opacity-45 cursor-not-allowed'
                          : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 hover:border-[#FF9800]/50 cursor-pointer'
                      }`}
                    >
                      {q.isRecommended && q.isCompatible && (
                        <span className="absolute -top-2 right-2 text-[9px] font-black bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] px-2 py-0.5 rounded-full shadow-sm">
                          Recommended Fit
                        </span>
                      )}
                      <div className="font-bold text-xs text-slate-900 dark:text-white">{q.vehicle.name}</div>
                      <div className="text-[10px] text-slate-600 dark:text-zinc-400 mt-0.5">
                        {q.isCompatible ? `Max ${q.vehicle.maxPayloadKg} kg (${q.vehicle.dimensionsLabel})` : q.compatibilityReason}
                      </div>
                      <div className="text-xs font-black text-[#F57C00] dark:text-[#FF9800] mt-1">
                        ₹{Math.round(q.pricing.totalAmount)} Logistics Fare
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Choose Payment Method */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400 mb-2 block">
              {codOnly ? 'Payment Method (Negotiated Deal — COD Only)' : 'Payment Method (Escrow Protected)'}
            </label>
            {codOnly ? (
              <div className="p-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                    <Banknote className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-black text-slate-900 dark:text-white">
                      Cash on Delivery (COD Only)
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-zinc-400">
                      Locked to COD for negotiated marketplace deals · Pay on handover/drop
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shrink-0">
                  Selected
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {[
                  { id: 'ONLINE_UPI', name: 'Instant UPI / QR', sub: 'PhonePe, GPay, Paytm', icon: QrCode },
                  { id: 'CASH_ON_DELIVERY', name: 'Pay on Handover', sub: 'Cash / UPI on Drop', icon: Banknote },
                  { id: 'CARD', name: 'Debit / Credit Card', sub: 'Visa, Mastercard, RuPay', icon: CreditCard },
                  { id: 'NETBANKING', name: 'Net Banking', sub: 'All Indian Banks', icon: ShieldCheck },
                  { id: 'WALLET', name: 'Portex Wallet', sub: 'Escrow Protected', icon: Package },
                ].map(pm => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPaymentMethod(pm.id as any)}
                    className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                      paymentMethod === pm.id
                        ? 'border-sky-400 bg-[#FF9800]/15 text-[#F57C00] dark:text-[#FFB52E] font-bold ring-1 ring-sky-400'
                        : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 text-slate-700 dark:text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <pm.icon className="w-3.5 h-3.5 flex-shrink-0 text-[#F57C00] dark:text-[#FF9800]" />
                      <span>{pm.name}</span>
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-zinc-400 mt-0.5 truncate">{pm.sub}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Promo Code for Porter Delivery */}
          {fulfillmentMode === 'PORTER_DELIVERY' && (
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="w-3.5 h-3.5 text-[#F57C00] dark:text-[#FF9800] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={promoInput}
                    onChange={e => setPromoInput(e.target.value.toUpperCase())}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        applyPromoCode();
                      }
                    }}
                    placeholder="Delivery promo code (PORTEX50 / ELITE20)"
                    className="w-full pl-8 pr-8 py-2 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 text-xs font-mono text-slate-900 dark:text-white"
                  />
                  {(promoInput || appliedPromoCode) && (
                    <button
                      type="button"
                      onClick={clearPromoCode}
                      aria-label="Clear promo code"
                      className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => applyPromoCode()}
                  disabled={quoting}
                  className="px-3.5 py-2 rounded-xl bg-[#FF9800] hover:bg-[#FFB52E] disabled:opacity-60 text-[#0B1424] text-xs font-bold cursor-pointer transition-colors"
                >
                  Apply
                </button>
              </div>
              {promoMessage && (
                <p
                  className={`text-[11px] font-semibold ${
                    promoIsError
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-teal-600 dark:text-emerald-400'
                  }`}
                >
                  {promoMessage}
                </p>
              )}
            </div>
          )}

          {/* Total Breakdown */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-white space-y-2 border border-[#FF9800]/25">
            <div className="flex justify-between text-xs text-slate-600 dark:text-zinc-400">
              <span>Product Price (Held in Escrow)</span>
              <span>₹{effectiveProductPrice.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between text-xs text-slate-600 dark:text-zinc-400">
              <span>Escrow Protection Fee (2.5%)</span>
              <span>₹{platformEscrowFee.toFixed(2)}</span>
            </div>
            {fulfillmentMode === 'PORTER_DELIVERY' ? (
              <>
                <div className="flex justify-between text-xs text-slate-600 dark:text-zinc-400">
                  <span>Porter Delivery ({distanceKm} km, ~{durationMins} min, incl. GST)</span>
                  <span>₹{deliveryFee.toFixed(2)}</span>
                </div>
                {Number(activeQuote?.pricing?.promoDiscount || 0) > 0 && (
                  <div className="flex justify-between text-xs text-teal-600 dark:text-emerald-400 font-bold">
                    <span>Delivery Promo ({appliedPromoCode})</span>
                    <span>-₹{Number(activeQuote.pricing.promoDiscount).toFixed(2)}</span>
                  </div>
                )}
              </>
            ) : (
              <div className="flex justify-between text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                <span>Self-Pickup Logistics Fee</span>
                <span>₹0.00 (Free)</span>
              </div>
            )}
            <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 flex justify-between font-black text-sm text-[#F57C00] dark:text-[#FF9800]">
              <span>Total Checkout Amount</span>
              <span>₹{grandTotal.toLocaleString('en-IN')}</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#141724] flex items-center justify-between gap-2">
          <div className="text-xs text-slate-600 dark:text-zinc-400">
            Fulfillment:{' '}
            <strong className="text-[#F57C00] dark:text-[#FF9800]">
              {fulfillmentMode === 'SELF_PICKUP' ? 'Self Pickup' : 'Porter Home Delivery'}
            </strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-zinc-400 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isSubmitting || (fulfillmentMode === 'PORTER_DELIVERY' && quoting)}
              className="px-5 py-2.5 bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] text-xs font-black rounded-xl shadow-lg shadow-[#FF9800]/30 flex items-center gap-2 transition-all hover:scale-[1.02] cursor-pointer disabled:opacity-60"
            >
              <span>
                {!isLoggedIn
                  ? 'Sign In to Confirm Order'
                  : isSubmitting
                  ? 'Confirming Order...'
                  : fulfillmentMode === 'SELF_PICKUP'
                  ? 'Confirm Self-Pickup Order'
                  : 'Confirm & Dispatch Driver'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
