'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  Truck,
  Power,
  DollarSign,
  TrendingUp,
  Award,
  ShieldCheck,
  MapPin,
  Phone,
  CheckCircle2,
  Navigation,
  FileCheck,
  CreditCard,
  AlertCircle,
  Sparkles,
  ArrowRight,
  Radio,
  KeyRound,
  Package,
  AlertTriangle,
  Camera,
  Info,
  Maximize2,
  MoreHorizontal,
  Clock,
  Wallet,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import { getTabSessionToken } from '@/lib/client/tabSession';
import { compressImageFile } from '@/lib/utils/imageUpload';
import confetti from 'canvas-confetti';
import OlaMapsNavigation from '@/components/delivery/OlaMapsNavigation';
import RealMapCanvas from '@/components/delivery/RealMapCanvas';
import ProofOfDeliveryModal from '@/components/delivery/ProofOfDeliveryModal';
import VehicleIllustration from '@/components/delivery/VehicleIllustration';
import { isVehicleMatched, getVehicleDisplayName } from '@/lib/data/mockData';
import {
  canDriverCancelDelivery,
  getDeliveryStatusLabel,
  isTerminalDeliveryStatus,
} from '@/lib/utils/deliveryStatus';

function buildPreviewCoordinates(job: any): {
  coordinates: [number, number][];
  origin: [number, number];
  destination: [number, number];
} | null {
  const originLat = Number(job?.pickup?.lat);
  const originLng = Number(job?.pickup?.lng);
  const destLat = Number(job?.drop?.lat);
  const destLng = Number(job?.drop?.lng);
  if (
    !Number.isFinite(originLat) ||
    !Number.isFinite(originLng) ||
    !Number.isFinite(destLat) ||
    !Number.isFinite(destLng)
  ) {
    return null;
  }
  const midLng1 = originLng + (destLng - originLng) * 0.33;
  const midLat1 = originLat + (destLat - originLat) * 0.42;
  const midLng2 = originLng + (destLng - originLng) * 0.68;
  const midLat2 = originLat + (destLat - originLat) * 0.62;
  const origin: [number, number] = [originLng, originLat];
  const destination: [number, number] = [destLng, destLat];
  return {
    origin,
    destination,
    coordinates: [origin, [midLng1, midLat1], [midLng2, midLat2], destination],
  };
}

export default function DriverDashboardPage() {
  const {
    isDriverOnline,
    setIsDriverOnline,
    driverEarnings,
    deliveries,
    driverVehicleType,
    setDriverVehicleType,
    incomingJob,
    rejectIncomingJob,
    currentUser,
    userRole,
    setUserRole,
    isLoggedIn,
    showToast,
  } = usePortex();

  const [activeTab, setActiveTab] = useState<'dashboard' | 'trips' | 'history' | 'earnings' | 'vehicle' | 'kyc'>('dashboard');
  const [dashboardQueueTab, setDashboardQueueTab] = useState<'my_vehicle' | 'all_fleet' | 'in_progress' | 'completed'>('my_vehicle');
  const [selectedMapJobId, setSelectedMapJobId] = useState<string | null>(null);
  const [filterMyVehicleOnly, setFilterMyVehicleOnly] = useState<boolean>(true);
  const [serverDriver, setServerDriver] = useState<any>(null);
  const [kycDocs, setKycDocs] = useState<any[]>([]);
  const [dispatchOffers, setDispatchOffers] = useState<any[]>([]);
  const [radarJobs, setRadarJobs] = useState<any[]>([]);
  const [allFleetJobs, setAllFleetJobs] = useState<any[]>([]);
  const [radarLoading, setRadarLoading] = useState<boolean>(false);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [radarLastUpdated, setRadarLastUpdated] = useState<string | null>(null);
  const [togglingDuty, setTogglingDuty] = useState<boolean>(false);
  const [processingJobId, setProcessingJobId] = useState<string | null>(null);
  const inFlightRadarRef = useRef<boolean>(false);
  const hasLoadedWorkspaceRef = useRef<boolean>(false);
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const [fleetDeliveries, setFleetDeliveries] = useState<any[]>([]);
  const [payoutRecords, setPayoutRecords] = useState<any[]>([]);
  const [driverEarningsLedger, setDriverEarningsLedger] = useState<any[]>([]);
  const [withdrawalRequests, setWithdrawalRequests] = useState<any[]>([]);
  const [balanceSummary, setBalanceSummary] = useState<any>(null);
  const [withdrawAmount, setWithdrawAmount] = useState<number>(500);
  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [sosSeverity, setSosSeverity] = useState<'EMERGENCY' | 'BREAKDOWN' | 'ACCIDENT' | 'CUSTOMER_UNREACHABLE'>('BREAKDOWN');
  const [sosNote, setSosNote] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [resAddress, setResAddress] = useState('');
  const [serverDeliveries, setServerDeliveries] = useState<any[]>([]);
  const [podModalOpen, setPodModalOpen] = useState(false);
  const [pendingDropOtp, setPendingDropOtp] = useState('');
  const [liveDriverCoords, setLiveDriverCoords] = useState<[number, number] | null>(null);
  const [dashboardRouteInfo, setDashboardRouteInfo] = useState<{
    jobId: string;
    coordinates: [number, number][];
    origin: [number, number];
    destination: [number, number];
    distanceKm: number;
    etaMins: number;
  } | null>(null);
  const lastDashboardRouteRef = useRef<{ jobId: string; lat: number; lng: number; at: number } | null>(null);

  // Add Vehicle Modal / Form State
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [editingVehId, setEditingVehId] = useState<string | null>(null);
  const [savingVeh, setSavingVeh] = useState(false);
  const [savingKyc, setSavingKyc] = useState(false);
  const [newVehType, setNewVehType] = useState('TWO_WHEELER');
  const [newVehModel, setNewVehModel] = useState('');
  const [newVehReg, setNewVehReg] = useState('');
  const [newVehPayload, setNewVehPayload] = useState(20);
  const [newVehRc, setNewVehRc] = useState('');
  const [newVehIns, setNewVehIns] = useState('');
  const [newVehFit, setNewVehFit] = useState('');
  const [newVehPuc, setNewVehPuc] = useState('');
  const [newVehPhoto, setNewVehPhoto] = useState('');
  const [addingVehicle, setAddingVehicle] = useState(false);

  const loadDriverWorkspace = useCallback(async (options?: { manual?: boolean; force?: boolean; silent?: boolean }) => {
    if (inFlightRadarRef.current && !options?.force) return;
    inFlightRadarRef.current = true;
    const shouldShowLoader = Boolean(options?.manual || !hasLoadedWorkspaceRef.current);
    if (shouldShowLoader) {
      setRadarLoading(true);
    }
    try {
      const [dispRes, delRes, wdRes] = await Promise.all([
        fetch('/api/dispatch', { cache: 'no-store' }),
        fetch('/api/deliveries', { cache: 'no-store' }),
        fetch('/api/driver/withdraw', { cache: 'no-store' }),
      ]);

      const dData = await dispRes.json().catch(() => ({}));
      if (dispRes.ok && dData.success) {
        hasLoadedWorkspaceRef.current = true;
        setRadarError(null);
        setRadarLastUpdated(new Date().toISOString());
        setServerDriver(dData.driver);
        setKycDocs(dData.kycDocuments || []);
        setDispatchOffers(dData.pendingOffers || []);
        const nextRadarJobs = Array.isArray(dData.openRadarJobs) ? dData.openRadarJobs : [];
        const nextAllFleetJobs = Array.isArray(dData.allFleetRadarJobs) ? dData.allFleetRadarJobs : nextRadarJobs;
        setRadarJobs(nextRadarJobs);
        setAllFleetJobs(nextAllFleetJobs);
        setFleetDeliveries(dData.fleetDeliveries || []);
        setPayoutRecords(dData.driverPayouts || []);
        if (Array.isArray(dData.driverEarnings)) setDriverEarningsLedger(dData.driverEarnings);
        if (dData.driver) {
          const onlineNow = Boolean(dData.driver.isOnline && dData.driver.isOnDuty);
          setIsDriverOnline(onlineNow);
          if (dData.driver.residentialAddress) setResAddress(dData.driver.residentialAddress);
          if (dData.driver.vehicleType) {
            setDriverVehicleType(dData.driver.vehicleType, { silent: true });
          }
          if (options?.manual) {
            showToastRef.current(
              onlineNow
                ? `Radar refreshed: ${nextRadarJobs.length} matching request${nextRadarJobs.length === 1 ? '' : 's'} (${nextAllFleetJobs.length} fleet total)`
                : 'Radar synced — you are currently OFFLINE.'
            );
          }
        }
      } else {
        const errMsg = dData?.error || (dispRes.status === 401 ? 'Please sign in with a driver account to access dispatch.' : 'Could not refresh dispatch radar.');
        setRadarError(errMsg);
        if (options?.manual) showToastRef.current(errMsg);
      }
      if (wdRes.ok) {
        const wData = await wdRes.json();
        if (wData.success) {
          setBalanceSummary(wData.balanceSummary || null);
          setWithdrawalRequests(wData.withdrawalRequests || []);
          if (Array.isArray(wData.driverEarnings)) setDriverEarningsLedger(wData.driverEarnings);
        }
      }
      if (delRes.ok) {
        const delData = await delRes.json();
        if (delData.success && Array.isArray(delData.deliveries)) {
          setServerDeliveries(delData.deliveries);
        }
      }
    } catch {
      const errMsg = 'Network error syncing dispatch radar. Please retry.';
      setRadarError(errMsg);
      if (options?.manual) showToastRef.current(errMsg);
    } finally {
      inFlightRadarRef.current = false;
      setRadarLoading(false);
    }
  }, [setIsDriverOnline, setDriverVehicleType]);

  useEffect(() => {
    loadDriverWorkspace();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadDriverWorkspace({ silent: true });
    }, 10000);
    return () => clearInterval(timer);
  }, [loadDriverWorkspace]);

  // Real-time Server-Sent Events subscription so new dispatches and assignments reflect without reload
  useEffect(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
    const token = getTabSessionToken();
    const url = token
      ? `/api/realtime/stream?token=${encodeURIComponent(token)}`
      : '/api/realtime/stream';
    let source: EventSource | null = null;
    try {
      source = new EventSource(url);
      const handleRealtimeEvent = () => {
        loadDriverWorkspace({ silent: true, force: true });
      };
      source.addEventListener('dispatch:offer', handleRealtimeEvent);
      source.addEventListener('delivery:update', handleRealtimeEvent);
      source.addEventListener('driver:duty', handleRealtimeEvent);
    } catch {
      // Fall back to interval polling
    }
    return () => {
      if (source) source.close();
    };
  }, [loadDriverWorkspace]);

  const effectiveDeliveries = serverDeliveries;
  const completedDeliveries = effectiveDeliveries.filter(d => d.status === 'DELIVERED');

  const driverProfile = {
    id: serverDriver?.userId || currentUser.id || 'usr_drv_imran',
    name: serverDriver?.fullName || currentUser.name || 'Mohd. Imran Khan',
    phone: serverDriver?.phone || currentUser.phone || '+91 94150 99999',
    kycStatus: serverDriver?.kycStatus || 'APPROVED',
    vehicleNumber:
      serverDriver?.vehicleRegNumber ||
      (driverVehicleType === 'TWO_WHEELER'
        ? 'UP32 EV 1024'
        : driverVehicleType === 'THREE_WHEELER_AUTO'
        ? 'UP32 AT 8841'
        : 'UP32 EZ 4912'),
    vehicleModel:
      serverDriver?.vehicleModel ||
      (driverVehicleType === 'TWO_WHEELER'
        ? 'Hero Nyx Cargo EV'
        : driverVehicleType === 'THREE_WHEELER_AUTO'
        ? '3-Wheeler Auto (Bajaj Maxima)'
        : 'Tata Ace Gold CNG'),
    vehicleType: serverDriver?.vehicleType || driverVehicleType,
    maxPayloadKg: serverDriver?.maxPayloadKg || 750,
    rating: serverDriver?.rating ?? driverEarnings.rating,
    totalTrips: serverDriver?.totalTrips ?? driverEarnings.completedTrips,
    totalEarnings: serverDriver?.totalEarnings ?? driverEarnings.thisMonth,
    incentivesEarned: serverDriver?.incentivesEarned ?? 2400,
    commissionPaid: serverDriver?.commissionPaid ?? 6025,
    bankAccountNo: serverDriver?.bankAccountNo || '391000249102',
    bankIfsc: serverDriver?.bankIfsc || 'SBIN0004120',
  };

  const isClaimableRadarBooking = (d: any) =>
    ['BOOKING_CREATED', 'CONFIRMED', 'SEARCHING_FOR_DRIVER'].includes(d.status) && !d.driverId;

  const myVehicleRadarJobs = isDriverOnline
    ? radarJobs.filter(d =>
        isClaimableRadarBooking(d) &&
        (typeof d.compatibility?.eligible === 'boolean'
          ? d.compatibility.eligible
          : isVehicleMatched(d.vehicleType, driverVehicleType))
      )
    : [];

  const allFleetRadarJobs = isDriverOnline
    ? allFleetJobs.filter(isClaimableRadarBooking)
    : [];

  const broadcastJobs = filterMyVehicleOnly ? myVehicleRadarJobs : allFleetRadarJobs;

  const activeTrip =
    effectiveDeliveries.find(
      d =>
        d.driverId === driverProfile.id &&
        !isTerminalDeliveryStatus(d.status) &&
        !['DRAFT', 'AWAITING_PAYMENT'].includes(d.status)
    ) || null;

  const effectiveDriverCoords: [number, number] | null =
    liveDriverCoords ??
    (typeof serverDriver?.currentLng === 'number' && typeof serverDriver?.currentLat === 'number'
      ? [serverDriver.currentLng, serverDriver.currentLat]
      : null);

  const selectedDashboardJob =
    (selectedMapJobId &&
      (allFleetRadarJobs.find(j => j.id === selectedMapJobId) ||
        (activeTrip?.id === selectedMapJobId ? activeTrip : null))) ||
    activeTrip ||
    myVehicleRadarJobs[0] ||
    allFleetRadarJobs[0] ||
    fleetDeliveries[0] ||
    null;

  // Live GPS tracking on the Driver Dashboard so distance, route & ETA stay synced as the driver moves
  useEffect(() => {
    if (!isLoggedIn || typeof window === 'undefined' || !('geolocation' in navigator)) return;
    const watchId = navigator.geolocation.watchPosition(
      pos => {
        const { latitude, longitude, heading, speed: gpsSpeed, accuracy } = pos.coords;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
        setLiveDriverCoords([longitude, latitude]);
        if (activeTrip && !['DELIVERED', 'CANCELLED'].includes(activeTrip.status)) {
          const speedKmph =
            typeof gpsSpeed === 'number' && !Number.isNaN(gpsSpeed) ? Math.round(gpsSpeed * 3.6) : 0;
          fetch(`/api/deliveries/${activeTrip.id}/telemetry`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              lat: latitude,
              lng: longitude,
              heading: typeof heading === 'number' && Number.isFinite(heading) ? heading : 0,
              speedKmph,
              accuracyM: Math.round(accuracy),
            }),
          }).catch(() => {});
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [isLoggedIn, activeTrip?.id, activeTrip?.status]);

  // Compute shortest practical route from driver's current location to selected pickup location
  const dashPickupLat = Number(selectedDashboardJob?.pickup?.lat);
  const dashPickupLng = Number(selectedDashboardJob?.pickup?.lng);
  const dashJobId = selectedDashboardJob?.id || '';
  const dashDriverLng = effectiveDriverCoords?.[0] ?? null;
  const dashDriverLat = effectiveDriverCoords?.[1] ?? null;

  useEffect(() => {
    if (
      activeTab !== 'dashboard' ||
      !dashJobId ||
      !Number.isFinite(dashPickupLat) ||
      !Number.isFinite(dashPickupLng) ||
      dashDriverLat === null ||
      dashDriverLng === null
    ) {
      return;
    }

    const last = lastDashboardRouteRef.current;
    const now = Date.now();
    const toRad = (d: number) => (d * Math.PI) / 180;
    const movedKm = last
      ? (() => {
          const dLat = toRad(dashDriverLat - last.lat);
          const dLng = toRad(dashDriverLng - last.lng);
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(last.lat)) * Math.cos(toRad(dashDriverLat)) * Math.sin(dLng / 2) ** 2;
          return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        })()
      : Infinity;

    if (last && last.jobId === dashJobId && movedKm < 0.1 && now - last.at < 12000) {
      return;
    }
    lastDashboardRouteRef.current = { jobId: dashJobId, lat: dashDriverLat, lng: dashDriverLng, at: now };

    let cancelled = false;
    fetch('/api/maps/directions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        originLat: dashDriverLat,
        originLng: dashDriverLng,
        destLat: dashPickupLat,
        destLng: dashPickupLng,
        originAddress: 'Driver Live Location',
        destAddress: selectedDashboardJob?.pickup?.address || 'Pickup Location',
      }),
    })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (cancelled || !data?.success || !Array.isArray(data.coordinates) || data.coordinates.length < 2) return;
        setDashboardRouteInfo({
          jobId: dashJobId,
          coordinates: data.coordinates,
          origin: data.origin || [dashDriverLng, dashDriverLat],
          destination: data.destination || [dashPickupLng, dashPickupLat],
          distanceKm: Number(((Number(data.distanceMeters) || 0) / 1000).toFixed(1)),
          etaMins: Math.max(1, Math.round((Number(data.durationSeconds) || 60) / 60)),
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeTab, dashJobId, dashPickupLat, dashPickupLng, dashDriverLat, dashDriverLng, selectedDashboardJob?.pickup?.address]);

  const handleAcceptJob = async (jobId: string, offerId?: string, switchToVehicleId?: string) => {
    if (processingJobId) return;
    setProcessingJobId(jobId);
    try {
      const res = await fetch('/api/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'respond',
          deliveryId: jobId,
          decision: 'ACCEPT',
          offerId,
          ...(switchToVehicleId ? { vehicleId: switchToVehicleId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        showToast(data.error || 'Booking already taken or unavailable.');
        await loadDriverWorkspace({ silent: true, force: true });
        return;
      }

      if (data.delivery?.vehicleType && switchToVehicleId) {
        setDriverVehicleType(data.delivery.vehicleType, { silent: true });
      }
      setRadarJobs(prev => prev.filter(j => j.id !== jobId));
      setAllFleetJobs(prev => prev.filter(j => j.id !== jobId));
      setDispatchOffers(prev => prev.filter(o => o.deliveryId !== jobId));
      if (data.delivery) {
        setServerDeliveries(prev => {
          const without = prev.filter(d => d.id !== data.delivery.id);
          return [data.delivery, ...without];
        });
      }
      setDashboardQueueTab('in_progress');
      setActiveTab('trips');
      confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
      showToast(data.message || 'Ride accepted! Moved to In Progress.');
      await loadDriverWorkspace({ silent: true, force: true });
    } catch {
      showToast('Network error claiming delivery.');
    } finally {
      setProcessingJobId(null);
    }
  };

  const handleRejectJob = async (jobId: string, offerId?: string) => {
    if (processingJobId) return;
    setProcessingJobId(jobId);
    try {
      const res = await fetch('/api/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'respond', deliveryId: jobId, decision: 'REJECT', offerId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        showToast(data.error || 'Could not decline request.');
        return;
      }
      setRadarJobs(prev => prev.filter(j => j.id !== jobId));
      setAllFleetJobs(prev => prev.filter(j => j.id !== jobId));
      setDispatchOffers(prev => prev.filter(o => o.deliveryId !== jobId));
      showToast(data.message || 'Offer declined. Booking remains open for other eligible drivers.');
      await loadDriverWorkspace({ silent: true, force: true });
    } catch {
      showToast('Network error declining request.');
    } finally {
      setProcessingJobId(null);
    }
  };

  const handleDutyToggle = async () => {
    if (togglingDuty) return;
    const nextOnline = !isDriverOnline;
    setTogglingDuty(true);
    try {
      const res = await fetch('/api/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggleDuty',
          isOnline: nextOnline,
          isOnDuty: nextOnline,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        showToast(data.error || 'Could not update duty status.');
        return;
      }
      setIsDriverOnline(nextOnline);
      if (data.driver) setServerDriver(data.driver);
      if (!nextOnline) {
        setRadarJobs([]);
        setAllFleetJobs([]);
        setDispatchOffers([]);
        setRadarError(null);
      }
      showToast(nextOnline ? 'You are now ONLINE & ON-DUTY for dispatches!' : 'You are now OFFLINE. New offers paused.');
      await loadDriverWorkspace({ silent: true, force: true });
    } catch {
      showToast('Network error toggling duty.');
    } finally {
      setTogglingDuty(false);
    }
  };

  const handleVerifyPickup = async (otp: string): Promise<boolean> => {
    if (!activeTrip) return false;
    try {
      const res = await fetch(`/api/deliveries/${activeTrip.id}/otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpType: 'PICKUP', otp, packageCondition: 'Verified Intact at Pickup' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Invalid Pickup OTP.');
        return false;
      }
      confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
      showToast('Pickup OTP Verified! Ride & live GPS tracking active.');
      await loadDriverWorkspace();
      return true;
    } catch {
      return false;
    }
  };

  const handlePodSubmit = async (podPayload: {
    otp: string;
    receiverName: string;
    packageCondition: string;
    signatureDataUrl?: string;
    deliveryPhotoUrl?: string;
  }): Promise<boolean> => {
    if (!activeTrip) return false;
    try {
      const res = await fetch(`/api/deliveries/${activeTrip.id}/otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          otpType: 'DELIVERY',
          ...podPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Invalid Delivery OTP.');
        return false;
      }
      confetti({ particleCount: 100, spread: 90, origin: { y: 0.6 } });
      showToast('Delivery completed & Proof of Delivery saved!');
      await loadDriverWorkspace();
      return true;
    } catch {
      return false;
    }
  };

  if (!isLoggedIn) {
    return (
      <div className="max-w-md mx-auto my-16 p-8 bg-white dark:bg-[#12213A] rounded-3xl border border-[#E3E8F0] dark:border-[#1A2D4D] shadow-xl text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-[#0755C9]/15 text-[#0755C9] flex items-center justify-center mx-auto">
          <Truck className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-black text-[#172033] dark:text-white">Driver Partner Sign In Required</h2>
        <p className="text-xs text-[#526075] dark:text-slate-300">
          Please sign in with your Driver Partner account to access live dispatches, earnings, and vehicle KYC controls.
        </p>
        <div className="pt-2 flex flex-col gap-2">
          <Link
            href="/login?role=DRIVER&next=/driver"
            className="w-full py-3 bg-[#0755C9] hover:bg-[#0645A5] text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-md shadow-[#0755C9]/20"
          >
            <span>Sign In as Driver Partner</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7">
      <div className="rounded-[28px] bg-[#172033] text-white border border-[#1E314D] shadow-2xl p-4 sm:p-6 space-y-5">
      {/* Pending Admin KYC Approval Guard */}
      {driverProfile.kycStatus !== 'APPROVED' && (
        <div className="p-4 sm:p-5 rounded-3xl bg-rose-500/10 border border-rose-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3 text-rose-200">
            <AlertCircle className="w-6 h-6 text-rose-400 shrink-0" />
            <div>
              <h4 className="font-black text-sm text-rose-300">
                Driver Onboarding Pending Admin Verification ({driverProfile.kycStatus})
              </h4>
              <p className="text-[#B7C2D0] mt-0.5">
                Your Aadhaar, PAN, Driving Licence &amp; RC documents are awaiting Operations Admin review. Dispatch acceptance stays locked until approval.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('kyc')}
            className="px-4 py-2 rounded-full bg-rose-500 text-white font-black shrink-0 cursor-pointer"
          >
            View KYC Status
          </button>
        </div>
      )}

      {/* Role Verification Banner if user is not in DRIVER role */}
      {currentUser.role !== 'DRIVER' && userRole !== 'DRIVER' && (
        <div className="p-4 sm:p-5 rounded-3xl bg-[#0755C9]/10 border border-[#0755C9]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3 text-[#4C8DF6]">
            <div className="p-2.5 rounded-2xl bg-[#0755C9]/20 text-[#0755C9] shrink-0">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-black text-sm text-[#0755C9]">Driver Role Required for Ride Acceptance</h4>
              <p className="text-[#B7C2D0] mt-0.5">
                You are currently viewing as <strong className="text-white uppercase font-mono">{userRole || currentUser.role}</strong>. Delivery orders can only be accepted by accounts logged in as Driver with matching vehicles.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setUserRole('DRIVER');
              showToast('Switched to DRIVER role. You can now accept matching rides.');
            }}
            className="px-5 py-2.5 bg-[#0755C9] hover:bg-[#0645A5] text-white font-black rounded-full text-xs shadow-lg shadow-[#0755C9]/20 shrink-0 cursor-pointer transition-transform hover:scale-105"
          >
            Switch to Driver Role
          </button>
        </div>
      )}

      {/* Top Reference-Style Command Header & Pill Navigation */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-[#1E314D]">
        {/* Left: Driver Identity & Vehicle Switcher */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative shrink-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[#0755C9] to-[#0645A5] flex items-center justify-center text-white font-black text-base shadow-lg shadow-[#0755C9]/25">
              {driverProfile.name
                .split(' ')
                .map((n: string) => n[0])
                .filter(Boolean)
                .slice(0, 2)
                .join('')
                .toUpperCase() || 'IK'}
            </div>
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-[#172033] ${
                isDriverOnline ? 'bg-[#16A36A] animate-pulse' : 'bg-rose-500'
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-black text-white truncate">{driverProfile.name}</h1>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#16A36A]/20 text-[#16A36A] font-bold flex items-center gap-1 border border-[#16A36A]/30">
                <ShieldCheck className="w-3 h-3" /> Verified Pilot
              </span>
            </div>
            <p className="text-[11px] text-[#B7C2D0] truncate">
              <span className="text-[#0755C9] font-bold">{driverProfile.vehicleModel}</span> &bull;{' '}
              <span className="font-mono text-white">{driverProfile.vehicleNumber}</span>
            </p>
          </div>
        </div>

        {/* Center: Pill Navigation Bar (Routey-style top tabs) */}
        <div className="flex items-center gap-1 p-1 rounded-full bg-[#12213A] border border-[#1E314D] overflow-x-auto max-w-full">
          {[
            { id: 'dashboard', label: 'Dashboard' },
            { id: 'trips', label: activeTrip ? 'Active Trip •' : 'Active Trip' },
            { id: 'history', label: `Trips (${completedDeliveries.length})` },
            { id: 'earnings', label: 'Earnings' },
            { id: 'vehicle', label: 'Vehicles' },
            { id: 'kyc', label: 'KYC' },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-[#172033] font-black shadow-sm'
                  : 'text-[#B7C2D0] hover:text-white hover:bg-[#1A2D4D]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Right: Vehicle Pills, Refresh Radar & Duty Switch */}
        <div className="flex flex-wrap items-center gap-2">
          {serverDriver?.vehicles && serverDriver.vehicles.length > 0 && (
            <div className="flex items-center gap-1 p-1 bg-[#12213A] rounded-full border border-[#1E314D]">
              {serverDriver.vehicles.map((veh: any) => {
                const isSelected =
                  (serverDriver.activeVehicleId && veh.id === serverDriver.activeVehicleId) ||
                  (!serverDriver.activeVehicleId && driverVehicleType === veh.vehicleType);
                const isApprovedVeh = veh.kycStatus === 'APPROVED';
                return (
                  <button
                    key={veh.id}
                    type="button"
                    disabled={!isApprovedVeh}
                    onClick={async () => {
                      if (!isApprovedVeh) return;
                      const res = await fetch('/api/dispatch', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'toggleDuty', vehicleId: veh.id }),
                      });
                      const d = await res.json();
                      if (res.ok && d.success) {
                        setDriverVehicleType(veh.vehicleType, { silent: true });
                        showToast(`Active dispatch vehicle switched to ${veh.vehicleModel} (${veh.regNumber})`);
                        await loadDriverWorkspace({ silent: true, force: true });
                      } else {
                        showToast(d.error || 'Could not switch vehicle.');
                      }
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                      isSelected
                        ? 'bg-[#0755C9] text-white font-black cursor-pointer'
                        : !isApprovedVeh
                        ? 'opacity-45 text-rose-400 cursor-not-allowed'
                        : 'text-[#B7C2D0] hover:text-white cursor-pointer'
                    }`}
                    title={isApprovedVeh ? `Switch to ${veh.vehicleModel}` : `Status: ${veh.kycStatus} (Admin approval needed)`}
                  >
                    {veh.vehicleModel.split(' ').slice(0, 2).join(' ')}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            disabled={radarLoading}
            onClick={() => loadDriverWorkspace({ manual: true, force: true })}
            className={`px-3.5 py-2 rounded-full bg-[#12213A] hover:bg-[#1A2D4D] border border-[#1E314D] hover:border-[#0755C9] text-white font-bold text-xs flex items-center gap-1.5 transition-all ${
              radarLoading ? 'opacity-70 cursor-wait' : 'cursor-pointer'
            }`}
            title="Refresh live dispatch radar"
          >
            <Radio className={`w-3.5 h-3.5 text-[#0755C9] ${radarLoading ? 'animate-spin' : 'animate-pulse'}`} />
            <span>{radarLoading ? 'Syncing...' : 'Refresh Radar'}</span>
          </button>

          <button
            type="button"
            disabled={togglingDuty}
            onClick={handleDutyToggle}
            className={`px-4 py-2 rounded-full transition-all shadow-lg flex items-center gap-2 font-black text-xs ${
              togglingDuty ? 'opacity-70 cursor-wait' : 'cursor-pointer'
            } ${
              isDriverOnline
                ? 'bg-[#16A36A] hover:bg-emerald-500 text-[#172033] shadow-[#16A36A]/25'
                : 'bg-[#1A2D4D] hover:bg-[#1E314D] text-[#B7C2D0] border border-[#1E314D]'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{togglingDuty ? 'Updating...' : isDriverOnline ? 'On Duty · Go Offline' : 'Offline · Go Online'}</span>
          </button>
        </div>
      </div>

      {/* POPUP: Incoming Ride Request Notification Banner (When incomingJob triggers live) */}
      {isDriverOnline && incomingJob && (
        (() => {
          const isIncomingMatched = isVehicleMatched(incomingJob.vehicleType as any, driverVehicleType);
          const reqVehicleName = getVehicleDisplayName(incomingJob.vehicleType as any);

          return (
            <div className={`p-5 rounded-3xl border-2 shadow-2xl ${
              isIncomingMatched
                ? 'bg-gradient-to-r from-[#1A2D4D] via-[#12213A] to-[#172033] border-[#0755C9]'
                : 'bg-gradient-to-r from-rose-500/20 via-[#12213A] to-[#172033] border-rose-500/60'
            }`}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-[#0755C9] text-white flex items-center justify-center font-black shrink-0">
                    <Radio className="w-5 h-5 animate-pulse" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs uppercase tracking-wider font-mono font-black text-[#0755C9]">
                        INCOMING REQUEST: {reqVehicleName}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#16A36A] text-[#172033] font-black">
                        ₹{incomingJob.fareAmount} PAYOUT
                      </span>
                    </div>
                    <h3 className="text-sm font-black text-white mt-0.5">{incomingJob.packageType}</h3>
                    <div className="text-xs text-[#B7C2D0] flex items-center gap-3 mt-1 flex-wrap">
                      <span>From: <strong className="text-white">{incomingJob.pickupAddress}</strong></span>
                      <span>To: <strong className="text-white">{incomingJob.dropAddress}</strong></span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {isIncomingMatched && !activeTrip ? (
                    <button
                      type="button"
                      disabled={Boolean(processingJobId)}
                      onClick={() => handleAcceptJob(incomingJob.id)}
                      className="py-2.5 px-5 bg-[#16A36A] hover:bg-emerald-500 disabled:opacity-60 text-[#172033] font-black text-xs rounded-full cursor-pointer"
                    >
                      Accept Ride (₹{incomingJob.fareAmount})
                    </button>
                  ) : (
                    <span className="text-[11px] font-bold text-rose-300 bg-rose-500/15 border border-rose-500/30 px-3 py-1.5 rounded-full">
                      {activeTrip
                        ? 'Complete your active trip first.'
                        : `Requires ${reqVehicleName} (your vehicle: ${getVehicleDisplayName(driverVehicleType)})`}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={rejectIncomingJob}
                    className="py-2.5 px-4 bg-[#1A2D4D] hover:bg-[#1E314D] text-[#B7C2D0] font-bold text-xs rounded-full cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            </div>
          );
        })()
      )}

      {/* MAIN VIEW: ROUTEY-INSPIRED 2-COLUMN BENTO DASHBOARD */}
      {activeTab === 'dashboard' && (() => {
        const availableBal = balanceSummary?.availableBalance ?? Math.max(0, driverProfile.totalEarnings + driverProfile.incentivesEarned - 4250);
        const todayEarn = balanceSummary?.todayEarnings ?? 0;
        const completedCount = balanceSummary?.totalCompletedTrips ?? completedDeliveries.length;
        const inProgressCount = activeTrip ? 1 : 0;
        const openCount = allFleetRadarJobs.length;
        const statusTotal = Math.max(1, openCount + inProgressCount + completedCount);
        const pctOpen = Math.max(12, Math.round((openCount / statusTotal) * 100));
        const pctActive = Math.max(12, Math.round((inProgressCount / statusTotal) * 100));
        const pctDone = Math.max(16, 100 - pctOpen - pctActive);

        const queueJobs =
          dashboardQueueTab === 'my_vehicle'
            ? myVehicleRadarJobs
            : dashboardQueueTab === 'all_fleet'
            ? allFleetRadarJobs
            : [];

        const selectedMapJob = selectedDashboardJob;
        const activeDashRoute =
          selectedMapJob && dashboardRouteInfo?.jobId === selectedMapJob.id
            ? dashboardRouteInfo
            : null;
        const previewCoords = buildPreviewCoordinates(selectedMapJob);
        const mapData = activeDashRoute
          ? {
              coordinates: activeDashRoute.coordinates,
              origin: activeDashRoute.origin,
              destination: activeDashRoute.destination,
            }
          : previewCoords || {
              coordinates: [] as [number, number][],
              origin: undefined as any,
              destination: undefined as any,
            };
        const directPickupDistanceKm =
          effectiveDriverCoords &&
          selectedMapJob?.pickup?.lat &&
          selectedMapJob?.pickup?.lng
            ? (() => {
                const toRad = (d: number) => (d * Math.PI) / 180;
                const dLat = toRad(Number(selectedMapJob.pickup.lat) - effectiveDriverCoords[1]);
                const dLng = toRad(Number(selectedMapJob.pickup.lng) - effectiveDriverCoords[0]);
                const a =
                  Math.sin(dLat / 2) ** 2 +
                  Math.cos(toRad(effectiveDriverCoords[1])) *
                    Math.cos(toRad(Number(selectedMapJob.pickup.lat))) *
                    Math.sin(dLng / 2) ** 2;
                return Number((6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
              })()
            : null;

        return (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5">
            {/* LEFT COLUMN: 2x2 KPI Grid + Status Overview + Earnings Chart + Pro Banner */}
            <div className="xl:col-span-4 flex flex-col gap-4">
              {/* 2x2 Stat Bento Cards (Top-Left Highlighted White Card) */}
              <div className="grid grid-cols-2 gap-3.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('earnings')}
                  className="text-left p-4 sm:p-5 rounded-3xl bg-white text-[#172033] shadow-lg hover:scale-[1.01] transition-transform cursor-pointer flex flex-col justify-between min-h-[124px]"
                >
                  <span className="text-xs font-semibold text-slate-600 leading-snug block">
                    Available Balance
                  </span>
                  <div>
                    <div className="text-2xl sm:text-[26px] font-black tracking-tight text-[#172033]">
                      ₹{availableBal.toLocaleString('en-IN')}
                    </div>
                    <span className="text-[11px] font-bold text-[#16A36A] mt-0.5 block">
                      +₹{todayEarn.toLocaleString('en-IN')} earned today
                    </span>
                  </div>
                </button>

                <div className="p-4 sm:p-5 rounded-3xl bg-[#12213A] border border-[#1E314D] flex flex-col justify-between min-h-[124px]">
                  <span className="text-xs font-medium text-[#B7C2D0] leading-snug block">
                    On-Time Partner Score
                  </span>
                  <div>
                    <div className="text-2xl sm:text-[26px] font-black text-white flex items-baseline gap-1.5">
                      <span>{driverProfile.rating} ★</span>
                    </div>
                    <span className="text-[11px] font-semibold text-[#16A36A] mt-0.5 block">
                      +₹{(balanceSummary?.incentivesEarned ?? driverProfile.incentivesEarned ?? 0).toLocaleString('en-IN')} incentives
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('vehicle')}
                  className="text-left p-4 sm:p-5 rounded-3xl bg-[#12213A] border border-[#1E314D] hover:border-[#0755C9]/50 transition-colors cursor-pointer flex flex-col justify-between min-h-[124px]"
                >
                  <span className="text-xs font-medium text-[#B7C2D0] leading-snug block">
                    Vehicle Capacity
                  </span>
                  <div>
                    <div className="text-2xl sm:text-[26px] font-black text-white">
                      {driverProfile.maxPayloadKg} kg
                    </div>
                    <span className="text-[11px] font-semibold text-[#B7C2D0] mt-0.5 block">
                      {completedCount} completed trips
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setDashboardQueueTab('my_vehicle')}
                  className="text-left p-4 sm:p-5 rounded-3xl bg-[#12213A] border border-[#1E314D] hover:border-[#0755C9]/50 transition-colors cursor-pointer flex flex-col justify-between min-h-[124px]"
                >
                  <span className="text-xs font-medium text-[#B7C2D0] leading-snug block">
                    Live Radar Queue
                  </span>
                  <div>
                    <div className="text-2xl sm:text-[26px] font-black text-[#0755C9]">
                      {myVehicleRadarJobs.length}
                    </div>
                    <span className="text-[11px] font-semibold text-[#16A36A] mt-0.5 block">
                      {allFleetRadarJobs.length} across all fleet
                    </span>
                  </div>
                </button>
              </div>

              {/* Status Overview Card */}
              <div className="p-5 rounded-3xl bg-[#12213A] border border-[#1E314D] space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-white">Status Overview</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className="w-8 h-8 rounded-full bg-[#1A2D4D] hover:bg-[#1E314D] text-[#B7C2D0] flex items-center justify-center cursor-pointer"
                    title="View trip history"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>

                {/* Segmented Pill Bar */}
                <div className="h-7 w-full rounded-xl overflow-hidden flex gap-1 bg-[#172033] p-0.5">
                  <div
                    style={{ width: `${pctOpen}%` }}
                    className="h-full rounded-l-lg bg-[#0755C9] transition-all"
                    title={`Open Radar: ${openCount}`}
                  />
                  <div
                    style={{ width: `${pctActive}%` }}
                    className="h-full bg-[#4C8DF6]/55 transition-all"
                    title={`In Progress: ${inProgressCount}`}
                  />
                  <div
                    style={{ width: `${pctDone}%` }}
                    className="h-full rounded-r-lg bg-[#16A36A] transition-all"
                    title={`Completed: ${completedCount}`}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-[#B7C2D0] flex-wrap">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#0755C9]" />
                    Broadcast ({openCount})
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#4C8DF6]" />
                    Active ({inProgressCount})
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#16A36A]" />
                    Completed ({completedCount})
                  </span>
                </div>
              </div>

              {/* Earnings Performance Dual-Spline Chart Card */}
              <div className="p-5 rounded-3xl bg-[#12213A] border border-[#1E314D] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-white">Earnings Performance</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('earnings')}
                    className="px-3 py-1 rounded-full bg-[#1A2D4D] hover:bg-[#1E314D] border border-[#1E314D] text-[11px] font-semibold text-[#B7C2D0] cursor-pointer"
                  >
                    Ledger &rsaquo;
                  </button>
                </div>

                <div className="relative pt-2">
                  <svg viewBox="0 0 320 115" className="w-full h-28 overflow-visible">
                    <defs>
                      <linearGradient id="driverEarnFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#16A36A" stopOpacity="0.32" />
                        <stop offset="100%" stopColor="#16A36A" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M 8 88 C 52 38, 92 102, 138 72 C 186 42, 232 24, 312 18"
                      fill="none"
                      stroke="#475569"
                      strokeWidth="2"
                      strokeDasharray="4 5"
                    />
                    <path
                      d="M 8 92 C 45 90, 72 62, 118 68 C 165 74, 205 104, 248 64 C 272 42, 294 26, 312 22 L 312 112 L 8 112 Z"
                      fill="url(#driverEarnFill)"
                    />
                    <path
                      d="M 8 92 C 45 90, 72 62, 118 68 C 165 74, 205 104, 248 64 C 272 42, 294 26, 312 22"
                      fill="none"
                      stroke="#16A36A"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    <circle cx="248" cy="64" r="5" fill="#16A36A" stroke="#172033" strokeWidth="2.5" />
                  </svg>

                  <div className="mt-1 p-2.5 rounded-2xl bg-white text-[#172033] flex items-center justify-between text-[11px] font-bold shadow-md">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#16A36A]" />
                      Total Revenue: ₹{(balanceSummary?.totalEarnings ?? driverProfile.totalEarnings).toLocaleString('en-IN')}
                    </span>
                    <span className="flex items-center gap-1.5 text-slate-500">
                      <span className="w-2 h-2 rounded-full bg-[#0755C9]" />
                      Paid: ₹{(balanceSummary?.paidAmount ?? 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom Accent Pilot Pro CTA Card (Mango Orange PORTEX Identity) */}
              <div className="p-5 rounded-3xl bg-gradient-to-br from-[#0755C9] via-[#0645A5] to-[#053887] text-white shadow-lg shadow-[#0755C9]/25 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-[#172033] text-[#0755C9] flex items-center justify-center font-black shadow">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('earnings')}
                    className="px-4 py-2 rounded-full bg-white hover:bg-slate-100 text-[#172033] font-black text-xs flex items-center gap-1.5 shadow cursor-pointer transition-transform hover:scale-105"
                  >
                    <span>Withdraw ₹{availableBal.toLocaleString('en-IN')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div>
                  <h4 className="text-lg font-black tracking-tight text-[#172033]">PORTEX Pilot Pro</h4>
                  <p className="text-xs font-semibold text-[#172033]/85 mt-0.5">
                    0% dispatch lockouts &amp; instant IMPS bank settlement ledger
                  </p>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Live Map Command Canvas + Broadcast Radar & Orders Queue Table */}
            <div className="xl:col-span-8 flex flex-col gap-4">
              {/* Interactive Dark Street Map Command Panel */}
              <div className="rounded-3xl bg-[#12213A] border border-[#1E314D] overflow-hidden relative shadow-xl">
                <RealMapCanvas
                  theme="dark"
                  coordinates={mapData.coordinates}
                  origin={mapData.origin}
                  destination={mapData.destination}
                  pickupLabel={activeDashRoute ? 'DRIVER LOCATION' : selectedMapJob?.pickup?.address?.split(',')[0] || 'Lucknow Hub'}
                  dropLabel={activeDashRoute ? `PICKUP: ${selectedMapJob?.pickup?.address?.split(',')[0] || 'Pickup'}` : selectedMapJob?.drop?.address?.split(',')[0] || 'Drop Point'}
                  liveVehiclePoint={effectiveDriverCoords}
                  userGpsPoint={liveDriverCoords}
                  isRideActive={Boolean(activeTrip || effectiveDriverCoords)}
                  heightClass="h-[340px] sm:h-[385px]"
                >
                  {/* Floating Top-Left Pill (exact signature of reference screenshot) */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="px-4 py-2 rounded-full bg-white text-[#172033] font-black text-xs sm:text-sm shadow-xl flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          isDriverOnline ? 'bg-[#16A36A] animate-pulse' : 'bg-rose-500'
                        }`}
                      />
                      <span>
                        {isDriverOnline
                          ? `Active dispatches: ${allFleetRadarJobs.length}${activeTrip ? ' · 1 Assigned' : ''}`
                          : 'Radar Offline · Duty Paused'}
                      </span>
                    </div>
                    {selectedMapJob && (activeDashRoute || directPickupDistanceKm !== null) && (
                      <div className="px-3.5 py-2 rounded-full bg-[#172033]/90 backdrop-blur border border-emerald-500/40 text-white text-xs font-bold flex items-center gap-2">
                        <span className="font-mono text-emerald-400">
                          {activeDashRoute ? `${activeDashRoute.distanceKm} km route` : `${directPickupDistanceKm} km to pickup`}
                        </span>
                        {activeDashRoute && (
                          <span className="text-[#0755C9] font-mono">
                            ~{activeDashRoute.etaMins} min ETA
                          </span>
                        )}
                      </div>
                    )}
                    {selectedMapJob && (
                      <div className="hidden sm:flex px-3.5 py-2 rounded-full bg-[#172033]/90 backdrop-blur border border-[#1E314D] text-white text-xs font-bold items-center gap-2">
                        <span className="font-mono text-[#0755C9]">#{selectedMapJob.trackingNumber}</span>
                        <span className="text-[#B7C2D0] truncate max-w-[220px]">
                          {selectedMapJob.pickup?.address?.split(',')[0]} &rarr; {selectedMapJob.drop?.address?.split(',')[0]}
                        </span>
                      </div>
                    )}
                  </div>
                </RealMapCanvas>

                {/* Top-Right Map Quick Actions */}
                <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
                  {activeTrip && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('trips')}
                      className="px-3.5 py-2 rounded-full bg-[#0755C9] hover:bg-[#0645A5] text-white font-black text-xs shadow-lg cursor-pointer flex items-center gap-1.5"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Open Trip Terminal</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('trips')}
                    className="w-9 h-9 rounded-full bg-white hover:bg-slate-100 text-[#172033] shadow-lg flex items-center justify-center cursor-pointer"
                    title="Expand active trip & navigation"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Bottom-Right Orders & Broadcast Dispatch Queue Table Panel */}
              <div className="p-5 rounded-3xl bg-[#12213A] border border-[#1E314D] space-y-4 flex-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-lg font-black text-white">Dispatch Radar &amp; Orders</h2>
                      {radarLoading && (
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#1A2D4D] text-[#0755C9] font-bold">
                          Syncing...
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#B7C2D0] mt-0.5">
                      {isDriverOnline
                        ? `Matched to ${driverProfile.vehicleModel}.${radarLastUpdated ? ` Synced ${new Date(radarLastUpdated).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.` : ''}`
                        : 'Go Online above to receive live broadcast ride requests.'}
                    </p>
                  </div>

                  {/* Pill Filter Bar matching Routey's All / Pending / In Progress / Completed */}
                  <div className="flex items-center gap-1 p-1 rounded-full bg-[#172033] border border-[#1E314D] text-xs font-bold overflow-x-auto max-w-full">
                    <button
                      type="button"
                      onClick={() => {
                        setDashboardQueueTab('my_vehicle');
                        setFilterMyVehicleOnly(true);
                      }}
                      className={`px-3.5 py-1.5 rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                        dashboardQueueTab === 'my_vehicle'
                          ? 'bg-white text-[#172033] font-black'
                          : 'text-[#B7C2D0] hover:text-white'
                      }`}
                    >
                      My Vehicle ({myVehicleRadarJobs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDashboardQueueTab('all_fleet');
                        setFilterMyVehicleOnly(false);
                      }}
                      className={`px-3.5 py-1.5 rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                        dashboardQueueTab === 'all_fleet'
                          ? 'bg-white text-[#172033] font-black'
                          : 'text-[#B7C2D0] hover:text-white'
                      }`}
                    >
                      All Fleet ({allFleetRadarJobs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDashboardQueueTab('in_progress')}
                      className={`px-3.5 py-1.5 rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                        dashboardQueueTab === 'in_progress'
                          ? 'bg-white text-[#172033] font-black'
                          : 'text-[#B7C2D0] hover:text-white'
                      }`}
                    >
                      In Progress ({inProgressCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDashboardQueueTab('completed')}
                      className={`px-3.5 py-1.5 rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                        dashboardQueueTab === 'completed'
                          ? 'bg-white text-[#172033] font-black'
                          : 'text-[#B7C2D0] hover:text-white'
                      }`}
                    >
                      Completed ({completedDeliveries.length})
                    </button>
                  </div>
                </div>

                {/* Tabular / Interactive Dispatch Rows */}
                {dashboardQueueTab === 'in_progress' ? (
                  activeTrip && activeTrip.status !== 'DELIVERED' ? (
                    <div className="p-4 rounded-2xl bg-[#172033] border border-[#1E314D] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-[#0755C9]">#{activeTrip.trackingNumber}</span>
                          <span className="px-2.5 py-0.5 rounded-full bg-[#16A36A]/20 text-[#16A36A] font-bold text-[10px]">
                            {activeTrip.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="font-bold text-white text-sm">{activeTrip.packageType}</div>
                        <div className="text-[#B7C2D0]">
                          {activeTrip.pickup?.address} &rarr; {activeTrip.drop?.address}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('trips')}
                        className="px-5 py-2.5 rounded-full bg-[#0755C9] hover:bg-[#0645A5] text-white font-black text-xs shrink-0 cursor-pointer"
                      >
                        Manage OTP &amp; Navigation &rarr;
                      </button>
                    </div>
                  ) : (
                    <div className="p-8 text-center rounded-2xl bg-[#172033] border border-dashed border-[#1E314D] text-xs text-[#B7C2D0]">
                      No trip currently in progress. Accept a matching request from the Radar tab to begin pickup.
                    </div>
                  )
                ) : dashboardQueueTab === 'completed' ? (
                  completedDeliveries.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="text-[#B7C2D0] border-b border-[#1E314D]">
                            <th className="py-2.5 pr-3 font-semibold">Order ID</th>
                            <th className="py-2.5 pr-3 font-semibold">Pickup address</th>
                            <th className="py-2.5 pr-3 font-semibold">Delivery address</th>
                            <th className="py-2.5 pr-3 font-semibold">Payout</th>
                            <th className="py-2.5 font-semibold text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E314D]/60">
                          {completedDeliveries.slice(0, 6).map(del => (
                            <tr key={del.id} className="hover:bg-[#1A2D4D]/50 transition-colors">
                              <td className="py-3 pr-3 font-mono font-bold text-white whitespace-nowrap">
                                #{del.trackingNumber}
                              </td>
                              <td className="py-3 pr-3 text-[#B7C2D0] max-w-[180px] truncate">{del.pickup?.address}</td>
                              <td className="py-3 pr-3 text-[#B7C2D0] max-w-[180px] truncate">{del.drop?.address}</td>
                              <td className="py-3 pr-3 font-black text-[#16A36A] whitespace-nowrap">
                                ₹{Math.round(del.pricing?.driverEarning ?? del.pricing?.totalAmount ?? 0).toLocaleString('en-IN')}
                              </td>
                              <td className="py-3 text-right whitespace-nowrap">
                                <Link
                                  href={`/tracking/${del.trackingNumber}`}
                                  className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-[#0755C9]"
                                >
                                  <span className="w-2 h-2 rounded-full bg-[#16A36A]" />
                                  Completed
                                </Link>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-8 text-center rounded-2xl bg-[#172033] border border-dashed border-[#1E314D] text-xs text-[#B7C2D0]">
                      No completed deliveries recorded yet.
                    </div>
                  )
                ) : radarError ? (
                  <div className="p-6 text-center bg-rose-950/30 rounded-2xl border border-rose-500/30 space-y-3">
                    <AlertCircle className="w-7 h-7 text-rose-400 mx-auto" />
                    <div className="text-xs text-rose-200">{radarError}</div>
                    <button
                      type="button"
                      onClick={() => loadDriverWorkspace({ manual: true, force: true })}
                      className="px-4 py-2 rounded-full bg-[#0755C9] hover:bg-[#0645A5] text-white font-black text-xs cursor-pointer"
                    >
                      Retry Radar Sync
                    </button>
                  </div>
                ) : !isDriverOnline ? (
                  <div className="p-7 text-center bg-[#172033] rounded-2xl border border-dashed border-[#1E314D] space-y-3">
                    <Power className="w-7 h-7 text-[#B7C2D0] mx-auto" />
                    <div>
                      <h4 className="font-bold text-sm text-white">You Are Currently Offline</h4>
                      <p className="text-xs text-[#B7C2D0] mt-0.5">
                        Offline drivers do not receive new broadcast dispatches. Switch Online to resume offers.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={togglingDuty}
                      onClick={handleDutyToggle}
                      className="px-5 py-2 rounded-full bg-[#0755C9] hover:bg-[#0645A5] text-white font-black text-xs cursor-pointer"
                    >
                      {togglingDuty ? 'Going Online...' : 'Go Online Now'}
                    </button>
                  </div>
                ) : radarLoading && queueJobs.length === 0 ? (
                  <div className="p-8 text-center bg-[#172033] rounded-2xl border border-[#1E314D] space-y-2">
                    <Radio className="w-6 h-6 text-[#0755C9] animate-spin mx-auto" />
                    <p className="text-xs text-[#B7C2D0]">
                      Scanning live dispatch queue for {driverProfile.vehicleModel}...
                    </p>
                  </div>
                ) : queueJobs.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="text-[#B7C2D0] border-b border-[#1E314D]">
                          <th className="py-2.5 pr-3 font-semibold">Order ID</th>
                          <th className="py-2.5 pr-3 font-semibold">Pickup address</th>
                          <th className="py-2.5 pr-3 font-semibold">Delivery address</th>
                          <th className="py-2.5 pr-3 font-semibold">Payout</th>
                          <th className="py-2.5 pr-3 font-semibold">Status</th>
                          <th className="py-2.5 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E314D]/60">
                        {queueJobs.map(job => {
                          const reqVehicleName = getVehicleDisplayName(job.vehicleType);
                          const myVehicleLabel = getVehicleDisplayName(driverVehicleType);
                          const matchingApprovedVehicle = (serverDriver?.vehicles || []).find(
                            (v: any) =>
                              v.kycStatus === 'APPROVED' &&
                              v.vehicleType === job.vehicleType &&
                              (Number(v.maxPayloadKg) || 0) >= (Number(job.packageWeightKg) || 0)
                          );
                          const isJobMatched = isVehicleMatched(job.vehicleType, driverVehicleType);
                          const compat = job.compatibility;
                          const isEligibleToAccept =
                            typeof compat?.eligible === 'boolean'
                              ? compat.eligible
                              : Boolean(!activeTrip && (isJobMatched || matchingApprovedVehicle));
                          const needsSwitch =
                            typeof compat?.needsVehicleSwitch === 'boolean'
                              ? compat.needsVehicleSwitch
                              : Boolean(!isJobMatched && matchingApprovedVehicle);
                          const switchVehicleId = compat?.matchingVehicleId || matchingApprovedVehicle?.id;
                          const switchVehicleModel =
                            compat?.matchingVehicleModel || matchingApprovedVehicle?.vehicleModel || '';
                          const incompatibleReason =
                            compat?.reason ||
                            (activeTrip
                              ? 'Complete your active trip first.'
                              : !isJobMatched
                              ? `Requires ${reqVehicleName} (your vehicle: ${myVehicleLabel}).`
                              : 'Vehicle is not eligible for this cargo.');
                          const isClaimable = isClaimableRadarBooking(job);
                          const offerId = dispatchOffers.find(o => o.deliveryId === job.id)?.id;
                          const isBusy = processingJobId === job.id;
                          const isMapSelected = selectedMapJob?.id === job.id;

                          return (
                            <tr
                              key={job.id}
                              onClick={() => setSelectedMapJobId(job.id)}
                              className={`cursor-pointer transition-colors ${
                                isMapSelected ? 'bg-[#1A2D4D]/70' : 'hover:bg-[#1A2D4D]/40'
                              }`}
                            >
                              <td className="py-3 pr-3 whitespace-nowrap">
                                <span className="font-mono font-black text-white block">#{job.trackingNumber}</span>
                                <span className="text-[10px] text-[#B7C2D0]">{reqVehicleName} &bull; {job.packageWeightKg || 2.5}kg</span>
                              </td>
                              <td className="py-3 pr-3 text-[#B7C2D0] max-w-[170px] truncate" title={job.pickup?.address}>
                                {job.pickup?.address}
                              </td>
                              <td className="py-3 pr-3 text-[#B7C2D0] max-w-[170px] truncate" title={job.drop?.address}>
                                {job.drop?.address}
                              </td>
                              <td className="py-3 pr-3 font-black text-[#16A36A] whitespace-nowrap">
                                ₹{Math.round(job.pricing?.driverEarning || job.pricing?.totalAmount || 380).toLocaleString('en-IN')}
                              </td>
                              <td className="py-3 pr-3">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-white whitespace-nowrap">
                                  <span
                                    className={`w-2 h-2 rounded-full ${
                                      isEligibleToAccept ? 'bg-[#16A36A]' : 'bg-amber-400'
                                    }`}
                                  />
                                  {isEligibleToAccept
                                    ? needsSwitch
                                      ? 'Compatible (Switch)'
                                      : 'Matched'
                                    : 'Incompatible'}
                                </span>
                                {!isEligibleToAccept && (
                                  <span className="block text-[10px] text-amber-300 mt-0.5 leading-snug max-w-[200px]">
                                    {incompatibleReason}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                                {isClaimable ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    {isEligibleToAccept ? (
                                      <button
                                        type="button"
                                        disabled={Boolean(processingJobId)}
                                        onClick={() =>
                                          handleAcceptJob(
                                            job.id,
                                            offerId,
                                            needsSwitch ? switchVehicleId : undefined
                                          )
                                        }
                                        title={
                                          needsSwitch && switchVehicleModel
                                            ? `Switches active vehicle to ${switchVehicleModel} and accepts`
                                            : 'Accept this ride and move to In Progress'
                                        }
                                        className={`px-3.5 py-1.5 rounded-full disabled:opacity-60 font-black text-[11px] cursor-pointer shadow-sm whitespace-nowrap ${
                                          needsSwitch
                                            ? 'bg-[#0755C9] hover:bg-[#0645A5] text-white'
                                            : 'bg-[#16A36A] hover:bg-emerald-500 text-[#172033]'
                                        }`}
                                      >
                                        {isBusy ? 'Accepting...' : 'Accept Ride'}
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled
                                        title={incompatibleReason}
                                        className="px-3 py-1.5 rounded-full bg-[#1A2D4D]/70 text-amber-300/90 text-[10px] font-bold border border-amber-400/30 cursor-not-allowed whitespace-nowrap"
                                      >
                                        Unavailable
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={Boolean(processingJobId)}
                                      onClick={() => handleRejectJob(job.id, offerId)}
                                      className="px-3 py-1.5 rounded-full bg-[#1A2D4D] hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-60 text-[#B7C2D0] font-bold text-[11px] border border-[#1E314D] cursor-pointer"
                                    >
                                      {isBusy ? '...' : 'Reject'}
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[11px] font-semibold text-[#B7C2D0]">
                                    {getDeliveryStatusLabel(job.status)}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-7 text-center bg-[#172033] rounded-2xl border border-dashed border-[#1E314D] space-y-2.5">
                    <Radio className="w-6 h-6 text-[#0755C9] animate-pulse mx-auto" />
                    <h4 className="font-bold text-sm text-white">
                      Radar Active for {driverProfile.vehicleModel}
                    </h4>
                    <p className="text-xs text-[#B7C2D0] max-w-md mx-auto">
                      Listening for live dispatch requests matched to your vehicle. New orders appear automatically without page reloads.
                    </p>
                    {dashboardQueueTab === 'my_vehicle' && allFleetRadarJobs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDashboardQueueTab('all_fleet');
                          setFilterMyVehicleOnly(false);
                        }}
                        className="text-xs text-[#0755C9] font-bold underline cursor-pointer"
                      >
                        View {allFleetRadarJobs.length} request{allFleetRadarJobs.length === 1 ? '' : 's'} in All Fleet
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Tab 1: Active Trip Terminal */}
      {activeTab === 'trips' && (
        <div className="space-y-6">
          {activeTrip && activeTrip.status !== 'DELIVERED' ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-[#12213A] rounded-3xl border border-[#1E314D]">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#0755C9]/20 text-[#0755C9] flex items-center justify-center font-black">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-sm text-white">
                        {activeTrip.packageType}
                      </h3>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-teal-600 dark:text-emerald-400 font-bold border border-emerald-500/30">
                        {getDeliveryStatusLabel(activeTrip.status)}
                      </span>
                    </div>
                    <p className="text-xs text-[#526075] dark:text-slate-400 font-mono mt-0.5">
                      #{activeTrip.trackingNumber} &bull; Required Vehicle: <strong className="text-[#0645A5] dark:text-[#4C8DF6]">{getVehicleDisplayName(activeTrip.vehicleType)}</strong>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Link
                    href="/maps"
                    className="px-3.5 py-2 bg-gradient-to-r from-[#0755C9] to-[#0645A5] hover:from-[#0645A5] hover:to-[#053887] text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md shadow-[#0755C9]/20 transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Full Maps Explorer</span>
                  </Link>

                  <Link
                    href={`/tracking/${activeTrip.id}`}
                    className="px-3.5 py-2 bg-[#0755C9] hover:bg-[#0645A5] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md shadow-[#0755C9]/20 transition-colors"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Customer Tracker</span>
                  </Link>

                  <a
                    href={`tel:${activeTrip.drop.contactPhone}`}
                    className="px-3.5 py-2 bg-[#EEF5FF] dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 border border-[#E3E8F0] dark:border-slate-700"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call Drop Contact</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setSosModalOpen(prev => !prev)}
                    className="px-3.5 py-2 bg-rose-50 dark:bg-rose-500/20 hover:bg-rose-100 dark:hover:bg-rose-500/30 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>SOS / Issue</span>
                  </button>
                </div>
              </div>

              {sosModalOpen && (
                <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-500/40 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-black text-rose-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" /> Trip Emergency / Incident / Pre-Pickup Cancel
                    </span>
                    {canDriverCancelDelivery(activeTrip.status) && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          value={cancelReason}
                          onChange={e => setCancelReason(e.target.value)}
                          required
                          placeholder="Required cancellation reason..."
                          className="px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-zinc-950 border border-[#E3E8F0] dark:border-slate-700 text-[#172033] dark:text-white min-w-[210px]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const reasonText = cancelReason.trim();
                            if (!reasonText) {
                              showToast('Please enter a cancellation reason before releasing this ride.');
                              return;
                            }
                            const res = await fetch('/api/driver/withdraw', {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                action: 'cancelTrip',
                                deliveryId: activeTrip.id,
                                reason: reasonText,
                              }),
                            });
                            const d = await res.json();
                            if (!res.ok) {
                              showToast(d.error || 'Could not cancel');
                              return;
                            }
                            setCancelReason('');
                            showToast('Trip released and re-broadcasted to nearby fleet!');
                            setSosModalOpen(false);
                            loadDriverWorkspace({ silent: true, force: true });
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black cursor-pointer"
                        >
                          Cancel Ride
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <select
                      value={sosSeverity}
                      onChange={e => setSosSeverity(e.target.value as any)}
                      className="px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-950 border border-[#E3E8F0] dark:border-slate-700 text-[#172033] dark:text-white"
                    >
                      <option value="BREAKDOWN">Vehicle Breakdown</option>
                      <option value="EMERGENCY">Safety Emergency (SOS)</option>
                      <option value="ACCIDENT">Minor Traffic Incident</option>
                      <option value="CUSTOMER_UNREACHABLE">Customer Unreachable</option>
                    </select>
                    <input
                      value={sosNote}
                      onChange={e => setSosNote(e.target.value)}
                      placeholder="Describe issue for Ops Desk & customer alert..."
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-950 border border-[#E3E8F0] dark:border-slate-700 text-[#172033] dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch('/api/driver/withdraw', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            action: 'reportSos',
                            deliveryId: activeTrip.id,
                            severity: sosSeverity,
                            note: sosNote || 'Immediate ops support requested',
                          }),
                        });
                        if (res.ok) {
                          showToast('SOS Alert logged and Admin Ops notified!');
                          setSosNote('');
                          setSosModalOpen(false);
                          loadDriverWorkspace();
                        }
                      }}
                      className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black cursor-pointer"
                    >
                      Send SOS Alert
                    </button>
                  </div>
                </div>
              )}

              {/* Dedicated Source (Pickup) & Destination (Drop) Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-white to-teal-50/50 dark:from-[#0e1514] dark:to-[#111524] border border-emerald-500/35 space-y-2 shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-teal-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      1. Source (Pickup Point)
                    </span>
                    <span className="font-mono text-[10px] text-teal-700 dark:text-emerald-300 font-bold bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-0.5 rounded-lg">
                      {activeTrip.otps?.pickup?.verifiedAt ? '✓ Pickup OTP Verified' : 'Collect OTP at Pickup'}
                    </span>
                  </div>
                  <p className="font-extrabold text-sm text-[#172033] dark:text-white">{activeTrip.pickup.contactName}</p>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{activeTrip.pickup.address}</p>
                  <div className="pt-1 flex items-center justify-between text-[11px] text-[#526075] dark:text-slate-400 border-t border-emerald-500/15">
                    <span>Sender Contact: <strong className="text-[#172033] dark:text-white">{activeTrip.pickup.contactPhone}</strong></span>
                    <a
                      href={`tel:${activeTrip.pickup.contactPhone}`}
                      className="text-teal-600 dark:text-emerald-400 hover:underline font-bold flex items-center gap-1"
                    >
                      <Phone className="w-3 h-3" /> Call Source
                    </a>
                  </div>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-white to-[#EEF5FF] dark:from-[#12213A] dark:to-[#111524] border border-[#0755C9]/35 space-y-2 shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#0645A5] dark:text-[#4C8DF6] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      2. Destination (Drop Location)
                    </span>
                    <span className="font-mono text-[10px] text-white font-black bg-[#0755C9] px-2.5 py-0.5 rounded-lg">
                      {activeTrip.otps?.delivery?.verifiedAt ? '✓ Drop OTP Verified' : 'Ask Receiver for 4-Digit Drop OTP'}
                    </span>
                  </div>
                  <p className="font-extrabold text-sm text-[#172033] dark:text-white">{activeTrip.drop.contactName}</p>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{activeTrip.drop.address}</p>
                  <div className="pt-1 flex items-center justify-between text-[11px] text-[#526075] dark:text-slate-400 border-t border-[#0755C9]/15">
                    <span>Receiver Contact: <strong className="text-[#172033] dark:text-white">{activeTrip.drop.contactPhone}</strong></span>
                    <a
                      href={`tel:${activeTrip.drop.contactPhone}`}
                      className="text-[#0645A5] dark:text-[#4C8DF6] hover:underline font-bold flex items-center gap-1"
                    >
                      <Phone className="w-3 h-3" /> Call Destination
                    </a>
                  </div>
                </div>
              </div>

              {/* Ola Maps Live Turn-by-Turn GPS HUD & Integrated Pickup/Drop OTP Handshake */}
              <OlaMapsNavigation
                booking={{
                  ...activeTrip,
                  driverLat: activeTrip.driverLat ?? effectiveDriverCoords?.[1],
                  driverLng: activeTrip.driverLng ?? effectiveDriverCoords?.[0],
                }}
                isDriverView={true}
                onPickupOtpSubmit={async (otp) => {
                  return await handleVerifyPickup(otp);
                }}
                onDropOtpSubmit={(otp) => {
                  setPendingDropOtp(otp || '');
                  setPodModalOpen(true);
                  return false;
                }}
                onArrivedAtDrop={async () => {
                  const res = await fetch(`/api/deliveries/${activeTrip.id}/telemetry`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ stage: 'OUT_FOR_DELIVERY', note: 'Driver arrived at destination' }),
                  });
                  if (!res.ok) {
                    const errData = await res.json().catch(() => ({}));
                    showToast(errData.error || 'Could not mark arrived at destination.');
                    return;
                  }
                  await loadDriverWorkspace();
                  showToast('Marked arrived at destination! Complete POD & verify receiver OTP.');
                }}
              />

              <ProofOfDeliveryModal
                open={podModalOpen}
                defaultReceiverName={activeTrip.drop.contactName}
                trackingNumber={activeTrip.trackingNumber}
                initialOtp={pendingDropOtp}
                onClose={() => {
                  setPodModalOpen(false);
                  setPendingDropOtp('');
                }}
                onSubmit={handlePodSubmit}
              />
            </div>
          ) : (
            <div className="p-12 text-center bg-[#12213A] rounded-3xl border border-[#1E314D] space-y-3">
              <div className="w-16 h-16 rounded-full bg-[#16A36A]/15 text-[#16A36A] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="font-bold text-base text-white">
                All assigned deliveries completed!
              </h3>
              <p className="text-xs text-[#B7C2D0] max-w-sm mx-auto">
                Keep Duty Status ON to receive incoming broadcast trip notifications when buyers place orders.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Tab: Completed Trip Records */}
      {activeTab === 'history' && (
        <div className="p-6 bg-[#12213A] rounded-3xl border border-[#1E314D] shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#1E314D]">
            <div>
              <h3 className="font-black text-base text-white flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-[#16A36A]" />
                Completed Trip Records &amp; Proof of Delivery (POD)
              </h3>
              <p className="text-xs text-[#B7C2D0]">
                Official delivery records saved permanently for your partner payout settlement
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-emerald-500/10 text-teal-600 dark:text-emerald-400 font-black text-xs border border-emerald-500/20">
              {completedDeliveries.length} Delivered Trips Recorded
            </span>
          </div>

          {completedDeliveries.length > 0 ? (
            <div className="space-y-3">
              {completedDeliveries.map(del => (
                <div
                  key={del.id}
                  className="p-4 sm:p-5 rounded-2xl bg-[#F7F9FC] dark:bg-slate-800/50 border border-[#E3E8F0] dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-blue-600 dark:text-blue-400 text-sm">
                        {del.trackingNumber}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-teal-600 dark:text-emerald-400 font-black text-[10px] uppercase border border-emerald-500/30">
                        COMPLETED
                      </span>
                    </div>

                    <h4 className="font-bold text-[#172033] dark:text-white text-xs sm:text-sm">
                      {del.packageType} &bull; {del.packageWeightKg} kg
                    </h4>

                    <div className="space-y-1 text-[#526075] dark:text-slate-300 text-[11px]">
                      <div>
                        <span className="text-[#526075] dark:text-slate-400">Sender / Pickup:</span> {del.pickup.contactName} ({del.pickup.address})
                      </div>
                      <div>
                        <span className="text-[#526075] dark:text-slate-400">Recipient / Drop:</span> {del.drop.contactName} ({del.drop.address})
                      </div>
                    </div>

                    <div className="text-[10px] text-[#526075] dark:text-slate-400 font-mono pt-1">
                      POD Receiver: {del.proofOfDelivery?.receiverName || del.drop.contactName} &bull; Completed: {del.updatedAt}
                    </div>
                  </div>

                  <div className="flex flex-col sm:items-end justify-between gap-2 flex-shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-[#E3E8F0] dark:border-slate-700">
                    <div>
                      <span className="text-[10px] text-[#526075] dark:text-slate-400 uppercase font-bold block sm:text-right">Driver Net Payout</span>
                      <span className="text-lg font-black text-emerald-500 block sm:text-right">
                        ₹{(del.pricing?.driverEarning ?? del.pricing?.totalAmount ?? 380).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <Link
                      href={`/tracking/${del.trackingNumber}`}
                      className="py-1.5 px-3 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-[#172033] dark:text-white font-bold text-xs flex items-center justify-center gap-1 transition-colors"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>View Receipt / POD</span>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-slate-500 text-xs">
              No completed trips yet. When you complete an assigned delivery, its full record will appear here.
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Multi-Vehicle Fleet Registration & Approvals */}
      {activeTab === 'vehicle' && (() => {
        const pilotTransportTiers = [
          { type: 'TWO_WHEELER', name: '2 Wheeler', badge: '', spec: '20 kg · Fast Bike / Scooter', dimCallout: '40 CM', defaultKg: 20 },
          { type: 'ELECTRIC_CARGO', name: 'Mini 3W / EV Cargo', badge: 'NEW', spec: '90–500 kg · Zero Emission', dimCallout: '90 KG · 3W', defaultKg: 500 },
          { type: 'THREE_WHEELER_AUTO', name: '3 Wheeler', badge: '', spec: '400–500 kg · Urban Auto', dimCallout: '500 KG', defaultKg: 400 },
          { type: 'TATA_ACE_MINI_TRUCK', name: 'Tata Ace Mini Truck', badge: 'POPULAR', spec: '750 kg · 7.2 ft bay', dimCallout: '7.2 FT', defaultKg: 750 },
          { type: 'PICKUP_8FT', name: 'Pickup 8ft', badge: '', spec: '1250 kg · 8.5 ft bay', dimCallout: '8 FT', defaultKg: 1250 },
          { type: 'TEMPO_CLOSED', name: 'Closed Container 9ft', badge: '', spec: '1500 kg · Weatherproof', dimCallout: '9 FT', defaultKg: 1500 },
          { type: 'EICHER_14FT', name: '14ft Heavy Truck', badge: 'NEW', spec: '3500 kg · Enterprise Freight', dimCallout: '14 FT', defaultKg: 3500 },
        ];
        const selectedTier = pilotTransportTiers.find(t => t.type === newVehType) || pilotTransportTiers[0];

        return (
        <div className="p-6 bg-[#12213A] rounded-3xl border border-[#1E314D] shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1E314D]">
            <div>
              <h3 className="font-bold text-base text-white">
                Pilot Fleet &amp; Transport Categories ({serverDriver?.vehicles?.length || 1} Registered)
              </h3>
              <p className="text-xs text-[#B7C2D0]">
                Select or register Porter-style transport tiers for your Pilot profile. Admin RC, Insurance &amp; Fitness approval is required per vehicle.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddVehicle(!showAddVehicle)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white text-xs font-black cursor-pointer"
            >
              {showAddVehicle ? 'Close Registration Form' : '+ Register Additional Vehicle'}
            </button>
          </div>

          {/* Porter-Style Pilot Transport Categories Reference & Quick Picker */}
          <div className="space-y-3">
            <div className="p-4 rounded-2xl bg-gradient-to-b from-[#EEF5FF] via-[#F7F9FC] to-white dark:from-slate-800/90 dark:to-zinc-900 border-2 border-[#172033] dark:border-sky-400 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <VehicleIllustration
                  vehicleType={selectedTier.type}
                  size="lg"
                  dimensionLabel={selectedTier.dimCallout}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black text-[#172033] dark:text-white">
                      {selectedTier.name}
                    </span>
                    <Info className="w-4 h-4 text-[#526075] dark:text-slate-400" />
                    {selectedTier.badge && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-700 text-white text-[9px] font-black uppercase">
                        {selectedTier.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-[#526075] dark:text-slate-300 mt-0.5">
                    {selectedTier.spec}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddVehicle(true)}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white font-extrabold text-xs shadow-sm cursor-pointer"
              >
                Register {selectedTier.name}
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-[#E3E8F0] dark:border-slate-800 overflow-hidden bg-slate-50/40 dark:bg-slate-950/40">
              {pilotTransportTiers.map(tier => {
                const isSelected = newVehType === tier.type;
                return (
                  <button
                    key={tier.type}
                    type="button"
                    onClick={() => {
                      setNewVehType(tier.type);
                      setNewVehPayload(tier.defaultKg);
                      setShowAddVehicle(true);
                    }}
                    className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/80 dark:bg-[#1A2D4D]/40'
                        : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <VehicleIllustration vehicleType={tier.type} size="sm" />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-extrabold text-[#172033] dark:text-white">
                            {tier.name}
                          </span>
                          {tier.badge && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-700 text-white text-[9px] font-black uppercase">
                              {tier.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#526075] dark:text-slate-400">
                          {tier.spec}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-blue-700 dark:text-sky-400 shrink-0">
                      {isSelected ? 'Selected ✓' : 'Select →'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {showAddVehicle && (
            <form
              onSubmit={async e => {
                e.preventDefault();
                setAddingVehicle(true);
                try {
                  const res = await fetch('/api/dispatch', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      action: 'addVehicle',
                      vehicleType: newVehType,
                      vehicleModel: newVehModel,
                      regNumber: newVehReg,
                      maxPayloadKg: newVehPayload,
                      rcNumber: newVehRc || newVehReg,
                      insuranceNumber: newVehIns,
                      fitnessCertNo: newVehFit,
                      pollutionCertNo: newVehPuc,
                      vehiclePhotos: newVehPhoto ? [newVehPhoto] : [],
                    }),
                  });
                  const d = await res.json();
                  if (!res.ok || !d.success) {
                    showToast(d.error || 'Could not register vehicle.');
                    return;
                  }
                  showToast('Vehicle registered and queued for Admin document verification!');
                  setShowAddVehicle(false);
                  setNewVehModel('');
                  setNewVehReg('');
                  setNewVehRc('');
                  setNewVehIns('');
                  setNewVehFit('');
                  setNewVehPuc('');
                  setNewVehPhoto('');
                  await loadDriverWorkspace();
                } finally {
                  setAddingVehicle(false);
                }
              }}
              className="p-4 rounded-2xl bg-[#F7F9FC] dark:bg-slate-800/50 border border-[#E3E8F0] dark:border-[#1A2D4D] space-y-3 text-xs"
            >
              <h4 className="font-black text-[#0645A5] dark:text-[#4C8DF6] uppercase text-[11px]">
                Add New Commercial Vehicle (Subject to Admin Approval)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold mb-1">Vehicle Category *</label>
                  <select
                    value={newVehType}
                    onChange={e => {
                      const vt = e.target.value;
                      setNewVehType(vt);
                      const defaults: Record<string, number> = {
                        TWO_WHEELER: 20,
                        THREE_WHEELER_AUTO: 400,
                        ELECTRIC_CARGO: 500,
                        TATA_ACE_MINI_TRUCK: 750,
                        PICKUP_8FT: 1250,
                        TEMPO_CLOSED: 1500,
                        EICHER_14FT: 3500,
                      };
                      if (defaults[vt]) setNewVehPayload(defaults[vt]);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="TWO_WHEELER">Bike / Two-Wheeler (20kg)</option>
                    <option value="THREE_WHEELER_AUTO">Three-Wheeler Auto (400kg)</option>
                    <option value="ELECTRIC_CARGO">Hero / EV Cargo 3W (500kg)</option>
                    <option value="TATA_ACE_MINI_TRUCK">Tata Ace Mini Truck (750kg)</option>
                    <option value="PICKUP_8FT">Pickup 8ft (1250kg)</option>
                    <option value="TEMPO_CLOSED">Closed Container 9ft (1500kg)</option>
                    <option value="EICHER_14FT">Eicher 14ft Heavy Truck (3500kg)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold mb-1">Vehicle Model *</label>
                  <input
                    type="text"
                    required
                    value={newVehModel}
                    onChange={e => setNewVehModel(e.target.value)}
                    placeholder="e.g. Hero Nyx Cargo / Tata Ace Gold"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold mb-1">Registration Number *</label>
                  <input
                    type="text"
                    required
                    value={newVehReg}
                    onChange={e => setNewVehReg(e.target.value.toUpperCase())}
                    placeholder="UP32 XY 7890"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold mb-1">Max Payload (kg) *</label>
                  <input
                    type="number"
                    required
                    value={newVehPayload}
                    onChange={e => setNewVehPayload(Number(e.target.value) || 20)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold mb-1">RC Document No *</label>
                  <input
                    type="text"
                    required
                    value={newVehRc}
                    onChange={e => setNewVehRc(e.target.value.toUpperCase())}
                    placeholder="RC-UP32..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold mb-1">Insurance Policy No</label>
                  <input
                    type="text"
                    value={newVehIns}
                    onChange={e => setNewVehIns(e.target.value)}
                    placeholder="INS-2026..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold mb-1">Fitness Certificate No</label>
                  <input
                    type="text"
                    value={newVehFit}
                    onChange={e => setNewVehFit(e.target.value)}
                    placeholder="FIT-..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold mb-1">PUC Certificate No</label>
                  <input
                    type="text"
                    value={newVehPuc}
                    onChange={e => setNewVehPuc(e.target.value)}
                    placeholder="PUC-..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div className="flex items-end">
                  <label className="w-full py-2 px-3 rounded-xl bg-[#0755C9]/15 text-[#0645A5] dark:text-[#4C8DF6] border border-[#0755C9]/30 font-bold text-center cursor-pointer">
                    {newVehPhoto ? '✓ Photo Attached' : 'Upload Vehicle Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async e => {
                        const f = e.target.files?.[0];
                        if (f) setNewVehPhoto(await compressImageFile(f));
                      }}
                    />
                  </label>
                </div>
              </div>
              <button
                type="submit"
                disabled={addingVehicle}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black cursor-pointer"
              >
                {addingVehicle ? 'Submitting Vehicle...' : 'Submit Vehicle for Admin Approval'}
              </button>
            </form>
          )}

          {/* Individual Registered Vehicles List */}
          <div className="space-y-3">
            {(serverDriver?.vehicles && serverDriver.vehicles.length > 0
              ? serverDriver.vehicles
              : [
                  {
                    id: 'primary',
                    vehicleType: driverProfile.vehicleType,
                    vehicleModel: driverProfile.vehicleModel,
                    regNumber: driverProfile.vehicleNumber,
                    maxPayloadKg: driverProfile.maxPayloadKg,
                    dimensionsLabel: 'Standard Commercial Bay',
                    kycStatus: driverProfile.kycStatus,
                    rcNumber: serverDriver?.rcNumber,
                    insuranceNumber: serverDriver?.insuranceNumber,
                    fitnessCertNo: serverDriver?.fitnessCertNo,
                    isActive: true,
                  },
                ]
            ).map((veh: any) => (
              <div
                key={veh.id}
                className="p-4 rounded-2xl bg-[#F7F9FC] dark:bg-slate-800/50 border border-[#E3E8F0] dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-3">
                  <VehicleIllustration vehicleType={veh.vehicleType} size="sm" />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-sm text-[#172033] dark:text-white">{veh.vehicleModel}</span>
                    <span className="font-mono px-2 py-0.5 rounded bg-[#0755C9]/15 text-[#0645A5] dark:text-[#4C8DF6] font-bold text-[10px]">
                      {veh.regNumber}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        veh.kycStatus === 'APPROVED'
                          ? 'bg-emerald-500/20 text-emerald-500'
                          : veh.kycStatus === 'REJECTED'
                          ? 'bg-rose-500/20 text-rose-400'
                          : 'bg-amber-500/20 text-amber-400'
                      }`}
                    >
                      {veh.kycStatus}
                    </span>
                    {veh.id !== 'primary' && (
                      <button
                        type="button"
                        onClick={() => setEditingVehId(editingVehId === veh.id ? null : veh.id)}
                        className="px-2 py-0.5 rounded-lg bg-[#0755C9]/15 text-[#0645A5] dark:text-[#4C8DF6] border border-[#0755C9]/30 font-bold text-[10px] cursor-pointer"
                      >
                        {editingVehId === veh.id ? 'Close editor' : 'Edit details'}
                      </button>
                    )}
                  </div>
                  <p className="text-[#526075] dark:text-slate-400 mt-1">
                    Category: <strong>{veh.vehicleType}</strong> &bull; Max {veh.maxPayloadKg} kg &bull; Size: {veh.dimensionsLabel}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                    RC: {veh.rcNumber} &bull; Ins: {veh.insuranceNumber} &bull; Fitness: {veh.fitnessCertNo}
                  </p>
                  {veh.reviewNotes && (
                    <p className="text-[11px] text-rose-400 font-semibold mt-1">Admin Note: {veh.reviewNotes}</p>
                  )}
                  {editingVehId === veh.id && (
                    <form
                      onSubmit={async e => {
                        e.preventDefault();
                        const fd = new FormData(e.currentTarget);
                        setSavingVeh(true);
                        try {
                          const res = await fetch('/api/dispatch', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              action: 'updateVehicle',
                              vehicleId: veh.id,
                              vehicleModel: fd.get('vehicleModel'),
                              regNumber: fd.get('regNumber'),
                              vehicleType: fd.get('vehicleType'),
                              maxPayloadKg: Number(fd.get('maxPayloadKg')),
                              rcNumber: fd.get('rcNumber'),
                              insuranceNumber: fd.get('insuranceNumber'),
                              fitnessCertNo: fd.get('fitnessCertNo'),
                              pollutionCertNo: fd.get('pollutionCertNo'),
                            }),
                          });
                          const d = await res.json();
                          if (!res.ok || !d.success) {
                            showToast(d.error || 'Could not save vehicle details.');
                            return;
                          }
                          showToast('Vehicle details submitted — waiting for Admin approval.');
                          setEditingVehId(null);
                          await loadDriverWorkspace();
                        } finally {
                          setSavingVeh(false);
                        }
                      }}
                      className="mt-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#0755C9]/50 dark:border-slate-700 space-y-2"
                    >
                      <div className="text-[10px] font-black uppercase tracking-wider text-[#0645A5] dark:text-[#4C8DF6]">
                        Vehicle KYC details (entered by you, verified by Admin)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold mb-1">Vehicle Model *</label>
                          <input name="vehicleModel" defaultValue={veh.vehicleModel} required className="w-full px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">Registration Number *</label>
                          <input name="regNumber" defaultValue={veh.regNumber} required className="w-full px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-mono uppercase" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">Vehicle Category *</label>
                          <select name="vehicleType" defaultValue={veh.vehicleType} className="w-full px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]">
                            <option value="TWO_WHEELER">Bike / Two-Wheeler (20kg)</option>
                            <option value="THREE_WHEELER_AUTO">Three-Wheeler Auto (400kg)</option>
                            <option value="ELECTRIC_CARGO">EV Cargo 3W (500kg)</option>
                            <option value="TATA_ACE_MINI_TRUCK">Tata Ace Mini Truck (750kg)</option>
                            <option value="PICKUP_8FT">Pickup 8ft (1250kg)</option>
                            <option value="TEMPO_CLOSED">Closed Container 9ft (1500kg)</option>
                            <option value="EICHER_14FT">Eicher 14ft Heavy Truck (3500kg)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">Max Payload (kg)</label>
                          <input name="maxPayloadKg" type="number" min="1" defaultValue={veh.maxPayloadKg} className="w-full px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-mono" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">RC Document No *</label>
                          <input name="rcNumber" defaultValue={veh.rcNumber} required className="w-full px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-mono" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">Insurance Policy No</label>
                          <input name="insuranceNumber" defaultValue={veh.insuranceNumber} className="w-full px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">Fitness Certificate No</label>
                          <input name="fitnessCertNo" defaultValue={veh.fitnessCertNo} className="w-full px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">PUC Certificate No</label>
                          <input name="pollutionCertNo" defaultValue={veh.pollutionCertNo} className="w-full px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]" />
                        </div>
                      </div>
                      <p className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                        Saving resets this vehicle to PENDING_REVIEW until an Admin approves it.
                      </p>
                      <div className="flex items-center gap-2">
                        <button type="submit" disabled={savingVeh} className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-[11px] cursor-pointer disabled:opacity-60">
                          {savingVeh ? 'Saving...' : 'Save & submit for approval'}
                        </button>
                        <button type="button" onClick={() => setEditingVehId(null)} className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-[11px] cursor-pointer">
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {veh.kycStatus === 'APPROVED' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch('/api/dispatch', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ action: 'toggleDuty', vehicleId: veh.id }),
                        });
                        if (res.ok) {
                          setDriverVehicleType(veh.vehicleType);
                          showToast(`Switched active vehicle to ${veh.vehicleModel}`);
                          loadDriverWorkspace();
                        }
                      }}
                      className={`px-3.5 py-2 rounded-xl font-black cursor-pointer ${
                        veh.isActive || serverDriver?.activeVehicleId === veh.id
                          ? 'bg-emerald-500 text-black'
                          : 'bg-[#0755C9] hover:bg-[#0645A5] text-white'
                      }`}
                    >
                      {veh.isActive || serverDriver?.activeVehicleId === veh.id ? '✓ Active Vehicle' : 'Use for Dispatch'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-2xl bg-[#F7F9FC] dark:bg-slate-800/40 border border-[#E3E8F0] dark:border-slate-700 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#172033] dark:text-white flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-[#0645A5] dark:text-[#4C8DF6]" /> Vehicle Photographs &amp; Operating Base Address
              </span>
              <label className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white font-black cursor-pointer">
                + Upload Vehicle Photo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async e => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const dataUrl = await compressImageFile(file);
                    const res = await fetch('/api/dispatch', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'updateKycProfile', vehiclePhotoUrl: dataUrl }),
                    });
                    if (res.ok) {
                      showToast('Vehicle photograph uploaded for KYC inspection!');
                      loadDriverWorkspace();
                    }
                  }}
                />
              </label>
            </div>
            <div className="flex gap-2">
              <input
                value={resAddress}
                onChange={e => setResAddress(e.target.value)}
                placeholder="Residential Address (for compliance verification)"
                className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch('/api/dispatch', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'updateKycProfile', residentialAddress: resAddress }),
                  });
                  if (res.ok) {
                    showToast('Residential address updated!');
                    loadDriverWorkspace();
                  }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-black font-black cursor-pointer"
              >
                Save Address
              </button>
            </div>
            {Array.isArray(serverDriver?.vehiclePhotos) && serverDriver.vehiclePhotos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {serverDriver.vehiclePhotos.map((src: string, idx: number) => (
                  <img key={idx} src={src} alt="Vehicle" className="w-24 h-16 rounded-xl object-cover border border-[#E3E8F0] dark:border-slate-700" />
                ))}
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* Tab 3: KYC & License */}
      {activeTab === 'kyc' && (
        <div className="p-6 bg-[#12213A] rounded-3xl border border-[#1E314D] shadow-sm space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#1E314D]">
            <div>
              <h3 className="font-bold text-base text-white">KYC Verification Status</h3>
              <p className="text-xs text-[#B7C2D0]">Reviewed by Operations Admin Compliance Desk</p>
            </div>
            <span className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${
              driverProfile.kycStatus === 'APPROVED'
                ? 'bg-emerald-500/20 text-teal-600 dark:text-emerald-400'
                : 'bg-[#0755C9]/20 text-[#0645A5] dark:text-[#4C8DF6]'
            }`}>
              <CheckCircle2 className="w-3.5 h-3.5" /> {driverProfile.kycStatus}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {kycDocs.length > 0 ? kycDocs.map(doc => (
              <div key={doc.id} className="p-4 rounded-2xl border border-[#E3E8F0] dark:border-slate-700 flex items-center justify-between">
                <div>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{doc.docType}</span>
                  <p className="text-[11px] text-slate-500 font-mono">{doc.docNumber}</p>
                </div>
                <span className="text-emerald-500 font-bold text-xs">{doc.status}</span>
              </div>
            )) : (
              <>
                <div className="p-4 rounded-2xl border border-[#E3E8F0] dark:border-slate-700 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 dark:text-slate-200">Commercial Driving Licence</span>
                    <p className="text-[11px] text-slate-500">{serverDriver?.drivingLicense || 'UP32 20190048192'}</p>
                  </div>
                  <span className="text-emerald-500 font-bold text-xs">{driverProfile.kycStatus}</span>
                </div>
                <div className="p-4 rounded-2xl border border-[#E3E8F0] dark:border-slate-700 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 dark:text-slate-200">Aadhaar &amp; PAN</span>
                    <p className="text-[11px] text-slate-500">{serverDriver?.aadhaarMasked || 'XXXX-XXXX-8412'} • {serverDriver?.panNumber || 'Verified'}</p>
                  </div>
                  <span className="text-emerald-500 font-bold text-xs">{driverProfile.kycStatus}</span>
                </div>
              </>
            )}
          </div>

          {/* Driver-entered identity details (DL / PAN / Aadhaar) */}
          <form
            onSubmit={async e => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              setSavingKyc(true);
              try {
                const res = await fetch('/api/dispatch', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'updateKycDetails',
                    drivingLicense: fd.get('drivingLicense'),
                    panNumber: fd.get('panNumber'),
                    aadhaarNumber: fd.get('aadhaarNumber'),
                  }),
                });
                const d = await res.json();
                if (!res.ok || !d.success) {
                  showToast(d.error || 'Could not save KYC details.');
                  return;
                }
                showToast('KYC details submitted — Operations Admin will verify them.');
                await loadDriverWorkspace();
              } finally {
                setSavingKyc(false);
              }
            }}
            className="p-4 rounded-2xl bg-[#F7F9FC] dark:bg-slate-800/50 border border-[#E3E8F0] dark:border-slate-700 space-y-3 text-xs"
          >
            <div>
              <h4 className="font-black text-[#0645A5] dark:text-[#4C8DF6] text-[11px] uppercase tracking-wider">
                Enter / update your KYC details
              </h4>
              <p className="text-[11px] text-[#526075] dark:text-slate-400">
                Fill these from your own documents. Saving sends them to the Operations Admin for re-verification.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-bold mb-1">Driving Licence No</label>
                <input
                  name="drivingLicense"
                  defaultValue={serverDriver?.drivingLicense || ''}
                  placeholder="UP32 202000077412"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold mb-1">PAN Number</label>
                <input
                  name="panNumber"
                  defaultValue={serverDriver?.panNumber || ''}
                  placeholder="ABCDE1234F"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold mb-1">Aadhaar (last 4 digits)</label>
                <input
                  name="aadhaarNumber"
                  defaultValue={serverDriver?.aadhaarMasked?.slice(-4) || ''}
                  placeholder="9910"
                  maxLength={12}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingKyc}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white font-black text-xs cursor-pointer disabled:opacity-60"
            >
              {savingKyc ? 'Submitting...' : 'Save & submit for verification'}
            </button>
          </form>
        </div>
      )}

      {/* Tab 4: Earnings & Bank Payouts */}
      {activeTab === 'earnings' && (
        <div className="p-6 bg-[#12213A] rounded-3xl border border-[#1E314D] shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#1E314D]">
            <div>
              <h3 className="font-bold text-base text-white">Bank Account &amp; Settlement Ledger</h3>
              <p className="text-xs text-[#B7C2D0] font-mono">
                A/C ****{driverProfile.bankAccountNo.slice(-4)} &bull; IFSC {driverProfile.bankIfsc} &bull; Total Earned ₹{driverProfile.totalEarnings.toLocaleString('en-IN')}
              </p>
            </div>
            <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-teal-600 dark:text-emerald-400 font-bold text-xs">
              Commission Paid: ₹{driverProfile.commissionPaid.toLocaleString('en-IN')} &bull; Incentives: ₹{driverProfile.incentivesEarned.toLocaleString('en-IN')}
            </span>
          </div>

          {/* Real Bank Withdrawal Request Form */}
          <form
            onSubmit={async e => {
              e.preventDefault();
              const res = await fetch('/api/driver/withdraw', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount: withdrawAmount }),
              });
              const data = await res.json();
              if (!res.ok) {
                showToast(data.error || 'Withdrawal failed');
                return;
              }
              showToast(`Withdrawal ${data.withdrawalRequest.referenceId} queued (₹${withdrawAmount})!`);
              loadDriverWorkspace();
            }}
            className="p-4 rounded-2xl bg-slate-950/70 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
          >
            <div>
              <div className="text-[#526075] dark:text-slate-400">Available Withdrawable Balance</div>
              <div className="text-2xl font-black text-teal-600 dark:text-emerald-400">
                ₹{(balanceSummary?.availableBalance ?? Math.max(0, driverProfile.totalEarnings + driverProfile.incentivesEarned - 4250)).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={100}
                value={withdrawAmount}
                onChange={e => setWithdrawAmount(Number(e.target.value) || 0)}
                className="w-32 px-3 py-2 rounded-xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-slate-700 font-mono text-[#172033] dark:text-white"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black cursor-pointer">
                Request IMPS Withdrawal
              </button>
            </div>
          </form>

          {withdrawalRequests.length > 0 && (
            <div className="space-y-2 text-xs">
              <h4 className="font-bold text-slate-700 dark:text-slate-300">Withdrawal Requests</h4>
              {withdrawalRequests.map((w: any) => (
                <div key={w.id} className="p-3 rounded-2xl bg-[#F7F9FC] dark:bg-zinc-950/50 border border-[#E3E8F0] dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="font-mono font-bold text-[#172033] dark:text-white">{w.referenceId}</span>
                    <span className="block text-[11px] text-[#526075] dark:text-slate-400">{w.bankIfsc} &bull; A/C ****{String(w.bankAccountNo || '').slice(-4)}</span>
                  </div>
                  <div className="text-right">
                    <span className="font-black text-[#0645A5] dark:text-[#4C8DF6] block">₹{w.amount}</span>
                    <span className="text-[10px] font-bold uppercase text-teal-600 dark:text-emerald-400">{w.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Immutable Per-Trip Driver Earnings Ledger */}
          <div className="space-y-2.5 text-xs">
            <h4 className="font-bold text-slate-800 dark:text-slate-200">
              Completed Trip Earnings Ledger ({driverEarningsLedger.length})
            </h4>
            {driverEarningsLedger.length === 0 ? (
              <p className="text-[#526075] dark:text-slate-400">
                Each completed delivery immediately records Customer Fare, Commission/Charges &amp; Net Driver Earnings here.
              </p>
            ) : (
              driverEarningsLedger.map((er: any) => (
                <div
                  key={er.id}
                  className="p-3.5 rounded-2xl bg-[#F7F9FC] dark:bg-zinc-950/60 border border-[#E3E8F0] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-[#0645A5] dark:text-[#4C8DF6]">
                        #{er.trackingNumber}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-bold">
                        {er.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#526075] dark:text-slate-400 mt-0.5">
                      Fare ₹{er.customerFare} &minus; Tax ₹{er.platformCharge} &minus; Commission ₹{er.commissionDeduction} + Incentive ₹{er.incentiveBonus}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-base font-black text-emerald-500">+₹{er.netEarning}</span>
                    <span className="block text-[10px] text-slate-400">
                      {new Date(er.createdAt).toLocaleString()}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2.5 text-xs">
            <h4 className="font-bold text-slate-800 dark:text-slate-200">
              Bank Settlement &amp; Payout History ({payoutRecords.length})
            </h4>
            {payoutRecords.length === 0 ? (
              <p className="text-[#526075] dark:text-slate-400">No bank settlements processed yet.</p>
            ) : (
              payoutRecords.map(p => (
                <div key={p.id} className="p-3.5 rounded-2xl bg-[#F7F9FC] dark:bg-zinc-950/60 border border-[#E3E8F0] dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="font-mono font-bold text-[#172033] dark:text-white">{p.referenceId}</span>
                    <span className="block text-[11px] text-[#526075] dark:text-slate-400">{p.bankAccount} &bull; {new Date(p.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="text-right">
                    <span className="font-black text-teal-600 dark:text-emerald-400 block">₹{p.amount.toLocaleString('en-IN')}</span>
                    <span className="text-[10px] uppercase font-bold text-[#0645A5] dark:text-[#4C8DF6]">{p.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
