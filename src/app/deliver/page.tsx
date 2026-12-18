'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Truck,
  MapPin,
  Package,
  Calendar,
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
  Navigation,
  LocateFixed,
  Plus,
  Trash2,
  Camera,
  Tag,
  User,
  Phone,
  CreditCard,
  AlertCircle,
  Loader2,
  Bookmark,
  ArrowUp,
  ArrowDown,
  Store,
  X,
  Info,
  ArrowUpDown,
  Pencil,
  Coins,
  ChevronRight,
  Ban,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import { DeliveryVehicleType } from '@/types';
import LiveMap from '@/components/common/LiveMap';
import VehicleIllustration from '@/components/delivery/VehicleIllustration';
import { compressImageFile } from '@/lib/utils/imageUpload';
import type { VehicleFareQuoteItem } from '@/lib/server/pricingEngine';

interface LocationFieldState {
  address: string;
  city: string;
  lat: number;
  lng: number;
  contactName: string;
  contactPhone: string;
}

interface PlaceSuggestion {
  placeId: string;
  name: string;
  address: string;
  lat?: number;
  lng?: number;
}

export default function DeliverPage() {
  const router = useRouter();
  const { currentUser, isLoggedIn, showToast } = usePortex();

  // Pickup, Intermediate Stops, Destination
  const [pickup, setPickup] = useState<LocationFieldState>({
    address: 'Hazratganj Central Hub, Lucknow, UP 226001',
    city: 'Lucknow',
    lat: 26.8467,
    lng: 80.9462,
    contactName: currentUser.name || 'Krishna Verma',
    contactPhone: currentUser.phone || '+91 98765 43210',
  });
  const [drop, setDrop] = useState<LocationFieldState>({
    address: 'E-3/776, Sector-I Aliganj, Lucknow, UP 226024',
    city: 'Lucknow',
    lat: 26.8854,
    lng: 80.9452,
    contactName: currentUser.name || 'Receiver Contact',
    contactPhone: currentUser.phone || '+91 98765 43210',
  });
  const [waypoints, setWaypoints] = useState<Array<{ id: string; address: string; lat: number; lng: number }>>([]);
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);

  // Autocomplete State
  const [activeSearchSlot, setActiveSearchSlot] = useState<'pickup' | 'drop' | string | null>(null);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cargo Items & Multi-Product Builder (Auto-calculates combined weight & physical dimensions)
  const [cargoItems, setCargoItems] = useState<
    Array<{
      id: string;
      name: string;
      category: string;
      description: string;
      weightKg: number;
      lengthCm: number;
      widthCm: number;
      heightCm: number;
      quantity: number;
      isFragile: boolean;
      specialInstructions: string;
    }>
  >([
    {
      id: 'item_1',
      name: 'Commercial Parcel / Electronics Box',
      category: 'Electronics & Fragile Goods',
      description: 'Packed goods ready for pickup',
      weightKg: 12,
      lengthCm: 40,
      widthCm: 30,
      heightCm: 25,
      quantity: 1,
      isFragile: false,
      specialInstructions: 'Handle carefully. Call contact on arrival.',
    },
  ]);
  const [parcelPhotos, setParcelPhotos] = useState<string[]>([]);
  const [needLoadingHelper, setNeedLoadingHelper] = useState(true);
  const [scheduleMode, setScheduleMode] = useState<'NOW' | 'LATER'>('NOW');
  const [scheduledFor, setScheduledFor] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [promoMessage, setPromoMessage] = useState<string | null>(null);
  const [promoIsError, setPromoIsError] = useState(false);
  const [promoApplyTick, setPromoApplyTick] = useState(0);
  const [noSuitableVehicle, setNoSuitableVehicle] = useState(false);
  const [showLocationEditor, setShowLocationEditor] = useState(false);
  const [showFareBreakup, setShowFareBreakup] = useState(false);
  const [showRestrictedModal, setShowRestrictedModal] = useState(false);
  const [useCoins, setUseCoins] = useState(false);

  const handleSwapLocations = () => {
    const prevPickup = pickup;
    const prevDrop = drop;
    setPickup(prevDrop);
    setDrop(prevPickup);
    showToast('Swapped Pickup & Drop locations');
  };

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

  const combinedWeightKg = Math.round(
    Math.max(0.5, cargoItems.reduce((sum, it) => sum + (Number(it.weightKg) || 0) * Math.max(1, Number(it.quantity) || 1), 0)) * 100
  ) / 100;
  const combinedLengthCm = Math.max(1, ...cargoItems.map(it => Math.round(Number(it.lengthCm) || 30)));
  const combinedWidthCm = Math.max(1, ...cargoItems.map(it => Math.round(Number(it.widthCm) || 20)));
  const combinedHeightCm = cargoItems.reduce(
    (sum, it) => sum + Math.round(Number(it.heightCm) || 15) * Math.max(1, Number(it.quantity) || 1),
    0
  );
  const dimensions = `${combinedLengthCm} x ${combinedWidthCm} x ${combinedHeightCm} cm`;
  const totalPackageQty = cargoItems.reduce((sum, it) => sum + Math.max(1, Number(it.quantity) || 1), 0);
  const packageCategory = cargoItems[0]?.category || 'General Goods';
  const packageType = cargoItems.map(i => `${i.quantity}x ${i.name}`).join(', ');
  const isFragile = cargoItems.some(i => i.isFragile);
  const specialInstructions = cargoItems
    .map(i => i.specialInstructions?.trim())
    .filter(Boolean)
    .join(' | ');

  // Dynamic Quotes from Backend Pricing Engine + Ola Maps
  const [selectedVehicleType, setSelectedVehicleType] = useState<DeliveryVehicleType>('TWO_WHEELER');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const pAddr = params.get('pickup');
    const pLat = Number(params.get('pickupLat'));
    const pLng = Number(params.get('pickupLng'));
    const dAddr = params.get('drop');
    const dLat = Number(params.get('dropLat'));
    const dLng = Number(params.get('dropLng'));
    const vType = params.get('vehicle') as DeliveryVehicleType | null;
    const cat = params.get('cat');
    const helper = params.get('helper');
    if (pAddr) {
      setPickup(p => ({
        ...p,
        address: pAddr,
        lat: Number.isFinite(pLat) && pLat !== 0 ? pLat : p.lat,
        lng: Number.isFinite(pLng) && pLng !== 0 ? pLng : p.lng,
      }));
    }
    if (dAddr) {
      setDrop(d => ({
        ...d,
        address: dAddr,
        lat: Number.isFinite(dLat) && dLat !== 0 ? dLat : d.lat,
        lng: Number.isFinite(dLng) && dLng !== 0 ? dLng : d.lng,
      }));
    }
    if (vType) setSelectedVehicleType(vType);
    if (cat) setCargoItems(prev => prev.map((it, idx) => (idx === 0 ? { ...it, category: cat } : it)));
    if (helper === '1') setNeedLoadingHelper(true);
  }, []);
  const [quotes, setQuotes] = useState<any[]>([]);
  const [distanceKm, setDistanceKm] = useState<number>(5.3);
  const [durationMins, setDurationMins] = useState<number>(20);
  const [routeSource, setRouteSource] = useState<string>('OLA_MAPS');
  const [quoting, setQuoting] = useState(false);

  // Payment & Checkout State
  const [paymentMethod, setPaymentMethod] = useState<'RAZORPAY_UPI' | 'RAZORPAY_CARD' | 'RAZORPAY_NETBANKING' | 'CASH_ON_DELIVERY'>('RAZORPAY_UPI');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [serverAuthed, setServerAuthed] = useState(false);
  const [paymentModalData, setPaymentModalData] = useState<{
    deliveryId: string;
    trackingNumber: string;
    providerOrderId: string;
    providerMode: string;
    amount: number;
    signedOrderProof?: string;
    bookingSnapshot?: any;
  } | null>(null);
  const [confirmingPay, setConfirmingPay] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canBook = isLoggedIn || serverAuthed;

  // Load saved addresses & real auth session if signed in
  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store' })
      .then(r => r.json())
      .then(d => {
        if (d.authenticated && d.user) {
          setServerAuthed(true);
          setPickup(p => ({
            ...p,
            contactName: d.user.fullName || p.contactName,
            contactPhone: d.user.phone || p.contactPhone,
          }));
        } else {
          setServerAuthed(false);
        }
        if (d.success && Array.isArray(d.addresses)) {
          setSavedAddresses(d.addresses);
        }
      })
      .catch(() => {});
  }, [isLoggedIn]);

  // Recompute real dynamic fare quote from backend Pricing Engine + Ola Maps on any route/weight/promo change
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setQuoting(true);
      try {
        const res = await fetch('/api/pricing/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pickup: { lat: pickup.lat, lng: pickup.lng, city: pickup.city },
            drop: { lat: drop.lat, lng: drop.lng, city: drop.city },
            waypoints: waypoints.map(w => ({ lat: w.lat, lng: w.lng })),
            vehicleType: selectedVehicleType,
            weightKg: combinedWeightKg,
            dimensions: { lengthCm: combinedLengthCm, widthCm: combinedWidthCm, heightCm: combinedHeightCm },
            items: cargoItems,
            needLoadingHelper,
            promoCode: appliedPromoCode || undefined,
          }),
        });
        const data = await res.json();
        if (!cancelled && data.success) {
          const nextQuotes = data.quotes || [];
          setQuotes(nextQuotes);
          setDistanceKm(data.distanceKm);
          setDurationMins(data.durationMins);
          setRouteSource(data.routeSource || 'OLA_MAPS');
          setNoSuitableVehicle(Boolean(data.noSuitableVehicle));
          const currentQ = nextQuotes.find((q: any) => q.vehicle.type === selectedVehicleType);
          const effectiveQ =
            currentQ && currentQ.isCompatible
              ? currentQ
              : nextQuotes.find((q: any) => q.vehicle.type === data.recommendedVehicleType) || nextQuotes[0];
          const promoSaved = Number(effectiveQ?.pricing?.promoDiscount || 0);
          if (data.promoError) {
            setPromoMessage(data.promoError);
            setPromoIsError(true);
          } else if (data.appliedPromoCode && promoSaved > 0) {
            setPromoMessage(`Promo ${data.appliedPromoCode} applied (-₹${promoSaved.toFixed(2)})!`);
            setPromoIsError(false);
          } else if (appliedPromoCode) {
            setPromoMessage(`Promo "${appliedPromoCode}" is not eligible for the selected vehicle or minimum fare.`);
            setPromoIsError(true);
          } else {
            setPromoMessage(null);
            setPromoIsError(false);
          }
          if ((!currentQ || !currentQ.isCompatible) && data.recommendedVehicleType) {
            setSelectedVehicleType(data.recommendedVehicleType);
          }
        }
      } catch {
        // Keep last quote
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    pickup.lat,
    pickup.lng,
    pickup.city,
    drop.lat,
    drop.lng,
    drop.city,
    waypoints,
    combinedWeightKg,
    combinedLengthCm,
    combinedWidthCm,
    combinedHeightCm,
    cargoItems,
    needLoadingHelper,
    appliedPromoCode,
    promoApplyTick,
    selectedVehicleType,
  ]);

  const activeQuote =
    quotes.find(q => q.vehicle.type === selectedVehicleType) ||
    quotes.find(q => q.isCompatible) ||
    quotes[0];

  const handlePlaceSearch = (slot: string, query: string) => {
    setActiveSearchSlot(slot);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (query.trim().length < 2) {
      setSuggestions([]);
      setSearchingPlace(false);
      return;
    }

    setSearchingPlace(true);
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/olamaps/places/autocomplete?input=${encodeURIComponent(query.trim())}&lat=${pickup.lat}&lng=${pickup.lng}`
        );
        const data = await res.json();
        if (data.success && Array.isArray(data.predictions)) {
          setSuggestions(data.predictions);
        } else {
          setSuggestions([]);
        }
      } catch {
        setSuggestions([]);
      } finally {
        setSearchingPlace(false);
      }
    }, 220);
  };

  const handleSelectSuggestion = async (slot: string, item: PlaceSuggestion) => {
    let lat = item.lat;
    let lng = item.lng;
    let resolvedAddress = item.address || item.name;

    if (lat === undefined || lng === undefined) {
      try {
        const geo = await fetch(`/api/olamaps/geocode?address=${encodeURIComponent(resolvedAddress)}`).then(r => r.json());
        if (geo.success && geo.result) {
          lat = geo.result.lat;
          lng = geo.result.lng;
          resolvedAddress = geo.result.formattedAddress || resolvedAddress;
        }
      } catch {}
    }

    const finalLat = lat ?? 26.8467;
    const finalLng = lng ?? 80.9462;

    if (slot === 'pickup') {
      setPickup(p => ({ ...p, address: resolvedAddress, lat: finalLat, lng: finalLng }));
    } else if (slot === 'drop') {
      setDrop(d => ({ ...d, address: resolvedAddress, lat: finalLat, lng: finalLng }));
    } else {
      setWaypoints(prev =>
        prev.map(w => (w.id === slot ? { ...w, address: resolvedAddress, lat: finalLat, lng: finalLng } : w))
      );
    }
    setSuggestions([]);
    setActiveSearchSlot(null);
  };

  const detectNearbyShopsFor = async (slot: 'pickup' | 'drop') => {
    setActiveSearchSlot(slot);
    setSearchingPlace(true);
    try {
      const target = slot === 'pickup' ? pickup : drop;
      const res = await fetch(`/api/olamaps/places/nearby?lat=${target.lat}&lng=${target.lng}&keyword=shop`);
      const data = await res.json();
      if (data.success && Array.isArray(data.places)) {
        setSuggestions(
          data.places.slice(0, 6).map((p: any) => ({
            placeId: p.placeId || p.id,
            name: p.name,
            address: p.address || p.vicinity || p.name,
            lat: p.lat,
            lng: p.lng,
          }))
        );
      }
    } catch {
      setSuggestions([]);
    } finally {
      setSearchingPlace(false);
    }
  };

  const moveWaypoint = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= waypoints.length) return;
    setWaypoints(prev => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[nextIndex];
      copy[nextIndex] = temp;
      return copy;
    });
  };

  const detectCurrentGpsFor = (slot: 'pickup' | 'drop') => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      showToast('GPS is unavailable on this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async pos => {
        const { latitude, longitude } = pos.coords;
        let resolvedAddr = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
        try {
          const rev = await fetch(`/api/olamaps/geocode?lat=${latitude}&lng=${longitude}`).then(r => r.json());
          if (rev.success && rev.result?.formattedAddress) resolvedAddr = rev.result.formattedAddress;
        } catch {}

        if (slot === 'pickup') {
          setPickup(p => ({ ...p, address: resolvedAddr, lat: latitude, lng: longitude }));
        } else {
          setDrop(d => ({ ...d, address: resolvedAddr, lat: latitude, lng: longitude }));
        }
        showToast('Current GPS location applied!');
      },
      () => showToast('Location permission denied. Enter address manually or allow GPS.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleParcelPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 3);
    const urls: string[] = [];
    for (const file of files) {
      const compressed = await compressImageFile(file);
      urls.push(compressed);
    }
    setParcelPhotos(prev => [...prev, ...urls].slice(0, 4));
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!canBook) {
      showToast('Sign in required — bookings can only be placed when logged in.');
      router.push('/login?next=/deliver');
      return;
    }

    if (!pickup.address.trim() || !drop.address.trim()) {
      setErrorMsg('Please enter both pickup and destination addresses.');
      return;
    }
    if (noSuitableVehicle) {
      setErrorMsg(`No active fleet vehicle can accommodate ${combinedWeightKg} kg (${dimensions}). Reduce cargo or split shipments.`);
      return;
    }
    if (activeQuote && !activeQuote.isCompatible) {
      setErrorMsg(activeQuote.compatibilityReason || `Cargo (${combinedWeightKg} kg, ${dimensions}) exceeds ${activeQuote.vehicle.name} capacity.`);
      return;
    }

    setBookingLoading(true);
    try {
      const res = await fetch('/api/deliveries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicleType: selectedVehicleType,
          pickup,
          drop,
          waypoints,
          items: cargoItems,
          packageCategory,
          packageType,
          packageWeightKg: combinedWeightKg,
          packageQuantity: totalPackageQty,
          isFragile,
          dimensions,
          parcelPhotos,
          specialInstructions,
          needLoadingHelper,
          scheduledFor: scheduleMode === 'LATER' && scheduledFor ? scheduledFor : undefined,
          promoCode: appliedPromoCode || undefined,
          paymentMethod,
        }),
      });

      if (res.status === 401) {
        showToast('Please sign in first to complete your booking.');
        router.push('/login?next=/deliver');
        return;
      }

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Could not create booking.');
        return;
      }

      if (paymentMethod === 'CASH_ON_DELIVERY' || !data.paymentOrder) {
        try {
          localStorage.setItem(`portex_booking_cache_${data.booking.id}`, JSON.stringify(data.booking));
        } catch {}
        showToast(`Booking ${data.booking.trackingNumber} confirmed! Searching drivers...`);
        router.push(`/tracking/${data.booking.id}`);
        return;
      }

      setErrorMsg(null);
      setPaymentModalData({
        deliveryId: data.booking.id,
        trackingNumber: data.booking.trackingNumber,
        providerOrderId: data.paymentOrder.payment.providerOrderId,
        providerMode: data.paymentOrder.providerMode,
        amount: data.paymentOrder.payment.amount,
        signedOrderProof: data.paymentOrder.signedOrderProof,
        bookingSnapshot: data.booking,
      });
    } catch {
      setErrorMsg('Network error creating delivery booking.');
    } finally {
      setBookingLoading(false);
    }
  };

  const handleCompletePayment = async () => {
    if (!paymentModalData) return;
    setConfirmingPay(true);
    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          providerOrderId: paymentModalData.providerOrderId,
          signedOrderProof: paymentModalData.signedOrderProof,
          bookingSnapshot: paymentModalData.bookingSnapshot,
          isSandboxConfirm: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Payment verification failed.');
        return;
      }
      try {
        if (paymentModalData.bookingSnapshot) {
          localStorage.setItem(
            `portex_booking_cache_${paymentModalData.deliveryId}`,
            JSON.stringify({
              ...paymentModalData.bookingSnapshot,
              paymentStatus: 'PAID',
              status: 'CONFIRMED',
            })
          );
        }
      } catch {}
      showToast(`Payment verified! Dispatching ${paymentModalData.trackingNumber} to nearby drivers.`);
      router.push(`/tracking/${paymentModalData.deliveryId}`);
    } catch {
      setErrorMsg('Payment verification error.');
    } finally {
      setConfirmingPay(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 space-y-6">
      {/* Header Banner */}
      <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-white via-[#F5F7FA] to-[#EEF2F7] dark:from-[#101D32] dark:via-[#16192a] dark:to-[#17263B] border border-[#FF9800]/30 text-slate-900 dark:text-white flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] text-[10px] font-black uppercase tracking-wider">
              PORTEX Cargo Engine
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-teal-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
              {routeSource === 'OLA_MAPS' ? 'Live Ola Maps Distance' : 'Geodesic Distance'}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            Book Mini Trucks, 3-Wheelers &amp; Express 2-Wheelers On-Demand
          </h1>
          <p className="text-xs text-slate-600 dark:text-zinc-400">
            Dynamic route distance, multi-stop stops, instant driver matching, SHA-256 OTP handovers &amp; live GPS tracking.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/tracking"
            className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 hover:bg-[#EEF2F7] dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs font-bold flex items-center gap-1.5"
          >
            <Navigation className="w-3.5 h-3.5 text-[#F57C00] dark:text-[#FF9800]" />
            <span>My Deliveries</span>
          </Link>
          <Link
            href="/maps"
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] text-xs font-black flex items-center gap-1.5"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Explore Ola Maps</span>
          </Link>
        </div>
      </div>

      {!isLoggedIn && (
        <div className="p-4 rounded-2xl bg-[#FF9800]/10 border border-[#FF9800]/30 flex items-center justify-between gap-3 text-xs">
          <span className="text-sky-200 font-semibold">
            Sign in to confirm bookings, save addresses, and receive pickup/delivery OTPs.
          </span>
          <Link
            href="/login?next=/deliver"
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black shrink-0"
          >
            Sign In
          </Link>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleCreateBooking} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Locations, Stops, Cargo, Vehicle Selection */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. PORTER-STYLE COMPACT ROUTE CARD + EXPANDABLE LOCATION EDITOR */}
          <div className="p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 space-y-4 shadow-xl">
            <div className="rounded-2xl bg-slate-50 dark:bg-zinc-900/90 border border-slate-200 dark:border-zinc-800 overflow-hidden">
              <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-3">
                  {/* Pickup Summary Row */}
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <ArrowUp className="w-3 h-3 stroke-[3]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {pickup.contactName || 'Sender'} &bull; {pickup.contactPhone || '+91 —'}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-zinc-400 truncate mt-0.5">
                        {pickup.address}
                      </p>
                    </div>
                  </div>

                  {/* Intermediate Stops Count Hint */}
                  {waypoints.length > 0 && (
                    <div className="pl-7 text-[11px] font-bold text-[#F57C00] dark:text-[#FF9800]">
                      + {waypoints.length} intermediate stop{waypoints.length > 1 ? 's' : ''} added
                    </div>
                  )}

                  {/* Drop Summary Row */}
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <ArrowDown className="w-3 h-3 stroke-[3]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {drop.contactName || 'Receiver'} &bull; {drop.contactPhone || '+91 —'}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-zinc-400 truncate mt-0.5">
                        {drop.address}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Swap Pickup/Drop Button */}
                <button
                  type="button"
                  onClick={handleSwapLocations}
                  title="Swap Pickup and Drop locations"
                  className="w-9 h-9 rounded-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-zinc-700 flex items-center justify-center shrink-0 shadow-xs cursor-pointer transition-colors"
                >
                  <ArrowUpDown className="w-4 h-4" />
                </button>
              </div>

              {/* Action Strip: + Add Stop | Edit Locations */}
              <div className="grid grid-cols-2 border-t border-slate-200 dark:border-zinc-800 divide-x divide-slate-200 dark:divide-zinc-800 bg-white/80 dark:bg-zinc-950/60">
                <button
                  type="button"
                  onClick={() => {
                    setWaypoints(prev => [
                      ...prev,
                      { id: `wp-${Date.now()}`, address: '', lat: pickup.lat, lng: pickup.lng },
                    ]);
                    setShowLocationEditor(true);
                  }}
                  className="py-2.5 px-3 text-xs font-extrabold text-blue-700 dark:text-sky-400 hover:bg-blue-50/70 dark:hover:bg-zinc-900 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Stop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowLocationEditor(prev => !prev)}
                  className="py-2.5 px-3 text-xs font-extrabold text-blue-700 dark:text-sky-400 hover:bg-blue-50/70 dark:hover:bg-zinc-900 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{showLocationEditor ? 'Done Editing' : 'Edit Locations'}</span>
                </button>
              </div>
            </div>

            {showLocationEditor && (
              <div className="space-y-4 pt-1 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-teal-600 dark:text-emerald-400" />
                    <span>1. Pickup, Intermediate Stops &amp; Destination</span>
                  </h2>
                </div>

            {savedAddresses.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <span className="text-[10px] font-bold text-slate-600 dark:text-zinc-400 flex items-center gap-1 shrink-0">
                  <Bookmark className="w-3 h-3 text-[#F57C00] dark:text-[#FF9800]" /> Saved:
                </span>
                {savedAddresses.map(addr => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() =>
                      setPickup(p => ({
                        ...p,
                        address: `${addr.line1}, ${addr.city} ${addr.pincode}`,
                        city: addr.city,
                        lat: addr.lat || 26.8467,
                        lng: addr.lng || 80.9462,
                        contactName: addr.contactName || p.contactName,
                        contactPhone: addr.contactPhone || p.contactPhone,
                      }))
                    }
                    className="px-2.5 py-1 rounded-full bg-slate-50 dark:bg-zinc-900 hover:bg-[#EEF2F7] dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-[10px] text-slate-800 dark:text-zinc-200 whitespace-nowrap cursor-pointer"
                  >
                    Set Pickup: {addr.tag}
                  </button>
                ))}
              </div>
            )}

            {/* Pickup Box */}
            <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/25 space-y-2.5 relative">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-black text-teal-600 dark:text-emerald-400 uppercase tracking-wider">
                  Pickup Location *
                </label>
                <button
                  type="button"
                  onClick={() => detectCurrentGpsFor('pickup')}
                  className="text-[11px] font-bold text-teal-700 dark:text-emerald-300 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <LocateFixed className="w-3.5 h-3.5" /> Use Current GPS
                </button>
              </div>

              <input
                type="text"
                required
                value={pickup.address}
                onChange={e => {
                  const val = e.target.value;
                  setPickup(p => ({ ...p, address: val }));
                  handlePlaceSearch('pickup', val);
                }}
                placeholder="Search pickup street, hub, landmark..."
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#FF9800] dark:focus:border-emerald-400"
              />

              {activeSearchSlot === 'pickup' && (searchingPlace || suggestions.length > 0) && (
                <div className="absolute left-3 right-3 top-24 z-30 rounded-2xl bg-white dark:bg-[#151828] border border-slate-200 dark:border-zinc-700 shadow-2xl max-h-52 overflow-y-auto divide-y divide-[#FF9800]/30 dark:divide-zinc-800">
                  {searchingPlace && (
                    <div className="p-2.5 text-[11px] text-slate-600 dark:text-zinc-400 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching Ola Maps...
                    </div>
                  )}
                  {suggestions.map(s => (
                    <button
                      key={s.placeId}
                      type="button"
                      onClick={() => handleSelectSuggestion('pickup', s)}
                      className="w-full px-3 py-2 text-left hover:bg-[#EEF2F7] dark:hover:bg-zinc-800 text-xs text-slate-900 dark:text-white cursor-pointer"
                    >
                      <div className="font-bold truncate">{s.name}</div>
                      <div className="text-[10px] text-slate-600 dark:text-zinc-400 truncate">{s.address}</div>
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-slate-600 dark:text-zinc-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    required
                    value={pickup.contactName}
                    onChange={e => setPickup(p => ({ ...p, contactName: e.target.value }))}
                    placeholder="Sender Name"
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black/50 border border-slate-200 dark:border-zinc-800 text-xs text-white"
                  />
                </div>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-600 dark:text-zinc-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    required
                    value={pickup.contactPhone}
                    onChange={e => setPickup(p => ({ ...p, contactPhone: e.target.value }))}
                    placeholder="Sender Phone"
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black/50 border border-slate-200 dark:border-zinc-800 text-xs text-white"
                  />
                </div>
              </div>
            </div>

            {/* Intermediate Waypoints */}
            {waypoints.map((wp, idx) => (
              <div key={wp.id} className="p-3 rounded-2xl bg-slate-50/70 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-700 space-y-2 relative">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase text-[#F57C00] dark:text-[#FFB52E]">
                    Intermediate Stop #{idx + 1}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveWaypoint(idx, -1)}
                      className="p-1 rounded bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Move Stop Up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === waypoints.length - 1}
                      onClick={() => moveWaypoint(idx, 1)}
                      className="p-1 rounded bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Move Stop Down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setWaypoints(prev => prev.filter(w => w.id !== wp.id))}
                      className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                      title="Remove Stop"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={wp.address}
                  onChange={e => {
                    const val = e.target.value;
                    setWaypoints(prev => prev.map(w => (w.id === wp.id ? { ...w, address: val } : w)));
                    handlePlaceSearch(wp.id, val);
                  }}
                  placeholder="Search intermediate stop address..."
                  className="w-full px-3 py-2 rounded-xl bg-black/70 border border-slate-200 dark:border-zinc-700 text-xs text-white"
                />
                {activeSearchSlot === wp.id && suggestions.length > 0 && (
                  <div className="absolute left-3 right-3 top-20 z-30 rounded-2xl bg-white dark:bg-[#151828] border border-slate-200 dark:border-zinc-700 shadow-2xl max-h-44 overflow-y-auto divide-y divide-[#FF9800]/30 dark:divide-zinc-800">
                    {suggestions.map(s => (
                      <button
                        key={s.placeId}
                        type="button"
                        onClick={() => handleSelectSuggestion(wp.id, s)}
                        className="w-full px-3 py-2 text-left hover:bg-[#EEF2F7] dark:hover:bg-zinc-800 text-xs text-slate-900 dark:text-white cursor-pointer"
                      >
                        <div className="font-bold truncate">{s.name}</div>
                        <div className="text-[10px] text-slate-600 dark:text-zinc-400 truncate">{s.address}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {/* Destination Box */}
            <div className="p-3.5 rounded-2xl bg-[#FF9800]/5 border border-[#FF9800]/25 space-y-2.5 relative">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-black text-[#F57C00] dark:text-[#FF9800] uppercase tracking-wider">
                  Drop Destination *
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => detectNearbyShopsFor('drop')}
                    className="text-[11px] font-bold text-teal-700 dark:text-emerald-300 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Store className="w-3.5 h-3.5" /> Nearby Shops
                  </button>
                  <button
                    type="button"
                    onClick={() => detectCurrentGpsFor('drop')}
                    className="text-[11px] font-bold text-[#F57C00] dark:text-[#FFB52E] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <LocateFixed className="w-3.5 h-3.5" /> Use GPS
                  </button>
                </div>
              </div>

              <input
                type="text"
                required
                value={drop.address}
                onChange={e => {
                  const val = e.target.value;
                  setDrop(d => ({ ...d, address: val }));
                  handlePlaceSearch('drop', val);
                }}
                placeholder="Search drop location, society, PIN code..."
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#FF9800] dark:focus:border-sky-400"
              />

              {activeSearchSlot === 'drop' && (searchingPlace || suggestions.length > 0) && (
                <div className="absolute left-3 right-3 top-24 z-30 rounded-2xl bg-white dark:bg-[#151828] border border-slate-200 dark:border-zinc-700 shadow-2xl max-h-52 overflow-y-auto divide-y divide-[#FF9800]/30 dark:divide-zinc-800">
                  {searchingPlace && (
                    <div className="p-2.5 text-[11px] text-slate-600 dark:text-zinc-400 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching Ola Maps...
                    </div>
                  )}
                  {suggestions.map(s => (
                    <button
                      key={s.placeId}
                      type="button"
                      onClick={() => handleSelectSuggestion('drop', s)}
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
                  required
                  value={drop.contactName}
                  onChange={e => setDrop(d => ({ ...d, contactName: e.target.value }))}
                  placeholder="Receiver Name"
                  className="w-full px-3 py-1.5 rounded-xl bg-black/50 border border-slate-200 dark:border-zinc-800 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={drop.contactPhone}
                  onChange={e => setDrop(d => ({ ...d, contactPhone: e.target.value }))}
                  placeholder="Receiver Phone"
                  className="w-full px-3 py-1.5 rounded-xl bg-black/50 border border-slate-200 dark:border-zinc-800 text-xs text-white"
                />
              </div>
            </div>
              </div>
            )}
          </div>

          {/* 2. MULTI-PRODUCT CARGO DETAILS, WEIGHT & DIMENSIONS */}
          <div id="cargo-details-section" className="p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Package className="w-4 h-4 text-[#F57C00] dark:text-[#FF9800]" />
                  <span>2. Goods / Cargo Details ({cargoItems.length} product{cargoItems.length > 1 ? 's' : ''})</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Combined Shipment: <strong className="text-[#F57C00] dark:text-[#FF9800] font-mono">{combinedWeightKg} kg</strong> &bull; Bounding Size <strong className="font-mono">{dimensions}</strong> &bull; {totalPackageQty} pkg(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setCargoItems(prev => [
                    ...prev,
                    {
                      id: `item_${Date.now()}`,
                      name: '',
                      category: 'Electronics & Fragile Goods',
                      description: '',
                      weightKg: 5,
                      lengthCm: 30,
                      widthCm: 25,
                      heightCm: 20,
                      quantity: 1,
                      isFragile: false,
                      specialInstructions: '',
                    },
                  ])
                }
                className="px-3 py-1.5 rounded-xl bg-[#EEF2F7] dark:bg-[#17263B]/50 border border-slate-200 dark:border-[#17263B] text-[#F57C00] dark:text-[#FFB52E] text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Another Product
              </button>
            </div>

            <div className="space-y-3">
              {cargoItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-800 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase text-[#F57C00] dark:text-[#FF9800]">
                      Product #{idx + 1}
                    </span>
                    {cargoItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setCargoItems(prev => prev.filter(x => x.id !== item.id))}
                        className="text-rose-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-zinc-400 mb-1">Product / Goods Name *</label>
                      <input
                        type="text"
                        required
                        value={item.name}
                        onChange={e =>
                          setCargoItems(prev => prev.map(x => (x.id === item.id ? { ...x, name: e.target.value } : x)))
                        }
                        placeholder="e.g. Dining Table, Laptop Carton, Auto Parts"
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-zinc-400 mb-1">Goods Category</label>
                      <select
                        value={item.category}
                        onChange={e =>
                          setCargoItems(prev => prev.map(x => (x.id === item.id ? { ...x, category: e.target.value } : x)))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white"
                      >
                        <option>Documents &amp; Small Parcels</option>
                        <option>Electronics &amp; Fragile Goods</option>
                        <option>Furniture &amp; Home Appliances</option>
                        <option>Wholesale &amp; Commercial Trade</option>
                        <option>Hardware &amp; Timber</option>
                        <option>FMCG &amp; Pantry Stock</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-zinc-400 mb-1">Weight/unit (kg) *</label>
                      <input
                        type="number"
                        min={0.5}
                        max={3500}
                        step={0.5}
                        value={item.weightKg}
                        onChange={e =>
                          setCargoItems(prev =>
                            prev.map(x => (x.id === item.id ? { ...x, weightKg: Math.max(0.5, Number(e.target.value) || 0.5) } : x))
                          )
                        }
                        className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-zinc-400 mb-1">Length (cm) *</label>
                      <input
                        type="number"
                        min={1}
                        max={600}
                        value={item.lengthCm}
                        onChange={e =>
                          setCargoItems(prev =>
                            prev.map(x => (x.id === item.id ? { ...x, lengthCm: Math.max(1, Number(e.target.value) || 1) } : x))
                          )
                        }
                        className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-zinc-400 mb-1">Width (cm) *</label>
                      <input
                        type="number"
                        min={1}
                        max={400}
                        value={item.widthCm}
                        onChange={e =>
                          setCargoItems(prev =>
                            prev.map(x => (x.id === item.id ? { ...x, widthCm: Math.max(1, Number(e.target.value) || 1) } : x))
                          )
                        }
                        className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-zinc-400 mb-1">Height (cm) *</label>
                      <input
                        type="number"
                        min={1}
                        max={400}
                        value={item.heightCm}
                        onChange={e =>
                          setCargoItems(prev =>
                            prev.map(x => (x.id === item.id ? { ...x, heightCm: Math.max(1, Number(e.target.value) || 1) } : x))
                          )
                        }
                        className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-zinc-400 mb-1">Packages Qty *</label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={item.quantity}
                        onChange={e =>
                          setCargoItems(prev =>
                            prev.map(x => (x.id === item.id ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x))
                          )
                        }
                        className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={item.description}
                      onChange={e =>
                        setCargoItems(prev => prev.map(x => (x.id === item.id ? { ...x, description: e.target.value } : x)))
                      }
                      placeholder="Product description / contents..."
                      className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white"
                    />
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-2 text-xs font-bold text-[#F57C00] dark:text-[#FFB52E] cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={item.isFragile}
                          onChange={e =>
                            setCargoItems(prev => prev.map(x => (x.id === item.id ? { ...x, isFragile: e.target.checked } : x)))
                          }
                          className="w-4 h-4 accent-[#FF9800]/30"
                        />
                        <span>Fragile</span>
                      </label>
                      <input
                        type="text"
                        value={item.specialInstructions}
                        onChange={e =>
                          setCargoItems(prev =>
                            prev.map(x => (x.id === item.id ? { ...x, specialInstructions: e.target.value } : x))
                          )
                        }
                        placeholder="Special handling instructions..."
                        className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Loading helper, schedule & photo upload */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-800 dark:text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={needLoadingHelper}
                  onChange={e => setNeedLoadingHelper(e.target.checked)}
                  className="w-4 h-4 accent-[#FF9800]/30"
                />
                <span>Include Loading / Unloading Driver Assistance</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setScheduleMode('NOW')}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                    scheduleMode === 'NOW'
                      ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] border-[#FF9800]/50'
                      : 'bg-slate-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-700'
                  }`}
                >
                  Pickup Now
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleMode('LATER')}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1 cursor-pointer ${
                    scheduleMode === 'LATER'
                      ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] border-[#FF9800]/50'
                      : 'bg-slate-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-700'
                  }`}
                >
                  <Calendar className="w-3 h-3" /> Schedule
                </button>
              </div>
            </div>

            {scheduleMode === 'LATER' && (
              <input
                type="datetime-local"
                required
                value={scheduledFor}
                onChange={e => setScheduledFor(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white"
              />
            )}

            <div className="flex items-center gap-3 flex-wrap pt-1">
              <label className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 hover:bg-[#EEF2F7] dark:hover:bg-zinc-800 border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-700 dark:text-zinc-300 font-bold flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-4 h-4 text-[#F57C00] dark:text-[#FF9800]" />
                <span>Upload Parcel Photos ({parcelPhotos.length}/4)</span>
                <input type="file" accept="image/*" multiple onChange={handleParcelPhotoUpload} className="hidden" />
              </label>
              {parcelPhotos.map((src, idx) => (
                <img
                  key={idx}
                  src={src}
                  alt={`Parcel ${idx + 1}`}
                  className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-zinc-700"
                />
              ))}
            </div>
          </div>

          {/* 3. PORTER-STYLE SELECT VEHICLE (TRANSPORT TIERS + CAPACITY MATCHING) */}
          {(() => {
            const dimCallout = (vType: DeliveryVehicleType | string) => {
              const map: Record<string, string> = {
                TWO_WHEELER: '40 CM',
                ELECTRIC_CARGO: '90 KG · 3W',
                THREE_WHEELER_AUTO: '500 KG',
                TATA_ACE_MINI_TRUCK: '7.2 FT',
                PICKUP_8FT: '8 FT',
                TEMPO_CLOSED: '9 FT',
                EICHER_14FT: '14 FT',
              };
              return map[String(vType)] || '';
            };
            const spotlightQuote =
              quotes.find(q => q.vehicle.type === selectedVehicleType) ||
              quotes.find(q => q.isCompatible) ||
              quotes[0];

            return (
              <div className="p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 space-y-4 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Truck className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                    <span>3. Select Vehicle</span>
                    <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                      ({combinedWeightKg} kg &bull; {dimensions})
                    </span>
                  </h2>
                  {quoting && (
                    <span className="text-[11px] text-[#F57C00] dark:text-[#FF9800] animate-pulse">
                      Calculating fares...
                    </span>
                  )}
                </div>

                {noSuitableVehicle && (
                  <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-500 dark:text-rose-300 font-bold">
                    Cargo ({combinedWeightKg} kg, {dimensions}) exceeds maximum configured capacity of all currently available vehicles. Please reduce weight/dimensions or split into multiple shipments.
                  </div>
                )}

                {/* Featured Selected Vehicle Spotlight Card (Matches Porter Select Vehicle UI) */}
                {spotlightQuote && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-b from-[#EEF2F7] via-[#F5F7FA] to-white dark:from-slate-800/90 dark:via-slate-900 dark:to-zinc-900 border-2 border-[#0B1424] dark:border-sky-400 shadow-md space-y-3">
                    <div className="flex items-center justify-center py-1">
                      <VehicleIllustration
                        vehicleType={spotlightQuote.vehicle.type}
                        size="lg"
                        dimensionLabel={dimCallout(spotlightQuote.vehicle.type)}
                      />
                    </div>
                    <div className="flex items-end justify-between gap-3 pt-1">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                            {spotlightQuote.vehicle.name}
                          </span>
                          <span
                            title={`${spotlightQuote.vehicle.dimensionsLabel} • ${spotlightQuote.vehicle.subtitle}`}
                            className="text-slate-500 dark:text-slate-400 cursor-help"
                          >
                            <Info className="w-4 h-4" />
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                          {spotlightQuote.vehicle.maxPayloadKg} kg &bull; {spotlightQuote.pricing.driverArrivalMins} mins
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                          ₹{Math.round(spotlightQuote.pricing.totalAmount)}
                        </div>
                        {(spotlightQuote.pricing.promoDiscount > 0 || spotlightQuote.pricing.membershipDiscount > 0) && (
                          <div className="text-xs text-slate-400 line-through">
                            ₹{Math.round(
                              spotlightQuote.pricing.totalAmount +
                                spotlightQuote.pricing.promoDiscount +
                                spotlightQuote.pricing.membershipDiscount
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Compact Porter-Style Transport Selector List */}
                <div className="divide-y divide-slate-100 dark:divide-zinc-800/80 rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden bg-white dark:bg-zinc-900/60">
                  {quotes.map(q => {
                    const isSelected = q.vehicle.type === selectedVehicleType;
                    const totalSavings =
                      (q.pricing.promoDiscount || 0) + (q.pricing.membershipDiscount || 0);
                    const isNewBadge =
                      q.vehicle.type === 'ELECTRIC_CARGO' || q.vehicle.type === 'EICHER_14FT';

                    return (
                      <button
                        key={q.vehicle.type}
                        type="button"
                        disabled={!q.isCompatible}
                        onClick={() => q.isCompatible && setSelectedVehicleType(q.vehicle.type)}
                        className={`w-full px-3.5 py-3 text-left transition-all flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-[#17263B]/40 cursor-pointer'
                            : !q.isCompatible
                            ? 'opacity-45 cursor-not-allowed'
                            : 'hover:bg-slate-50 dark:hover:bg-zinc-800/60 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <VehicleIllustration vehicleType={q.vehicle.type} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                                {q.vehicle.name}
                              </span>
                              {isNewBadge && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-700 text-white text-[9px] font-black uppercase tracking-wider">
                                  NEW
                                </span>
                              )}
                              {q.isRecommended && q.isCompatible && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[9px] font-black uppercase">
                                  Recommended
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                              {q.isCompatible ? (
                                <>
                                  {q.vehicle.maxPayloadKg} kg &bull; {q.pricing.driverArrivalMins} mins
                                </>
                              ) : (
                                <span className="text-rose-500 font-semibold">{q.compatibilityReason}</span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="flex items-center justify-end gap-1.5">
                            {totalSavings > 0 && (
                              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-600 text-white">
                                <Tag className="w-2.5 h-2.5" />
                              </span>
                            )}
                            <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                              ₹{Math.round(q.pricing.totalAmount)}
                            </span>
                          </div>
                          {totalSavings > 0 && (
                            <span className="text-[11px] text-slate-400 line-through block">
                              ₹{Math.round(q.pricing.totalAmount + totalSavings)}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>

          {/* RIGHT COLUMN: LIVE OLA MAP + PORTER-STYLE REVIEW BOOKING FLOW */}
        <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
          <div className="rounded-3xl overflow-hidden border border-slate-200 dark:border-zinc-800 shadow-xl">
            <LiveMap
              pickupAddress={pickup.address}
              dropAddress={drop.address}
              pickupLat={pickup.lat}
              pickupLng={pickup.lng}
              dropLat={drop.lat}
              dropLng={drop.lng}
              statusStage="BOOKING_CREATED"
              heightClass="h-[220px]"
            />
          </div>

          {/* Review Booking Stack (Coins, Fare Summary, Goods Description, Read Before Booking, Payment + CTA) */}
          <div className="space-y-3.5 text-slate-900 dark:text-white">
            {/* Loyalty Coins Banner */}
            {(() => {
              const userCoins = (currentUser as any)?.loyaltyPoints || 0;
              const eligible = userCoins >= 25;
              const coinsEarned = Math.max(2, Math.round((activeQuote?.pricing.totalAmount || 40) / 20));
              return (
                <div className="rounded-2xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 p-3 shadow-sm space-y-2.5">
                  <div className="px-3 py-2.5 rounded-xl border border-[#FF9800]/40 dark:border-[#17263B] bg-[#FF9800]/10 dark:bg-[#17263B]/20 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-full bg-amber-400/20 text-amber-500 flex items-center justify-center shrink-0">
                        <Coins className="w-4 h-4" />
                      </span>
                      <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                        {eligible ? `Use ${Math.min(userCoins, 50)} Portex Coins` : 'Minimum 25 coins required'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!eligible}
                      onClick={() => {
                        setUseCoins(prev => !prev);
                        showToast(!useCoins ? 'Loyalty coins applied at checkout!' : 'Removed coin redemption.');
                      }}
                      className={`text-xs font-extrabold px-2.5 py-1 rounded-lg ${
                        eligible
                          ? useCoins
                            ? 'bg-[#FF9800] text-[#0B1424] cursor-pointer'
                            : 'text-[#F57C00] dark:text-[#FFB52E] hover:bg-[#EEF2F7] dark:hover:bg-[#101D32] cursor-pointer'
                          : 'text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {useCoins ? 'Applied ✓' : 'Use Coins'}
                    </button>
                  </div>
                  <div className="text-center text-[11px] font-semibold text-slate-600 dark:text-zinc-300 flex items-center justify-center gap-1.5">
                    <span>You&apos;ll get</span>
                    <span className="inline-flex items-center gap-1 font-extrabold text-amber-600 dark:text-amber-400">
                      <Coins className="w-3.5 h-3.5" /> {coinsEarned} coins
                    </span>
                    <span>on this order</span>
                  </div>
                </div>
              );
            })()}

            {/* Fare Summary Card + Promo Code */}
            <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 space-y-3.5 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black">Fare Summary</h3>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Route: <strong className="text-slate-900 dark:text-white">{distanceKm} km</strong> &bull; Est. Time{' '}
                    <strong className="text-teal-600 dark:text-emerald-400">{durationMins} mins</strong>
                  </p>
                </div>
                <ShieldCheck className="w-5 h-5 text-teal-600 dark:text-emerald-400" />
              </div>

              {/* Promo Code Input */}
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
                      placeholder="Promo code (PORTEX50 / ELITE20)"
                      className="w-full pl-8 pr-8 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-mono text-slate-900 dark:text-white"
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
                    className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    Apply
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => applyPromoCode('PORTEX50')}
                    className="px-2 py-0.5 rounded-full bg-[#FF9800]/10 hover:bg-[#FF9800]/20 text-[#F57C00] dark:text-[#FFB52E] border border-[#FF9800]/25 font-semibold cursor-pointer"
                  >
                    PORTEX50 (₹50 off ≥ ₹200)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPromoCode('ELITE20')}
                    className="px-2 py-0.5 rounded-full bg-[#FF9800]/10 hover:bg-[#FF9800]/20 text-[#F57C00] dark:text-[#FFB52E] border border-[#FF9800]/25 font-semibold cursor-pointer"
                  >
                    ELITE20 (20% off 3W/Trucks ≥ ₹300)
                  </button>
                </div>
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

              {activeQuote && (
                <div className="space-y-2.5 text-xs pt-1">
                  <div className="flex justify-between text-slate-600 dark:text-zinc-300">
                    <span>Trip Fare (incl. Toll &amp; GST)</span>
                    <span className="font-semibold">
                      ₹{(
                        activeQuote.pricing.totalAmount +
                        (activeQuote.pricing.promoDiscount || 0) +
                        (activeQuote.pricing.membershipDiscount || 0)
                      ).toFixed(2)}
                    </span>
                  </div>

                  {(activeQuote.pricing.promoDiscount > 0 || activeQuote.pricing.membershipDiscount > 0) && (
                    <div className="flex justify-between text-teal-600 dark:text-emerald-400 font-bold">
                      <span>Discount Savings</span>
                      <span>
                        -₹{(
                          (activeQuote.pricing.promoDiscount || 0) +
                          (activeQuote.pricing.membershipDiscount || 0)
                        ).toFixed(2)}
                      </span>
                    </div>
                  )}

                  <div className="border-t border-dashed border-slate-200 dark:border-zinc-700 pt-2 flex justify-between text-slate-700 dark:text-zinc-200">
                    <span>Net Fare</span>
                    <span className="font-bold">₹{Math.round(activeQuote.pricing.totalAmount)}</span>
                  </div>

                  <div className="border-t border-slate-200 dark:border-zinc-700 pt-2.5 flex justify-between items-baseline">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Amount Payable <span className="font-normal text-slate-500">(rounded)</span>
                    </span>
                    <span className="text-lg font-black text-slate-900 dark:text-white">
                      ₹{Math.round(activeQuote.pricing.totalAmount)}
                    </span>
                  </div>

                  {showFareBreakup && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/90 border border-slate-200 dark:border-zinc-800 space-y-1.5 text-[11px] animate-in fade-in">
                      <div className="flex justify-between text-slate-600 dark:text-zinc-300">
                        <span>Base Fare ({activeQuote.vehicle.name})</span>
                        <span>₹{activeQuote.pricing.baseFare.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600 dark:text-zinc-300">
                        <span>Distance ({distanceKm} km &times; ₹{activeQuote.vehicle.perKmRate}/km)</span>
                        <span>₹{activeQuote.pricing.distanceFare.toFixed(2)}</span>
                      </div>
                      {activeQuote.pricing.weightSurcharge > 0 && (
                        <div className="flex justify-between text-slate-600 dark:text-zinc-300">
                          <span>Weight Surcharge ({combinedWeightKg} kg)</span>
                          <span>₹{activeQuote.pricing.weightSurcharge.toFixed(2)}</span>
                        </div>
                      )}
                      {activeQuote.pricing.loadingCharge > 0 && (
                        <div className="flex justify-between text-slate-600 dark:text-zinc-300">
                          <span>Loading Assistance</span>
                          <span>₹{activeQuote.pricing.loadingCharge.toFixed(2)}</span>
                        </div>
                      )}
                      {activeQuote.pricing.multiStopCharge > 0 && (
                        <div className="flex justify-between text-slate-600 dark:text-zinc-300">
                          <span>Multi-Stop Charge ({waypoints.length} stops)</span>
                          <span>₹{activeQuote.pricing.multiStopCharge.toFixed(2)}</span>
                        </div>
                      )}
                      {activeQuote.pricing.tollCharge > 0 && (
                        <div className="flex justify-between text-slate-600 dark:text-zinc-300">
                          <span>Estimated Tolls</span>
                          <span>₹{activeQuote.pricing.tollCharge.toFixed(2)}</span>
                        </div>
                      )}
                      {activeQuote.pricing.peakSurcharge > 0 && (
                        <div className="flex justify-between text-[#F57C00] dark:text-[#FFB52E]">
                          <span>Zone Demand Surcharge</span>
                          <span>₹{activeQuote.pricing.peakSurcharge.toFixed(2)}</span>
                        </div>
                      )}
                      {activeQuote.pricing.promoDiscount > 0 && (
                        <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                          <span>Promo ({appliedPromoCode})</span>
                          <span>-₹{activeQuote.pricing.promoDiscount.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-600 dark:text-zinc-400 border-t border-slate-200 dark:border-zinc-800 pt-1">
                        <span>GST ({activeQuote.pricing.gstPercent}%)</span>
                        <span>₹{activeQuote.pricing.gstAmount.toFixed(2)}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Goods Description Card (Matches Porter Review Booking) */}
            <div className="rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 overflow-hidden shadow-md">
              <div className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-900 dark:text-white">Goods Description</div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-1 truncate">
                    {packageCategory}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                    {combinedWeightKg.toFixed(1)} Kg &bull; {String(totalPackageQty).padStart(2, '0')} Package{totalPackageQty > 1 ? 's' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    document.getElementById('cargo-details-section')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="text-xs font-extrabold text-blue-700 dark:text-sky-400 flex items-center gap-0.5 shrink-0 cursor-pointer hover:underline"
                >
                  <span>Change</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="px-4 py-2.5 bg-amber-100/80 dark:bg-amber-950/40 border-t border-amber-200/70 dark:border-amber-800/40 flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                  <Ban className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  Do not send restricted items
                </span>
                <button
                  type="button"
                  onClick={() => setShowRestrictedModal(true)}
                  className="font-extrabold text-blue-700 dark:text-sky-400 flex items-center gap-0.5 shrink-0 cursor-pointer hover:underline"
                >
                  <span>View List</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Read before Booking Card */}
            <div className="p-4 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 space-y-2 shadow-sm">
              <div className="text-xs font-black text-slate-900 dark:text-white">Read before Booking</div>
              <ul className="space-y-1 text-[11px] text-slate-600 dark:text-zinc-300 list-disc pl-4">
                <li>Fare includes 25 mins free loading/unloading time.</li>
                <li>₹2.0/min for additional loading/unloading time.</li>
                <li>Fare may change if route or location changes.</li>
                <li>Parking charges to be paid by customer.</li>
              </ul>
            </div>

            {/* Sticky Bottom Payment Choice + Book CTA Card */}
            <div className="p-4 rounded-3xl bg-white dark:bg-[#101D32] border-2 border-[#FF9800]/30 space-y-3.5 shadow-2xl">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <label className="text-[10px] font-bold text-slate-500 dark:text-zinc-400 block mb-1">
                    Choose Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={e => setPaymentMethod(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-extrabold text-slate-900 dark:text-white cursor-pointer"
                  >
                    <option value="RAZORPAY_UPI">Razorpay UPI</option>
                    <option value="CASH_ON_DELIVERY">Cash / Pay on Delivery</option>
                    <option value="RAZORPAY_CARD">Debit / Credit Card</option>
                    <option value="RAZORPAY_NETBANKING">NetBanking</option>
                  </select>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-base font-black text-slate-900 dark:text-white">
                    ₹{activeQuote ? Math.round(activeQuote.pricing.totalAmount) : '...'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFareBreakup(prev => !prev)}
                    className="text-[11px] font-extrabold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {showFareBreakup ? 'Hide Breakup' : 'View Breakup'}
                  </button>
                </div>
              </div>

              {!canBook && (
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs flex items-center justify-between gap-2">
                  <span className="font-semibold">Login required to book a vehicle.</span>
                  <Link
                    href="/login?next=/deliver"
                    className="px-2.5 py-1 rounded-lg bg-amber-500 text-black font-black shrink-0"
                  >
                    Sign In
                  </Link>
                </div>
              )}

              {errorMsg && !paymentModalData && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={Boolean(
                  canBook &&
                    (bookingLoading || quoting || noSuitableVehicle || (activeQuote && !activeQuote.isCompatible))
                )}
                className="w-full py-3.5 rounded-2xl bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-black text-sm shadow-xl shadow-blue-700/25 flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {!canBook ? (
                  <>
                    <span>Sign In to Confirm Booking</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : bookingLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Creating Booking &amp; Dispatching...</span>
                  </>
                ) : (
                  <>
                    <span>Book {activeQuote?.vehicle.name || '2 Wheeler'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Restricted Items Modal */}
      {showRestrictedModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 p-6 space-y-4 text-slate-900 dark:text-white shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Ban className="w-5 h-5 text-rose-600" />
                <h3 className="text-base font-black">Restricted &amp; Prohibited Items</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRestrictedModal(false)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-600 dark:text-zinc-300 list-disc pl-5">
              <li>Flammable liquids, fireworks, explosives, and compressed gas cylinders.</li>
              <li>Illegal narcotics, contraband, firearms, or sharp weapons.</li>
              <li>Cash currency bundles, high-value gold bullion, or bearer bonds.</li>
              <li>Perishable livestock or bio-hazardous medical waste.</li>
            </ul>
            <button
              type="button"
              onClick={() => setShowRestrictedModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] text-xs font-extrabold cursor-pointer"
            >
              Understood
            </button>
          </div>
        </div>
      )}

      {/* Razorpay / Sandbox Payment Verification Modal */}
      {paymentModalData && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl bg-white dark:bg-[#101D32] border-2 border-[#FF9800]/40 p-6 space-y-4 text-slate-900 dark:text-white shadow-2xl relative">
            <button
              type="button"
              aria-label="Close payment modal"
              onClick={() => {
                setPaymentModalData(null);
                setErrorMsg(null);
              }}
              className="absolute top-4 right-4 p-1.5 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-3 pr-8">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 text-teal-600 dark:text-emerald-400 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black">Complete Delivery Payment</h3>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Booking #{paymentModalData.trackingNumber} &bull; Mode: {paymentModalData.providerMode}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-zinc-400">Order Reference</span>
                <span className="font-mono text-[#F57C00] dark:text-[#FFB52E]">{paymentModalData.providerOrderId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-zinc-400">Payable Amount</span>
                <span className="text-base font-black text-slate-900 dark:text-white">₹{paymentModalData.amount.toFixed(2)}</span>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleCompletePayment}
              disabled={confirmingPay}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              {confirmingPay ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Signature &amp; Dispatching Drivers...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Authorize Payment &amp; Dispatch Nearest Driver</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
