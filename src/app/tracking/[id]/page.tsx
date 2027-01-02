'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Truck,
  Phone,
  MessageSquare,
  ShieldCheck,
  CheckCircle2,
  FileText,
  KeyRound,
  ArrowLeft,
  Star,
  RefreshCw,
  AlertTriangle,
  XCircle,
  CreditCard,
  Package,
  UserCheck,
  Navigation,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import LiveMap from '@/components/common/LiveMap';
import InvoiceModal from '@/components/common/InvoiceModal';
import OlaMapsNavigation from '@/components/delivery/OlaMapsNavigation';
import {
  canCustomerCancelDelivery,
  getDeliveryStatusBadgeClasses,
  getDeliveryStatusLabel,
  isTerminalDeliveryStatus,
} from '@/lib/utils/deliveryStatus';

export default function TrackingDetailPage() {
  const params = useParams();
  const router = useRouter();
  const trackingId = params?.id as string;

  const { showToast } = usePortex();

  const [serverDelivery, setServerDelivery] = useState<any>(null);
  const [accessError, setAccessError] = useState<'UNAUTH' | 'FORBIDDEN' | 'NOT_FOUND' | null>(null);
  const [loading, setLoading] = useState(true);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [mapMode, setMapMode] = useState<'ola' | 'classic'>('ola');
  const [ratingVal, setRatingVal] = useState(5);
  const [feedbackText, setFeedbackText] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [retryingDispatch, setRetryingDispatch] = useState(false);

  const loadDelivery = useCallback(async () => {
    try {
      const res = await fetch(`/api/deliveries/${encodeURIComponent(trackingId)}`, { cache: 'no-store' });
      if (res.status === 401) {
        setAccessError('UNAUTH');
        setServerDelivery(null);
        return;
      }
      if (res.status === 403) {
        setAccessError('FORBIDDEN');
        setServerDelivery(null);
        return;
      }
      if (res.status === 404) {
        setAccessError('NOT_FOUND');
        setServerDelivery(null);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.delivery) {
          setAccessError(null);
          setServerDelivery(data.delivery);
        }
      }
    } catch {} finally {
      setLoading(false);
    }
  }, [trackingId]);

  useEffect(() => {
    loadDelivery();
    let sse: EventSource | null = null;
    try {
      sse = new EventSource(`/api/realtime/stream?deliveryId=${encodeURIComponent(trackingId)}`);
      sse.addEventListener('delivery:update', () => loadDelivery());
      sse.addEventListener('driver:location', (e: MessageEvent) => {
        try {
          const evt = JSON.parse(e.data);
          if (evt?.payload) {
            setServerDelivery((prev: any) =>
              prev
                ? {
                    ...prev,
                    driverLat: evt.payload.lat,
                    driverLng: evt.payload.lng,
                    driverHeading: evt.payload.heading,
                    driverSpeedKmph: evt.payload.speedKmph,
                  }
                : prev
            );
          }
        } catch {}
      });
    } catch {}

    const timer = setInterval(loadDelivery, 10000);
    return () => {
      clearInterval(timer);
      sse?.close();
    };
  }, [trackingId, loadDelivery]);

  const booking = serverDelivery;

  if (loading && !booking && !accessError) {
    return (
      <div className="max-w-4xl mx-auto py-16 text-center text-xs text-slate-500">
        Loading delivery status...
      </div>
    );
  }

  if (accessError === 'UNAUTH') {
    return (
      <div className="max-w-4xl mx-auto py-16 text-center space-y-4">
        <h2 className="text-xl font-bold text-[#172033] dark:text-white">Sign in required to view this delivery</h2>
        <p className="text-xs text-slate-500">Tracking details are restricted to the booking customer, assigned driver, or admin.</p>
        <Link href={`/login?next=${encodeURIComponent(`/tracking/${trackingId}`)}`} className="inline-block px-4 py-2 bg-[#0755C9] text-white rounded-xl text-xs font-black">
          Sign In
        </Link>
      </div>
    );
  }

  if (accessError === 'FORBIDDEN') {
    return (
      <div className="max-w-4xl mx-auto py-16 text-center space-y-4">
        <h2 className="text-xl font-bold text-[#172033] dark:text-white">Access Denied</h2>
        <p className="text-xs text-slate-500">You do not have permission to view another account&apos;s delivery booking.</p>
        <Link href="/tracking" className="inline-block px-4 py-2 bg-[#0755C9] text-white rounded-xl text-xs font-black">
          Back to My Deliveries
        </Link>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="max-w-4xl mx-auto py-16 text-center space-y-4">
        <h2 className="text-xl font-bold text-[#172033] dark:text-white">Delivery booking not found</h2>
        <Link href="/deliver" className="px-4 py-2 bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white rounded-xl text-xs font-black">
          Book a Porter Vehicle
        </Link>
      </div>
    );
  }

  const handleRetryExpandedDispatch = async () => {
    setRetryingDispatch(true);
    try {
      const res = await fetch('/api/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'retryDispatch', deliveryId: booking.id, expandRadius: true }),
      });
      const data = await res.json();
      showToast(
        data.offeredCount > 0
          ? `Expanded radius to ${data.radiusKm}km and pinged ${data.offeredCount} drivers!`
          : `Searched within ${data.radiusKm}km. Waiting for drivers to go online.`
      );
      await loadDelivery();
    } catch {
      showToast('Could not retry dispatch.');
    } finally {
      setRetryingDispatch(false);
    }
  };

  const handleCancelBooking = async () => {
    try {
      const res = await fetch('/api/deliveries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: booking.id, action: 'cancel', reason: 'Cancelled by customer' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Cannot cancel booking.');
        return;
      }
      showToast('Ride cancelled successfully.');
      await loadDelivery();
    } catch {
      showToast('Network error while cancelling ride. Please try again.');
    }
  };

  const handleRateDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingRating(true);
    try {
      const res = await fetch('/api/deliveries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: booking.id, action: 'rate', rating: ratingVal, feedback: feedbackText }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('Thanks for rating your driver!');
        await loadDelivery();
      }
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleRaiseDispute = async () => {
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'LOGISTICS',
          subject: `Delivery Support Issue: #${booking.trackingNumber}`,
          message: 'Customer requested assistance / dispute review on this shipment.',
          refCode: booking.trackingNumber,
        }),
      });
      if (res.ok) {
        showToast('Support ticket & dispute log created!');
      }
    } catch {}
  };

  const pickupOtpCode = booking.pickupOtp || booking.pickup?.otp || booking.otps?.pickup?.code;
  const deliveryOtpCode = booking.deliveryOtp || booking.drop?.otp || booking.otps?.delivery?.code;
  const isSearchingDriver =
    !booking.driverName &&
    !isTerminalDeliveryStatus(booking.status) &&
    ['BOOKING_CREATED', 'CONFIRMED', 'SEARCHING_FOR_DRIVER', 'AWAITING_PAYMENT'].includes(booking.status);
  const canCancelBooking = canCustomerCancelDelivery(booking.status);

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-28 space-y-6 overflow-x-clip">
      {/* Top Breadcrumb & Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 pb-4 border-b border-[#E3E8F0] dark:border-slate-800 min-w-0">
        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
          <Link
            href="/tracking"
            className="mt-0.5 sm:mt-0 p-2 rounded-xl bg-[#EEF5FF] dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[#526075] dark:text-slate-300 shrink-0 transition-colors"
            aria-label="Back to deliveries"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-extrabold text-lg sm:text-xl text-[#172033] dark:text-white tracking-tight break-words">
                Trip #{booking.trackingNumber}
              </h1>
              <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold whitespace-nowrap ${getDeliveryStatusBadgeClasses(booking.status)}`}>
                {getDeliveryStatusLabel(booking.status)}
              </span>
              {typeof booking.driverSpeedKmph === 'number' && booking.status === 'IN_TRANSIT' && (
                <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[#0755C9]/15 text-[#0645A5] dark:text-[#4C8DF6] border border-[#0755C9]/30 whitespace-nowrap">
                  Live Speed: {booking.driverSpeedKmph} km/h
                </span>
              )}
            </div>
            <p className="text-xs text-[#526075] dark:text-slate-400 mt-1 break-words">
              {booking.packageType} &bull; {booking.vehicleName} &bull; {booking.distanceKm} km
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => setShowInvoiceModal(true)}
            className="h-9 px-3.5 bg-[#EEF5FF] dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border border-[#E3E8F0] dark:border-slate-700 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Tax Invoice</span>
          </button>

          <button
            type="button"
            onClick={() => router.push('/deliver')}
            className="h-9 px-3.5 bg-gradient-to-r from-[#0755C9] to-[#0645A5] hover:from-[#0645A5] hover:to-[#053887] text-white rounded-xl text-xs font-black cursor-pointer whitespace-nowrap"
          >
            Rebook Similar Trip
          </button>

          <button
            type="button"
            onClick={handleRaiseDispute}
            className="h-9 px-3.5 bg-[#F7F9FC] dark:bg-zinc-900 hover:bg-[#EEF5FF] dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 rounded-xl text-xs font-bold border border-[#E3E8F0] dark:border-zinc-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-[#0645A5] dark:text-[#4C8DF6] shrink-0" />
            <span>Help / Dispute</span>
          </button>

          {canCancelBooking && (
            <button
              type="button"
              onClick={handleCancelBooking}
              className="h-9 px-3.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 rounded-xl text-xs font-black border border-rose-500/40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <XCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Cancel Ride</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
        {/* Left Column: Real Live Map & Driver Card */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4 min-w-0 w-full">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2.5 sm:px-3.5 bg-white dark:bg-[#12213A] rounded-2xl border border-[#E3E8F0] dark:border-slate-800 text-xs font-bold shadow-xs min-w-0">
            <span className="px-1 text-[10px] sm:text-[11px] uppercase tracking-wider text-[#0645A5] dark:text-[#4C8DF6] font-mono break-all sm:break-normal min-w-0">
              Real-Time GPS Feed ({booking.driverLat ? `${Number(booking.driverLat).toFixed(4)}, ${Number(booking.driverLng).toFixed(4)}` : 'Route Mapped'})
            </span>
            <div className="flex items-center gap-1 shrink-0 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setMapMode('ola')}
                className={`px-3 py-1.5 rounded-xl cursor-pointer whitespace-nowrap transition-colors ${
                  mapMode === 'ola'
                    ? 'bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white font-black'
                    : 'text-[#526075] dark:text-zinc-300 hover:bg-[#EEF5FF] dark:hover:bg-slate-800'
                }`}
              >
                Ola Maps Route HUD
              </button>
              <button
                type="button"
                onClick={() => setMapMode('classic')}
                className={`px-3 py-1.5 rounded-xl cursor-pointer whitespace-nowrap transition-colors ${
                  mapMode === 'classic'
                    ? 'bg-[#0755C9] text-white font-black'
                    : 'text-[#526075] dark:text-zinc-300 hover:bg-[#EEF5FF] dark:hover:bg-slate-800'
                }`}
              >
                Live Radar View
              </button>
            </div>
          </div>

          {mapMode === 'ola' ? (
            <OlaMapsNavigation booking={booking} isDriverView={false} />
          ) : (
            <LiveMap
              pickupAddress={booking.pickup.address}
              dropAddress={booking.drop.address}
              pickupLat={booking.pickup.lat}
              pickupLng={booking.pickup.lng}
              dropLat={booking.drop.lat}
              dropLng={booking.drop.lng}
              vehicleType={booking.vehicleType}
              driverName={booking.driverName}
              driverPlate={booking.driverVehicleNo || booking.driverVehiclePlate}
              statusStage={booking.status}
              heightClass="h-[280px] sm:h-[460px]"
            />
          )}

          {isSearchingDriver && booking.status !== 'CANCELLED' ? (
            <div className="p-5 bg-gradient-to-r from-[#1A2D4D] via-[#12213A] to-[#172033] text-white rounded-3xl border border-[#0755C9]/45 shadow-xl space-y-3 min-w-0">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-60" />
                    <div className="relative w-11 h-11 rounded-2xl bg-[#0755C9]/30 text-sky-200 flex items-center justify-center font-black border border-sky-400/30">
                      <Truck className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm text-white">Matching Nearest {booking.vehicleName} Pilot...</h3>
                    <p className="text-xs text-slate-300">
                      Current Dispatch Radius: {booking.dispatchRadiusKm || 10} km &bull; Attempts: {booking.dispatchAttempts || 1}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <button
                    type="button"
                    disabled={retryingDispatch}
                    onClick={handleRetryExpandedDispatch}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] hover:from-[#0645A5] hover:to-[#053887] text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${retryingDispatch ? 'animate-spin' : ''}`} />
                    <span>Expand Search Radius</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelBooking}
                    className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/35 font-bold text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Cancel
                  </button>
                </div>
              </div>
            </div>
          ) : booking.driverName ? (() => {
            const hasLiveCoords =
              typeof booking.driverLat === 'number' && typeof booking.driverLng === 'number';
            const distToPickupKm = hasLiveCoords
              ? (() => {
                  const R = 6371;
                  const toRad = (deg: number) => (deg * Math.PI) / 180;
                  const dLat = toRad(booking.pickup.lat - Number(booking.driverLat));
                  const dLng = toRad(booking.pickup.lng - Number(booking.driverLng));
                  const a =
                    Math.sin(dLat / 2) ** 2 +
                    Math.cos(toRad(Number(booking.driverLat))) *
                      Math.cos(toRad(booking.pickup.lat)) *
                      Math.sin(dLng / 2) ** 2;
                  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
                })()
              : null;
            const pickupEtaMins =
              distToPickupKm !== null ? Math.max(2, Math.round((distToPickupKm / 26) * 60)) : null;

            return (
              <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <img
                      src={booking.driverAvatar || 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=150&q=80'}
                      alt={booking.driverName}
                      className="w-14 h-14 rounded-2xl object-cover border border-[#E3E8F0] dark:border-slate-700"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-base text-[#172033] dark:text-white">{booking.driverName}</h3>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-teal-600 dark:text-emerald-400 font-bold">
                          ★ {booking.driverRating || 4.9}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {booking.driverVehicleModel || booking.vehicleName} ({booking.vehicleName}) &bull;{' '}
                        <strong className="text-slate-800 dark:text-slate-200 font-mono">
                          {booking.driverVehicleNo || booking.driverVehiclePlate || 'Verified Fleet'}
                        </strong>
                      </p>
                      <div className="text-[11px] text-emerald-500 font-medium flex items-center gap-1 mt-1">
                        <ShieldCheck className="w-3.5 h-3.5" /> Admin KYC Approved Pilot Partner
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <a
                      href={`tel:${booking.driverPhone}`}
                      className="flex-1 sm:flex-initial px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Call Driver</span>
                    </a>
                    <Link
                      href={`/chat?deliveryId=${booking.id}`}
                      className="flex-1 sm:flex-initial px-4 py-2.5 bg-[#0755C9] hover:bg-[#0645A5] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Chat Driver</span>
                    </Link>
                    {canCancelBooking && (
                      <button
                        type="button"
                        onClick={handleCancelBooking}
                        className="flex-1 sm:flex-initial px-4 py-2.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 border border-rose-500/30 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancel Ride</span>
                      </button>
                    )}
                  </div>
                </div>

                {hasLiveCoords && distToPickupKm !== null && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800/70">
                      <span className="text-[10px] uppercase text-slate-500 block font-bold">Distance from Pickup</span>
                      <span className="text-sm font-black text-[#0645A5] dark:text-[#4C8DF6] font-mono">
                        {distToPickupKm} km
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800/70">
                      <span className="text-[10px] uppercase text-slate-500 block font-bold">Estimated Arrival</span>
                      <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 font-mono">
                        ~{pickupEtaMins} mins
                      </span>
                    </div>
                    <div className="col-span-2 sm:col-span-1 p-2.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800/70">
                      <span className="text-[10px] uppercase text-slate-500 block font-bold">Live Driver GPS</span>
                      <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">
                        {Number(booking.driverLat).toFixed(4)}, {Number(booking.driverLng).toFixed(4)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })() : null}
        </div>

        {/* Right Column: Customer Security OTPs, Timeline, Proof of Delivery & Rating */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-5 min-w-0 w-full lg:sticky lg:top-20">
          {(pickupOtpCode || deliveryOtpCode) && (
            <div className="p-5 bg-[#EEF5FF] dark:bg-gradient-to-br dark:from-[#12213A] dark:to-[#172033] text-[#172033] dark:text-white rounded-3xl border border-[#C7DCFF] dark:border-[#1A2D4D] shadow-sm space-y-4 min-w-0">
              <div className="flex items-start sm:items-center justify-between gap-2 pb-3 border-b border-[#C7DCFF]/80 dark:border-slate-700/80 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-[#0755C9]/15 dark:bg-[#0755C9]/25 text-[#0645A5] dark:text-sky-300 flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <h4 className="font-extrabold text-sm leading-snug">Customer Handover Security OTPs</h4>
                </div>
                <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/80 dark:bg-slate-800 text-[#526075] dark:text-slate-300 border border-[#C7DCFF] dark:border-slate-700 whitespace-nowrap">
                  Share in person only
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-800/85 border border-emerald-200 dark:border-emerald-500/30 shadow-xs space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-300 uppercase font-extrabold tracking-wide">
                      Pickup OTP
                    </span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                        booking.otps?.pickup?.verifiedAt
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {booking.otps?.pickup?.verifiedAt ? 'Verified' : 'Pending'}
                    </span>
                  </div>
                  <span className="text-2xl sm:text-[26px] font-black tracking-[0.18em] text-emerald-600 dark:text-emerald-400 font-mono block leading-none py-0.5">
                    {pickupOtpCode || '----'}
                  </span>
                  <span className="text-[11px] text-[#526075] dark:text-slate-300 block leading-snug">
                    {booking.otps?.pickup?.verifiedAt ? '✓ Verified at pickup' : 'Share when driver arrives'}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-slate-800/85 border border-[#C7DCFF] dark:border-[#0755C9]/40 shadow-xs space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-[#0645A5] dark:text-sky-300 uppercase font-extrabold tracking-wide">
                      Delivery OTP
                    </span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                        booking.otps?.delivery?.verifiedAt
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-blue-50 dark:bg-slate-700 text-[#0645A5] dark:text-sky-300'
                      }`}
                    >
                      {booking.otps?.delivery?.verifiedAt ? 'Verified' : 'Pending'}
                    </span>
                  </div>
                  <span className="text-2xl sm:text-[26px] font-black tracking-[0.18em] text-[#0755C9] dark:text-sky-400 font-mono block leading-none py-0.5">
                    {deliveryOtpCode || '----'}
                  </span>
                  <span className="text-[11px] text-[#526075] dark:text-slate-300 block leading-snug">
                    {booking.otps?.delivery?.verifiedAt ? '✓ Verified at delivery' : 'Share after inspecting goods'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Trip Milestone Timeline */}
          <div className="p-5 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 shadow-sm space-y-4 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <h4 className="font-extrabold text-sm text-[#172033] dark:text-white">Trip Audit Timeline</h4>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F7F9FC] dark:bg-slate-800 text-[#526075] dark:text-slate-300 border border-[#E3E8F0] dark:border-slate-700">
                {(booking.timeline || []).length} Events
              </span>
            </div>

            <div className="space-y-4 relative before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-0.5 before:bg-[#E3E8F0] dark:before:bg-slate-800">
              {(booking.timeline || []).map((item: any, idx: number) => {
                const labelText = String(item.label || item.title || '').toLowerCase();
                const stageText = String(item.stage || '').toUpperCase();
                const isPayment = labelText.includes('payment') || stageText.includes('PAYMENT');
                const isCancelled = stageText === 'CANCELLED' || labelText.includes('cancelled');
                const isDriverEvt = stageText.includes('DRIVER') || labelText.includes('driver assigned');
                const isPickupEvt = stageText.includes('PICKUP') || stageText === 'ITEM_PICKED_UP';
                const isTransitEvt = stageText === 'IN_TRANSIT' || stageText.includes('DESTINATION');
                const isDeliveredEvt = stageText === 'DELIVERED' || stageText.includes('DELIVERY_OTP');

                const dotMeta = isCancelled
                  ? { cls: 'bg-rose-500 text-white', tag: 'Cancelled', tagCls: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300', Icon: XCircle }
                  : isPayment
                  ? { cls: 'bg-[#0755C9] text-white', tag: 'Payment', tagCls: 'bg-blue-50 dark:bg-blue-950/50 text-[#0645A5] dark:text-sky-300', Icon: CreditCard }
                  : isDeliveredEvt
                  ? { cls: 'bg-emerald-600 text-white', tag: 'Delivery', tagCls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300', Icon: CheckCircle2 }
                  : isTransitEvt
                  ? { cls: 'bg-sky-600 text-white', tag: 'Transit', tagCls: 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300', Icon: Navigation }
                  : isPickupEvt
                  ? { cls: 'bg-amber-500 text-white', tag: 'Pickup', tagCls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300', Icon: Package }
                  : isDriverEvt
                  ? { cls: 'bg-indigo-600 text-white', tag: 'Driver', tagCls: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300', Icon: UserCheck }
                  : { cls: item.completed ? 'bg-emerald-500 text-white' : 'bg-[#EEF5FF] dark:bg-slate-800 text-[#526075] dark:text-slate-400', tag: 'Booking', tagCls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300', Icon: CheckCircle2 };

                const StageIcon = dotMeta.Icon;

                return (
                  <div key={idx} className="relative flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 z-10 ring-4 ring-white dark:ring-slate-900 ${dotMeta.cls}`}
                    >
                      <StageIcon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0 pt-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide ${dotMeta.tagCls}`}>
                          {dotMeta.tag}
                        </span>
                        <span className="text-[11px] text-[#526075] dark:text-slate-400 font-medium">
                          {item.timestamp ? new Date(item.timestamp).toLocaleString() : item.time}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-[#172033] dark:text-white mt-1 leading-snug break-words">
                        {item.label || item.title}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {booking.status === 'DELIVERED' && booking.proofOfDelivery && (
              <div className="p-4 bg-emerald-950/30 border border-emerald-800/50 rounded-2xl space-y-2.5 text-xs">
                <div className="flex items-center gap-2 text-teal-700 dark:text-emerald-300 font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Proof of Delivery Recorded</span>
                </div>
                <p className="text-slate-700 dark:text-slate-300">
                  Receiver: <strong className="text-[#172033] dark:text-white">{booking.proofOfDelivery.receiverName}</strong> &bull;{' '}
                  {booking.proofOfDelivery.packageCondition}
                </p>
                {booking.proofOfDelivery.signatureDataUrl && (
                  <img
                    src={booking.proofOfDelivery.signatureDataUrl}
                    alt="Receiver Signature"
                    className="h-16 rounded-lg bg-black border border-[#E3E8F0] dark:border-zinc-700 p-1"
                  />
                )}
                {booking.proofOfDelivery.deliveryPhotoUrl && (
                  <img
                    src={booking.proofOfDelivery.deliveryPhotoUrl}
                    alt="Delivery Photo"
                    className="h-28 w-full object-cover rounded-xl border border-[#E3E8F0] dark:border-zinc-700"
                  />
                )}
              </div>
            )}

            {booking.status === 'DELIVERED' && !booking.customerRating && (
              <form onSubmit={handleRateDriver} className="p-4 rounded-2xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-800 space-y-2.5 text-xs">
                <label className="font-bold text-[#172033] dark:text-white block">Rate Your Driver Partner</label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map(star => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRatingVal(star)}
                      className="cursor-pointer"
                    >
                      <Star
                        className={`w-5 h-5 ${star <= ratingVal ? 'text-[#0645A5] dark:text-[#4C8DF6] fill-sky-400' : 'text-zinc-600'}`}
                      />
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={feedbackText}
                  onChange={e => setFeedbackText(e.target.value)}
                  placeholder="Optional delivery feedback..."
                  className="w-full px-3 py-2 rounded-xl bg-black border border-[#E3E8F0] dark:border-zinc-700 text-white"
                />
                <button
                  type="submit"
                  disabled={submittingRating}
                  className="w-full py-2 rounded-xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] hover:from-[#0645A5] hover:to-[#053887] text-white font-black cursor-pointer"
                >
                  {submittingRating ? 'Submitting...' : 'Submit Rating'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {showInvoiceModal && <InvoiceModal booking={booking} onClose={() => setShowInvoiceModal(false)} />}
    </div>
  );
}
