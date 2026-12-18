'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Truck,
  Bike,
  Package,
  MapPin,
  Navigation,
  ArrowRight,
  Clock,
  Tag,
  Building2,
  Home,
  Route,
  Sparkles,
  CheckCircle2,
  LocateFixed,
  Headphones,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';

interface ServiceAreaApi {
  id: string;
  city: string;
  state: string;
  centerLat: number;
  centerLng: number;
  peakMultiplier: number;
  isActive: boolean;
  enabledServices?: string[];
}

interface VehicleApi {
  type: string;
  name: string;
  subtitle: string;
  maxPayloadKg: number;
  baseFare: number;
  perKmRate: number;
  etaBaseMinutes: number;
}

interface CouponApi {
  id: string;
  code: string;
  description: string;
  discountType: 'PERCENT' | 'FLAT';
  discountValue: number;
}

const NINE_SERVICES = [
  {
    key: 'TWO_WHEELER',
    title: 'Two-Wheeler Express',
    subtitle: 'Docs, keys & parcels ≤20kg',
    vehicleType: 'TWO_WHEELER',
    href: '/deliver?vehicle=TWO_WHEELER',
    badge: '12 min ETA',
    icon: Bike,
    accent: 'from-sky-600 to-teal-600',
  },
  {
    key: 'THREE_WHEELER',
    title: 'Three-Wheeler Cargo',
    subtitle: 'Open / covered carrier ≤500kg',
    vehicleType: 'THREE_WHEELER_AUTO',
    href: '/deliver?vehicle=THREE_WHEELER_AUTO',
    badge: 'City Favorite',
    icon: Truck,
    accent: 'from-emerald-500 to-teal-600',
  },
  {
    key: 'MINI_TRUCK',
    title: 'Mini Truck Carrier',
    subtitle: 'Bulk cartons & appliances ≤750kg',
    vehicleType: 'TATA_ACE_MINI_TRUCK',
    href: '/deliver?vehicle=TATA_ACE_MINI_TRUCK',
    badge: 'Most Booked',
    icon: Truck,
    accent: 'from-sky-500 to-blue-600',
  },
  {
    key: 'URBAN_CARRIER',
    title: 'Urban Load Carrier',
    subtitle: 'Closed-body city van 750kg+',
    vehicleType: 'TATA_ACE_MINI_TRUCK',
    href: '/deliver?vehicle=TATA_ACE_MINI_TRUCK&cat=Commercial%20Goods',
    badge: 'Weather Safe',
    icon: Package,
    accent: 'from-[#FF9800] to-[#F57C00]',
  },
  {
    key: 'PICKUP_8FT',
    title: 'Pickup 8ft Carrier',
    subtitle: 'Sofas, hardware & pallets 1250kg',
    vehicleType: 'PICKUP_8FT',
    href: '/deliver?vehicle=PICKUP_8FT',
    badge: '8ft Bed',
    icon: Truck,
    accent: 'from-[#FF9800] to-[#FF9800]',
  },
  {
    key: 'HEAVY_COMMERCIAL',
    title: 'Heavy Commercial Fleet',
    subtitle: '14ft container trucks up to 3.5T',
    vehicleType: 'EICHER_14FT',
    href: '/deliver?vehicle=EICHER_14FT',
    badge: '3.5 Ton',
    icon: Truck,
    accent: 'from-zinc-700 to-slate-900',
  },
  {
    key: 'PACKERS_MOVERS',
    title: 'Packers & Home Shifting',
    subtitle: '1BHK–4BHK + loading helpers',
    vehicleType: 'PICKUP_8FT',
    href: '/deliver?vehicle=PICKUP_8FT&helper=1&cat=Household%20Goods',
    badge: 'Door-to-Door',
    icon: Home,
    accent: 'from-rose-500 to-pink-600',
  },
  {
    key: 'INTERCITY_FREIGHT',
    title: 'Intercity Transportation',
    subtitle: 'Scheduled state-to-state freight',
    vehicleType: 'EICHER_14FT',
    href: '/deliver?vehicle=EICHER_14FT&cat=Intercity%20Freight',
    badge: 'Highway GPS',
    icon: Route,
    accent: 'from-cyan-500 to-blue-700',
  },
  {
    key: 'BUSINESS_LOGISTICS',
    title: 'Business Logistics',
    subtitle: 'Bulk CSV, GST credit & API',
    vehicleType: 'TATA_ACE_MINI_TRUCK',
    href: '/business',
    badge: 'B2B Portal',
    icon: Building2,
    accent: 'from-emerald-600 to-green-700',
  },
];

export default function CargoMoveHeroHub() {
  const router = useRouter();
  const { showToast, currentUser } = usePortex();
  const [selectedCity, setSelectedCity] = useState(currentUser?.city || 'Lucknow');

  const [serviceAreas, setServiceAreas] = useState<ServiceAreaApi[]>([]);
  const [vehicles, setVehicles] = useState<VehicleApi[]>([]);
  const [coupons, setCoupons] = useState<CouponApi[]>([]);
  const [recentDeliveries, setRecentDeliveries] = useState<any[]>([]);

  const [pickupText, setPickupText] = useState('Hazratganj Central Hub, Lucknow');
  const [pickupLat, setPickupLat] = useState(26.8467);
  const [pickupLng, setPickupLng] = useState(80.9462);
  const [dropText, setDropText] = useState('E-3/776 Sector-I Aliganj, Lucknow');
  const [dropLat, setDropLat] = useState(26.8854);
  const [dropLng, setDropLng] = useState(80.9452);

  const [pickupSuggestions, setPickupSuggestions] = useState<any[]>([]);
  const [dropSuggestions, setDropSuggestions] = useState<any[]>([]);
  const [searchingTarget, setSearchingTarget] = useState<'pickup' | 'drop' | null>(null);
  const [detectingGps, setDetectingGps] = useState(false);
  const debounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const formContainerRef = React.useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (formContainerRef.current && !formContainerRef.current.contains(e.target as Node)) {
        setPickupSuggestions([]);
        setDropSuggestions([]);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPickupSuggestions([]);
        setDropSuggestions([]);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    fetch('/api/vehicles')
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setServiceAreas(data.serviceAreas || []);
          setVehicles(data.vehicles || []);
          setCoupons(data.coupons || []);
        }
      })
      .catch(() => {});

    fetch('/api/deliveries')
      .then(r => r.json())
      .then(data => {
        if (data.success && Array.isArray(data.deliveries)) {
          setRecentDeliveries(data.deliveries.slice(0, 4));
        }
      })
      .catch(() => {});
  }, [currentUser?.id]);

  const activeCityName = selectedCity || 'Lucknow';
  const matchedArea =
    serviceAreas.find(a => a.city.toLowerCase() === activeCityName.toLowerCase()) ||
    serviceAreas[0];

  const enabledServiceKeys = matchedArea?.enabledServices?.length
    ? matchedArea.enabledServices
    : NINE_SERVICES.map(s => s.key);

  const visibleServices = NINE_SERVICES.filter(s => enabledServiceKeys.includes(s.key));

  const activeTrip = recentDeliveries.find(
    d =>
      !['DELIVERED', 'CANCELLED', 'DRAFT'].includes(d.status) &&
      (!currentUser || d.customerId === currentUser.id)
  );

  const handleUseCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('Browser geolocation is unavailable.');
      return;
    }
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      async pos => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setPickupLat(lat);
        setPickupLng(lng);
        try {
          const res = await fetch(`/api/olamaps/geocode?lat=${lat}&lng=${lng}`);
          const data = await res.json();
          const label =
            data?.result?.formattedAddress ||
            data?.results?.[0]?.formattedAddress ||
            `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
          setPickupText(label);
          showToast('Live GPS pickup detected via Ola Maps');
        } catch {
          setPickupText(`GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
        } finally {
          setDetectingGps(false);
        }
      },
      err => {
        setDetectingGps(false);
        showToast(err.message || 'Location permission declined');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const searchSuggestions = (query: string, target: 'pickup' | 'drop') => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      target === 'pickup' ? setPickupSuggestions([]) : setDropSuggestions([]);
      setSearchingTarget(null);
      return;
    }

    setSearchingTarget(target);
    debounceTimerRef.current = setTimeout(async () => {
      try {
        const refLat = target === 'pickup' ? pickupLat : dropLat;
        const refLng = target === 'pickup' ? pickupLng : dropLng;
        const res = await fetch(
          `/api/olamaps/places/autocomplete?input=${encodeURIComponent(trimmed)}&lat=${refLat}&lng=${refLng}`
        );
        const data = await res.json();
        const list = Array.isArray(data.predictions) ? data.predictions.slice(0, 6) : [];
        if (target === 'pickup') {
          setPickupSuggestions(list);
          setDropSuggestions([]);
        } else {
          setDropSuggestions(list);
          setPickupSuggestions([]);
        }
      } catch {
        target === 'pickup' ? setPickupSuggestions([]) : setDropSuggestions([]);
      } finally {
        setSearchingTarget(null);
      }
    }, 180);
  };

  const selectSuggestion = async (s: any, target: 'pickup' | 'drop') => {
    const label = s.address && s.name && !s.address.toLowerCase().includes(s.name.toLowerCase())
      ? `${s.name}, ${s.address}`
      : s.address || s.name || s.description || '';
    let lat = typeof s.lat === 'number' ? s.lat : undefined;
    let lng = typeof s.lng === 'number' ? s.lng : undefined;

    if (lat === undefined || lng === undefined) {
      try {
        const geo = await fetch(`/api/olamaps/geocode?address=${encodeURIComponent(label)}`).then(r => r.json());
        if (geo?.success && Array.isArray(geo.results) && geo.results[0]) {
          lat = geo.results[0].lat;
          lng = geo.results[0].lng;
        }
      } catch {}
    }

    if (target === 'pickup') {
      setPickupText(label);
      if (lat !== undefined && lng !== undefined) {
        setPickupLat(lat);
        setPickupLng(lng);
      }
      setPickupSuggestions([]);
    } else {
      setDropText(label);
      if (lat !== undefined && lng !== undefined) {
        setDropLat(lat);
        setDropLng(lng);
      }
      setDropSuggestions([]);
    }
  };

  const handleCitySelect = (city: string) => {
    setSelectedCity(city);
    const area = serviceAreas.find(a => a.city === city);
    if (area) {
      setPickupLat(area.centerLat);
      setPickupLng(area.centerLng);
      setPickupText(`${area.city} Central Hub, ${area.state}`);
      setDropText(`${area.city} Industrial Zone, ${area.state}`);
      setDropLat(area.centerLat + 0.032);
      setDropLng(area.centerLng + 0.025);
    }
  };

  const handleQuickEstimate = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams({
      pickup: pickupText,
      pickupLat: String(pickupLat),
      pickupLng: String(pickupLng),
      drop: dropText,
      dropLat: String(dropLat),
      dropLng: String(dropLng),
      city: activeCityName,
    });
    router.push(`/deliver?${params.toString()}`);
  };

  return (
    <section
      id="pillar-cargomove"
      className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-white via-sky-50/55 to-teal-50/65 dark:from-[#111520] dark:via-[#121c2a] dark:to-[#0e1d24] text-zinc-900 dark:text-zinc-100 border border-sky-200/80 dark:border-sky-900/45 shadow-xs p-5 sm:p-8 space-y-6 transition-colors"
    >
      {/* Top PORTEX Cargo Header + City Selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-sky-100 dark:border-sky-900/40 pb-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gradient-to-r from-sky-500/10 to-teal-500/10 border border-sky-200/80 dark:border-sky-500/25 text-sky-700 dark:text-sky-300 text-[11px] font-semibold tracking-wide">
            <Truck className="w-3.5 h-3.5" />
            <span>SECTION 1 &bull; PORTEX CARGO LOGISTICS</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            PORTEX{' '}
            <span className="bg-gradient-to-r from-sky-600 to-teal-600 dark:from-sky-400 dark:to-teal-300 bg-clip-text text-transparent">
              Cargo
            </span>{' '}
            &bull; Fleet &amp; Parcel Dispatch
          </h2>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
            From 20kg bike couriers to 3.5-ton intercity carriers with automatic Ola Maps address suggestions, live GPS tracking, OTP security, and GST invoicing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-white/90 dark:bg-slate-900/90 border border-sky-200/80 dark:border-slate-700 rounded-full px-3 py-2 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <select
              aria-label="Select Operating City"
              value={activeCityName}
              onChange={e => handleCitySelect(e.target.value)}
              className="bg-transparent text-xs font-semibold text-zinc-900 dark:text-white outline-none cursor-pointer"
            >
              {(serviceAreas.length ? serviceAreas : [{ city: 'Lucknow' }, { city: 'Kanpur' }, { city: 'Delhi NCR' }, { city: 'Bengaluru' }]).map(
                area => (
                  <option key={area.city} value={area.city} className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                    {area.city} Fleet Active
                  </option>
                )
              )}
            </select>
          </div>
          <Link
            href="/business"
            className="px-3.5 py-2 rounded-full bg-white/90 dark:bg-slate-900/90 hover:bg-sky-50 dark:hover:bg-slate-800 border border-sky-200/80 dark:border-slate-700 text-slate-800 dark:text-zinc-200 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Building2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Business Desk</span>
          </Link>
          <Link
            href="/help"
            className="px-3 py-2 rounded-full bg-white/90 dark:bg-slate-900/90 hover:bg-sky-50 dark:hover:bg-slate-800 border border-sky-200/80 dark:border-slate-700 text-slate-700 dark:text-zinc-300 text-xs font-semibold flex items-center gap-1.5"
          >
            <Headphones className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Support</span>
          </Link>
        </div>
      </div>

      {/* Inline Pickup + Destination Selector + Active Tracking */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <form
          ref={formContainerRef}
          onSubmit={handleQuickEstimate}
          className="lg:col-span-8 bg-gradient-to-b from-white/95 to-sky-50/70 dark:from-slate-900/80 dark:to-slate-950/90 border border-sky-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              Instant Fare &amp; Vehicle Finder
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={detectingGps}
                className="px-2.5 py-1 rounded-full bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                {detectingGps ? <Loader2 className="w-3 h-3 animate-spin" /> : <LocateFixed className="w-3 h-3" />}
                <span>Detect GPS</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDropText('Gomti Nagar Sector 4, Lucknow');
                  setDropLat(26.8351);
                  setDropLng(81.0085);
                }}
                className="px-2.5 py-1 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white text-[11px] font-semibold cursor-pointer"
              >
                Gomti Nagar
              </button>
              <button
                type="button"
                onClick={() => {
                  setDropText('Amausi Transport Hub, Lucknow');
                  setDropLat(26.7606);
                  setDropLng(80.8893);
                }}
                className="px-2.5 py-1 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white text-[11px] font-semibold cursor-pointer"
              >
                Amausi Hub
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 relative">
            <div className="relative">
              <label className="block text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400 mb-1">
                Pickup Location (Auto-Suggests as you type)
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={pickupText}
                  autoComplete="off"
                  onFocus={() => {
                    if (pickupText.trim().length >= 2) searchSuggestions(pickupText, 'pickup');
                  }}
                  onChange={e => {
                    setPickupText(e.target.value);
                    searchSuggestions(e.target.value, 'pickup');
                  }}
                  placeholder="Type pickup area, street, landmark..."
                  className="w-full pl-3.5 pr-9 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 focus:border-zinc-500 text-xs text-zinc-900 dark:text-white outline-none"
                />
                {pickupText && (
                  <button
                    type="button"
                    aria-label="Clear pickup"
                    onClick={() => {
                      setPickupText('');
                      setPickupSuggestions([]);
                    }}
                    className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {(searchingTarget === 'pickup' || pickupSuggestions.length > 0) && (
                <div className="absolute z-40 mt-1.5 w-full bg-white dark:bg-[#141417] border border-zinc-300 dark:border-zinc-700 rounded-xl shadow-xl overflow-hidden max-h-64 overflow-y-auto">
                  {searchingTarget === 'pickup' && (
                    <div className="px-3 py-2.5 text-xs text-zinc-600 dark:text-zinc-300 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Searching Ola Maps locations...</span>
                    </div>
                  )}
                  {pickupSuggestions.map((s, idx) => (
                    <button
                      type="button"
                      key={s.placeId || idx}
                      onClick={() => selectSuggestion(s, 'pickup')}
                      className="w-full text-left px-3 py-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 border-b border-zinc-100 dark:border-zinc-800 last:border-0 flex items-start gap-2.5 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-400 mt-0.5 flex-shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">{s.name || s.address}</div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {s.address || s.secondaryText}
                          {typeof s.distanceMeters === 'number' && ` • ${(s.distanceMeters / 1000).toFixed(1)} km`}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <label className="block text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400 mb-1">
                Drop Destination (Auto-Suggests as you type)
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={dropText}
                  autoComplete="off"
                  onFocus={() => {
                    if (dropText.trim().length >= 2) searchSuggestions(dropText, 'drop');
                  }}
                  onChange={e => {
                    setDropText(e.target.value);
                    searchSuggestions(e.target.value, 'drop');
                  }}
                  placeholder="Type drop market, flat, hub..."
                  className="w-full pl-3.5 pr-9 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 focus:border-zinc-500 text-xs text-zinc-900 dark:text-white outline-none"
                />
                {dropText && (
                  <button
                    type="button"
                    aria-label="Clear drop destination"
                    onClick={() => {
                      setDropText('');
                      setDropSuggestions([]);
                    }}
                    className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {(searchingTarget === 'drop' || dropSuggestions.length > 0) && (
                <div className="absolute z-40 mt-1.5 w-full bg-white dark:bg-[#141417] border border-zinc-300 dark:border-zinc-700 rounded-xl shadow-xl overflow-hidden max-h-64 overflow-y-auto">
                  {searchingTarget === 'drop' && (
                    <div className="px-3 py-2.5 text-xs text-zinc-600 dark:text-zinc-300 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Searching Ola Maps locations...</span>
                    </div>
                  )}
                  {dropSuggestions.map((s, idx) => (
                    <button
                      type="button"
                      key={s.placeId || idx}
                      onClick={() => selectSuggestion(s, 'drop')}
                      className="w-full text-left px-3 py-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 border-b border-zinc-100 dark:border-zinc-800 last:border-0 flex items-start gap-2.5 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-400 mt-0.5 flex-shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">{s.name || s.address}</div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {s.address || s.secondaryText}
                          {typeof s.distanceMeters === 'number' && ` • ${(s.distanceMeters / 1000).toFixed(1)} km`}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {coupons.slice(0, 2).map(c => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => showToast(`Use coupon "${c.code}" on booking checkout: ${c.description}`)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-[11px] font-semibold cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <Tag className="w-3 h-3" />
                  <span>{c.code}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/maps"
                className="px-3.5 py-2.5 rounded-full bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-semibold flex items-center gap-1.5"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Ola Maps Explorer</span>
              </Link>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-full bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-semibold text-xs sm:text-sm flex items-center gap-1.5 shadow-md shadow-sky-500/20 cursor-pointer transition-all"
              >
                <span>Check Live Fare &amp; Book</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>

        {/* Active Delivery / Recent Bookings Summary Card */}
        <div className="lg:col-span-4 bg-gradient-to-b from-white/95 to-teal-50/60 dark:from-slate-900/80 dark:to-slate-950/90 border border-sky-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          {activeTrip ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-900 dark:text-white uppercase">
                  <span className="w-2 h-2 rounded-full bg-zinc-900 dark:bg-white animate-pulse" />
                  Active Shipment
                </span>
                <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">#{activeTrip.trackingNumber}</span>
              </div>
              <div className="text-sm font-bold text-zinc-900 dark:text-white">{activeTrip.vehicleName}</div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400 space-y-1">
                <div className="truncate">From: {activeTrip.pickup?.address}</div>
                <div className="truncate">To: {activeTrip.drop?.address}</div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{activeTrip.status.replace(/_/g, ' ')}</span>
                <Link
                  href={`/tracking/${activeTrip.id}`}
                  className="px-3 py-1.5 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-black text-xs font-semibold"
                >
                  Track Live &rarr;
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-zinc-700 dark:text-zinc-300">Recent Fleet Activity</span>
                <Link href="/dashboard" className="text-[11px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white underline">
                  History
                </Link>
              </div>
              {recentDeliveries.slice(0, 2).map(d => (
                <Link
                  key={d.id}
                  href={`/tracking/${d.id}`}
                  className="block p-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 transition"
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-zinc-900 dark:text-white truncate">{d.vehicleName}</span>
                    <span className="text-zinc-900 dark:text-white">₹{d.pricing?.totalAmount}</span>
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">{d.drop?.address}</div>
                </Link>
              ))}
              {recentDeliveries.length === 0 && (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Real-time GPS tracking, verified driver KYC, and digital Proof of Delivery included on every ride.
                </p>
              )}
            </div>
          )}

          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
            <span className="flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              OTP Handover Security
            </span>
            <span>{vehicles.length || 6} Fleet Classes</span>
          </div>
        </div>
      </div>

      {/* 9 Service Categories Grid (Filtered by Active City Service Area) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white">
              Delivery &amp; Transport Services in {activeCityName}
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Showing {visibleServices.length} enabled logistics categories for {activeCityName}
            </p>
          </div>
          <Link href="/deliver" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:underline flex items-center gap-1">
            <span>Compare All Fares</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleServices.map(service => {
            const Icon = service.icon;
            const liveRate = vehicles.find(v => v.type === service.vehicleType);
            return (
              <Link
                key={service.key}
                href={service.href}
                className="group p-3.5 rounded-2xl bg-gradient-to-b from-white to-sky-50/70 dark:from-slate-900/90 dark:to-[#111c26] hover:border-sky-400/70 border border-sky-100/90 dark:border-slate-800 hover:shadow-md hover:shadow-sky-500/10 transition-all flex items-center gap-3.5"
              >
                <div
                  className="w-11 h-11 rounded-xl bg-gradient-to-br from-sky-500/15 to-teal-500/15 dark:from-sky-500/20 dark:to-teal-500/20 border border-sky-200/60 dark:border-sky-700/40 text-sky-700 dark:text-sky-300 flex items-center justify-center flex-shrink-0 group-hover:from-sky-600 group-hover:to-teal-600 group-hover:text-white group-hover:border-transparent transition-all"
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-white truncate">
                      {service.title}
                    </span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 flex-shrink-0">
                      {service.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">{service.subtitle}</p>
                  {liveRate && (
                    <div className="text-[10px] font-semibold text-zinc-700 dark:text-zinc-300 mt-1">
                      Starts ₹{liveRate.baseFare} + ₹{liveRate.perKmRate}/km &bull; Up to {liveRate.maxPayloadKg} kg
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Quick Promotional Enterprise Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0B1424] via-[#101D32] to-[#17263B] border border-[#17263B]/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-white shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-400 to-teal-400 text-slate-950 flex items-center justify-center font-black flex-shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-bold text-white">
              PORTEX Business Fleet &bull; Bulk CSV Dispatch, Recurring Trips &amp; Monthly GST Credit
            </div>
            <div className="text-[11px] text-slate-300">
              Schedule recurring warehouse runs, manage docks &amp; integrate via REST API.
            </div>
          </div>
        </div>
        <Link
          href="/business"
          className="px-4 py-2 rounded-full bg-gradient-to-r from-sky-400 to-teal-400 hover:from-sky-300 hover:to-teal-300 text-slate-950 text-xs font-bold whitespace-nowrap self-start sm:self-auto transition-all"
        >
          Open Business Portal &rarr;
        </Link>
      </div>
    </section>
  );
}
