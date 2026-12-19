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
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import { getTabSessionToken } from '@/lib/client/tabSession';
import { compressImageFile } from '@/lib/utils/imageUpload';
import confetti from 'canvas-confetti';
import OlaMapsNavigation from '@/components/delivery/OlaMapsNavigation';
import ProofOfDeliveryModal from '@/components/delivery/ProofOfDeliveryModal';
import VehicleIllustration from '@/components/delivery/VehicleIllustration';
import { isVehicleMatched, getVehicleDisplayName } from '@/lib/data/mockData';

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

  const [activeTab, setActiveTab] = useState<'trips' | 'history' | 'earnings' | 'vehicle' | 'kyc'>('trips');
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
  const [cancelReason, setCancelReason] = useState('Traffic blockade / vehicle delay');
  const [resAddress, setResAddress] = useState('');
  const [serverDeliveries, setServerDeliveries] = useState<any[]>([]);
  const [podModalOpen, setPodModalOpen] = useState(false);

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

  const effectiveDeliveries = hasLoadedWorkspaceRef.current || serverDeliveries.length > 0 ? serverDeliveries : deliveries;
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
    ? radarJobs.filter(d => isClaimableRadarBooking(d) && isVehicleMatched(d.vehicleType, driverVehicleType))
    : [];

  const allFleetRadarJobs = isDriverOnline
    ? allFleetJobs.filter(isClaimableRadarBooking)
    : [];

  const broadcastJobs = filterMyVehicleOnly ? myVehicleRadarJobs : allFleetRadarJobs;

  const activeTrip =
    effectiveDeliveries.find(
      d =>
        (d.driverId === driverProfile.id ||
          d.driverName === driverProfile.name) &&
        !['DELIVERED', 'CANCELLED', 'DRAFT', 'AWAITING_PAYMENT'].includes(d.status)
    ) || null;

  const handleAcceptJob = async (jobId: string, offerId?: string, switchToVehicleId?: string) => {
    if (processingJobId) return;
    setProcessingJobId(jobId);
    try {
      if (switchToVehicleId) {
        const swRes = await fetch('/api/dispatch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'switchVehicle', vehicleId: switchToVehicleId }),
        });
        const swData = await swRes.json().catch(() => ({}));
        if (!swRes.ok || !swData.success) {
          showToast(swData.error || 'Could not switch to matching vehicle.');
          return;
        }
        if (swData.driver?.vehicleType) {
          setDriverVehicleType(swData.driver.vehicleType, { silent: true });
        }
      }

      const res = await fetch('/api/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'respond', deliveryId: jobId, decision: 'ACCEPT', offerId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        showToast(data.error || 'Booking already taken or unavailable.');
        await loadDriverWorkspace({ silent: true, force: true });
        return;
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
      setActiveTab('trips');
      confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
      showToast(data.message || 'Ride claimed atomically! Proceed to pickup.');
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
      <div className="max-w-md mx-auto my-16 p-8 bg-white dark:bg-[#101D32] rounded-3xl border border-slate-200 dark:border-[#17263B] shadow-xl text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-[#FF9800]/15 text-[#FF9800] flex items-center justify-center mx-auto">
          <Truck className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-black text-slate-900 dark:text-white">Driver Partner Sign In Required</h2>
        <p className="text-xs text-slate-500 dark:text-slate-300">
          Please sign in with your Driver Partner account to access live dispatches, earnings, and vehicle KYC controls.
        </p>
        <div className="pt-2 flex flex-col gap-2">
          <Link
            href="/login?role=DRIVER&next=/driver"
            className="w-full py-3 bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-md shadow-[#FF9800]/20"
          >
            <span>Sign In as Driver Partner</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Pending Admin KYC Approval Guard */}
      {driverProfile.kycStatus !== 'APPROVED' && (
        <div className="p-5 rounded-3xl bg-rose-500/10 border-2 border-rose-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3 text-rose-200">
            <AlertCircle className="w-6 h-6 text-rose-400 shrink-0" />
            <div>
              <h4 className="font-black text-sm text-rose-300">
                Driver Onboarding Pending Admin Verification ({driverProfile.kycStatus})
              </h4>
              <p className="text-slate-700 dark:text-zinc-300 mt-0.5">
                Your Aadhaar, PAN, Driving Licence &amp; RC documents are awaiting Operations Admin review. Dispatch acceptance stays locked until approval.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('kyc')}
            className="px-4 py-2 rounded-xl bg-rose-500 text-white font-black shrink-0 cursor-pointer"
          >
            View KYC Status
          </button>
        </div>
      )}

      {/* Role Verification Banner if user is not in DRIVER role */}
      {currentUser.role !== 'DRIVER' && userRole !== 'DRIVER' && (
        <div className="p-4 sm:p-5 rounded-3xl bg-[#FF9800]/10 border-2 border-[#FF9800]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3 text-[#F57C00] dark:text-[#FFB52E]">
            <div className="p-2.5 rounded-2xl bg-[#FF9800]/20 text-[#F57C00] dark:text-[#FF9800] shrink-0">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-black text-sm text-[#F57C00] dark:text-[#FF9800]">Driver Role Required for Ride Acceptance</h4>
              <p className="text-slate-700 dark:text-zinc-300 mt-0.5">
                You are currently viewing as <strong className="text-slate-900 dark:text-white uppercase font-mono">{userRole || currentUser.role}</strong>. Delivery orders can only be accepted by accounts logged in as Driver with specific matching vehicles.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setUserRole('DRIVER');
              showToast('Switched to DRIVER role. You can now accept matching rides.');
            }}
            className="px-5 py-2.5 bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black rounded-xl text-xs shadow-lg shadow-[#FF9800]/20 shrink-0 cursor-pointer transition-transform hover:scale-105"
          >
            Switch to Driver Role
          </button>
        </div>
      )}

      {/* Driver Top Status & Duty Toggle */}
      <div className="p-6 bg-white dark:bg-[#101D32] text-slate-900 dark:text-white rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div className="relative shrink-0 flex-shrink-0">
            <div className="w-12 h-12 sm:w-16 sm:h-16 shrink-0 aspect-square rounded-2xl bg-gradient-to-tr from-[#FF9800] to-[#F57C00] flex items-center justify-center text-[#0B1424] font-black text-xl sm:text-2xl shadow-lg shadow-[#FF9800]/20">
              IK
            </div>
            <span
              className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-slate-900 ${
                isDriverOnline ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'
              }`}
            />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black">{driverProfile.name}</h1>
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-teal-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> Verified Pilot Partner
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Active Vehicle: <strong className="text-[#F57C00] dark:text-[#FF9800]">{driverProfile.vehicleModel}</strong> &bull; Plate: <span className="font-mono text-slate-900 dark:text-slate-200 font-bold">{driverProfile.vehicleNumber}</span> &bull; Portex Platinum Tier
            </p>
          </div>
        </div>

        {/* Approved Multi-Vehicle Switcher & Online / Offline Switch */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-50 dark:bg-zinc-950 rounded-2xl border border-slate-200 dark:border-slate-800 flex-wrap">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 px-2 uppercase">Approved Vehicles:</span>
            {serverDriver?.vehicles && serverDriver.vehicles.length > 0 ? (
              serverDriver.vehicles.map((veh: any) => {
                const isSelected = (serverDriver.activeVehicleId && veh.id === serverDriver.activeVehicleId) || (!serverDriver.activeVehicleId && driverVehicleType === veh.vehicleType);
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
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      isSelected
                        ? 'bg-[#FF9800] text-[#0B1424] shadow-sm font-black cursor-pointer'
                        : !isApprovedVeh
                        ? 'opacity-50 text-rose-400 cursor-not-allowed'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer'
                    }`}
                    title={isApprovedVeh ? `Switch to ${veh.vehicleModel}` : `Status: ${veh.kycStatus} (Admin approval needed)`}
                  >
                    {veh.vehicleModel} {!isApprovedVeh ? `(${veh.kycStatus})` : ''}
                  </button>
                );
              })
            ) : (
              <span className="text-xs px-2 py-1 text-slate-600 dark:text-slate-300 font-semibold">
                {driverProfile.vehicleModel}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={radarLoading}
            onClick={() => loadDriverWorkspace({ manual: true, force: true })}
            className={`p-3 sm:px-4 sm:py-3.5 rounded-2xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black text-xs shadow-lg shadow-[#FF9800]/25 flex items-center gap-1.5 transition-transform ${
              radarLoading ? 'opacity-70 cursor-wait' : 'hover:scale-105 cursor-pointer'
            }`}
            title="Refresh live dispatch radar"
          >
            <Radio className={`w-4 h-4 ${radarLoading ? 'animate-spin' : 'animate-pulse'}`} />
            <span className="hidden sm:inline">{radarLoading ? 'Refreshing...' : 'Refresh Radar'}</span>
            <span className="sm:hidden">{radarLoading ? '...' : 'Radar'}</span>
          </button>

          <div className="text-right">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block uppercase font-bold tracking-wider">
              Duty Status
            </span>
            <span
              className={`text-sm font-extrabold ${
                isDriverOnline ? 'text-teal-600 dark:text-emerald-400' : 'text-slate-500'
              }`}
            >
              {isDriverOnline ? 'ON DUTY' : 'OFFLINE'}
            </span>
          </div>

          <button
            type="button"
            disabled={togglingDuty}
            onClick={handleDutyToggle}
            className={`p-3.5 rounded-2xl transition-all shadow-lg flex items-center gap-2 font-bold text-xs ${
              togglingDuty ? 'opacity-70 cursor-wait' : 'cursor-pointer'
            } ${
              isDriverOnline
                ? 'bg-emerald-500 hover:bg-emerald-600 text-slate-950 shadow-emerald-500/30'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400'
            }`}
          >
            <Power className="w-5 h-5" />
            <span className="hidden sm:inline">
              {togglingDuty ? 'Updating...' : isDriverOnline ? 'Go Offline' : 'Go Online'}
            </span>
          </button>
        </div>
      </div>

      {/* POPUP: Incoming Ride Request Notification Banner (When incomingJob matches driver's vehicle) */}
      {isDriverOnline && incomingJob && (
        (() => {
          const isIncomingMatched = isVehicleMatched(incomingJob.vehicleType as any, driverVehicleType);
          const reqVehicleName = getVehicleDisplayName(incomingJob.vehicleType as any);

          return (
            <div className={`p-6 rounded-3xl border-2 shadow-2xl animate-in zoom-in-95 duration-200 ${
              isIncomingMatched
                ? 'bg-gradient-to-r from-[#17263B] via-[#101D32] to-[#0B1424] border-[#FF9800]'
                : 'bg-gradient-to-r from-rose-500/20 via-slate-900 to-slate-950 border-rose-500/60'
            }`}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className="relative">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                      isIncomingMatched ? 'bg-[#FF9800]' : 'bg-rose-400'
                    }`} />
                    <div className={`relative w-12 h-12 rounded-2xl flex items-center justify-center font-black ${
                      isIncomingMatched
                        ? 'bg-gradient-to-tr from-[#FF9800] to-[#F57C00] text-[#0B1424]'
                        : 'bg-gradient-to-tr from-[#FF9800] to-[#F57C00] text-[#0B1424]'
                    }`}>
                      <Radio className="w-6 h-6 animate-pulse" />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs uppercase tracking-wider font-mono font-black ${
                        isIncomingMatched ? 'text-[#F57C00] dark:text-[#FF9800]' : 'text-rose-400'
                      }`}>
                        🚨 INCOMING RIDE REQUEST: {reqVehicleName}
                      </span>
                      {isIncomingMatched ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-teal-700 dark:text-emerald-300 font-extrabold border border-emerald-500/30">
                          ✓ VEHICLE MATCHED ({driverProfile.vehicleModel})
                        </span>
                      ) : (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-extrabold border border-rose-500/30">
                          🚫 REQUIRES {reqVehicleName}
                        </span>
                      )}
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500 text-black font-extrabold">
                        ₹{incomingJob.fareAmount} PAYOUT
                      </span>
                    </div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white mt-1">
                      {incomingJob.packageType}
                    </h3>
                    <div className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-4 mt-1 flex-wrap">
                      <span>📍 From: <strong className="text-slate-900 dark:text-white">{incomingJob.pickupAddress}</strong></span>
                      <span>🎯 To: <strong className="text-slate-900 dark:text-white">{incomingJob.dropAddress}</strong></span>
                      <span>📦 {incomingJob.weightKg} kg &bull; {incomingJob.distanceKm} km</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {isIncomingMatched ? (
                    <button
                      type="button"
                      onClick={() => {
                        handleAcceptJob(incomingJob.id);
                      }}
                      className="py-3 px-6 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 text-black font-black text-xs rounded-xl shadow-lg shadow-emerald-500/30 flex items-center gap-2 cursor-pointer transition-transform hover:scale-105"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>ACCEPT RIDE (₹{incomingJob.fareAmount})</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDriverVehicleType(incomingJob.vehicleType as any);
                        handleAcceptJob(incomingJob.id);
                      }}
                      className="py-3 px-5 bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black text-xs rounded-xl shadow-lg shadow-[#FF9800]/25 flex items-center gap-1.5 cursor-pointer transition-transform hover:scale-105"
                    >
                      <Truck className="w-4 h-4 text-slate-900 dark:text-white" />
                      <span>Switch to {incomingJob.vehicleType} &amp; Accept</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={rejectIncomingJob}
                    className="py-3 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    Decline
                  </button>
                </div>
              </div>
            </div>
          );
        })()
      )}

      {/* KPI Earnings Cards (Live Backend Balance + Immutable Trip Ledger) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
            Today&apos;s Earnings
          </span>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-1">
            ₹{(balanceSummary?.todayEarnings ?? 0).toLocaleString('en-IN')}
          </div>
          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1 block">
            +₹{(balanceSummary?.incentivesEarned ?? driverProfile.incentivesEarned ?? 0).toLocaleString('en-IN')} total incentives
          </span>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
            This Week
          </span>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-1">
            ₹{(balanceSummary?.weeklyEarnings ?? 0).toLocaleString('en-IN')}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
            {balanceSummary?.totalCompletedTrips ?? driverProfile.totalTrips} completed trips
          </span>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
            Available Balance
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#F57C00] dark:text-[#FF9800] mt-1">
            ₹{(balanceSummary?.availableBalance ?? 0).toLocaleString('en-IN')}
          </div>
          <span className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold mt-1 block">
            Lifetime ₹{(balanceSummary?.totalEarnings ?? driverProfile.totalEarnings).toLocaleString('en-IN')}
          </span>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
            Partner Rating
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#FF9800] mt-1">
            {driverProfile.rating} ★
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
            Paid: ₹{(balanceSummary?.paidAmount ?? 0).toLocaleString('en-IN')}
          </span>
        </div>
      </div>

      {/* SECTION: LIVE BROADCAST DISPATCH RADAR */}
      <div className="p-6 bg-white dark:bg-[#101D32] rounded-3xl border-2 border-slate-200 dark:border-[#1E314D] shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-[#1E314D]">
          <div className="flex items-center gap-3">
            <span className="relative flex h-3.5 w-3.5">
              {isDriverOnline && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FF9800] opacity-75"></span>
              )}
              <span
                className={`relative inline-flex rounded-full h-3.5 w-3.5 ${
                  isDriverOnline ? 'bg-[#FF9800]' : 'bg-slate-500'
                }`}
              ></span>
            </span>
            <div>
              <h2 className="text-base font-black text-[#142033] dark:text-white flex items-center gap-2 flex-wrap">
                <span>Broadcast Dispatch Radar</span>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#FF9800]/15 text-[#F57C00] dark:text-[#FFB52E] font-bold border border-[#FF9800]/30">
                  {isDriverOnline
                    ? `${broadcastJobs.length} Request${broadcastJobs.length !== 1 ? 's' : ''} (${filterMyVehicleOnly ? driverProfile.vehicleModel : 'All Fleet'})`
                    : 'Offline — Offers Paused'}
                </span>
                {radarLoading && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#EEF2F7] dark:bg-[#17263B] text-slate-600 dark:text-[#B7C2D0] font-semibold">
                    Syncing...
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#B7C2D0]">
                {isDriverOnline
                  ? `Requests automatically dispatched to matching vehicles. First pilot to accept gets assigned.${radarLastUpdated ? ` Last synced ${new Date(radarLastUpdated).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.` : ''}`
                  : 'Go Online to receive live delivery requests matched to your approved vehicle.'}
              </p>
            </div>
          </div>

          {/* Filter Toggle */}
          <div className="flex items-center gap-1.5 p-1 bg-[#EEF2F7] dark:bg-[#0B1424] rounded-xl border border-slate-200 dark:border-[#1E314D] text-xs font-bold">
            <button
              type="button"
              onClick={() => setFilterMyVehicleOnly(true)}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                filterMyVehicleOnly
                  ? 'bg-[#FF9800] text-[#0B1424] font-black'
                  : 'text-slate-600 dark:text-[#B7C2D0] hover:text-[#142033] dark:hover:text-white'
              }`}
            >
              My Vehicle Only ({myVehicleRadarJobs.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMyVehicleOnly(false)}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                !filterMyVehicleOnly
                  ? 'bg-[#FF9800] text-[#0B1424] font-black'
                  : 'text-slate-600 dark:text-[#B7C2D0] hover:text-[#142033] dark:hover:text-white'
              }`}
            >
              All Fleet ({allFleetRadarJobs.length})
            </button>
          </div>
        </div>

        {radarError ? (
          <div className="p-6 text-center bg-rose-50 dark:bg-rose-950/30 rounded-2xl border border-rose-200 dark:border-rose-500/30 space-y-3">
            <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
            <div>
              <h3 className="font-bold text-sm text-rose-700 dark:text-rose-300">
                Dispatch Radar Sync Error
              </h3>
              <p className="text-xs text-rose-600 dark:text-rose-200/80 max-w-md mx-auto mt-1">
                {radarError}
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadDriverWorkspace({ manual: true, force: true })}
              className="px-4 py-2 rounded-xl bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-black text-xs cursor-pointer"
            >
              Retry Radar Sync
            </button>
          </div>
        ) : !isDriverOnline ? (
          <div className="p-8 text-center bg-[#EEF2F7] dark:bg-[#0B1424] rounded-2xl border border-dashed border-slate-300 dark:border-[#1E314D] space-y-3">
            <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-[#17263B] text-slate-600 dark:text-[#B7C2D0] flex items-center justify-center mx-auto">
              <Power className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#142033] dark:text-white">
                You Are Currently Offline
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#B7C2D0] max-w-md mx-auto mt-1">
                No new delivery requests are delivered while off duty. Switch back Online to resume live dispatch alerts.
              </p>
            </div>
            <button
              type="button"
              disabled={togglingDuty}
              onClick={handleDutyToggle}
              className="px-5 py-2.5 rounded-xl bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-black text-xs shadow-lg shadow-[#FF9800]/20 cursor-pointer"
            >
              {togglingDuty ? 'Going Online...' : 'Go Online Now'}
            </button>
          </div>
        ) : radarLoading && broadcastJobs.length === 0 ? (
          <div className="p-8 text-center bg-[#EEF2F7] dark:bg-[#0B1424] rounded-2xl border border-slate-200 dark:border-[#1E314D] space-y-2">
            <Radio className="w-6 h-6 text-[#FF9800] animate-spin mx-auto" />
            <p className="text-xs font-semibold text-slate-600 dark:text-[#B7C2D0]">
              Scanning live dispatch queue for {driverProfile.vehicleModel}...
            </p>
          </div>
        ) : broadcastJobs.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {broadcastJobs.map(job => {
              const isJobMatched = isVehicleMatched(job.vehicleType, driverVehicleType);
              const reqVehicleName = getVehicleDisplayName(job.vehicleType);
              const matchingApprovedVehicle = (serverDriver?.vehicles || []).find(
                (v: any) => v.kycStatus === 'APPROVED' && v.vehicleType === job.vehicleType
              );
              const offerId = dispatchOffers.find(o => o.deliveryId === job.id)?.id;
              const isBusy = processingJobId === job.id;

              return (
                <div
                  key={job.id}
                  className={`p-5 rounded-2xl border space-y-4 transition-colors shadow-lg ${
                    isJobMatched
                      ? 'bg-[#EEF2F7] dark:bg-[#0B1424] border-[#2878D0]/40 hover:border-[#2878D0]'
                      : 'bg-[#EEF2F7] dark:bg-[#0B1424] border-[#FF9800]/40 hover:border-[#FF9800]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-mono text-[#2878D0] dark:text-[#60A5FA] font-bold block">
                        {job.trackingNumber}
                      </span>
                      <h3 className="font-extrabold text-sm text-[#142033] dark:text-white mt-0.5">
                        {job.packageType}
                      </h3>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        {isJobMatched ? (
                          <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#16A36A]/15 text-[#16A36A] font-bold border border-[#16A36A]/30 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Vehicle Matched ({reqVehicleName})
                          </span>
                        ) : (
                          <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#FF9800]/15 text-[#F57C00] dark:text-[#FFB52E] font-bold border border-[#FF9800]/30 flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" /> Requires {reqVehicleName}
                          </span>
                        )}
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-white dark:bg-[#17263B] text-slate-700 dark:text-[#B7C2D0] font-mono border border-slate-200 dark:border-[#1E314D]">
                          Weight: {job.packageWeightKg || 2.5} kg
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#16A36A]/15 text-[#16A36A] font-semibold">
                          {job.distanceKm} km
                        </span>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] text-slate-500 dark:text-[#B7C2D0] block uppercase font-bold">Driver Earning</span>
                      <span className="text-lg font-black text-[#16A36A]">
                        ₹{Math.round(job.pricing?.driverEarning || job.pricing?.totalAmount || 380).toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs text-slate-700 dark:text-[#B7C2D0] bg-white dark:bg-[#17263B] p-3.5 rounded-xl border border-slate-200 dark:border-[#1E314D]">
                    <div className="flex items-start gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#16A36A] flex-shrink-0 mt-1" />
                      <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase tracking-wider text-[#16A36A] block">
                          1. Source (Pickup Location)
                        </span>
                        <span className="font-semibold text-[#142033] dark:text-white break-words block">{job.pickup.address}</span>
                      </div>
                    </div>
                    <div className="flex items-start gap-2 pt-1.5 border-t border-slate-200 dark:border-[#1E314D]">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#FF9800] flex-shrink-0 mt-1" />
                      <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase tracking-wider text-[#F57C00] dark:text-[#FF9800] block">
                          2. Destination (Drop Location)
                        </span>
                        <span className="font-semibold text-[#142033] dark:text-white break-words block">{job.drop.address}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    {isJobMatched ? (
                      <button
                        type="button"
                        disabled={Boolean(processingJobId)}
                        onClick={() => handleAcceptJob(job.id, offerId)}
                        className="flex-1 py-3 bg-[#FF9800] hover:bg-[#FFB52E] disabled:opacity-60 text-[#0B1424] font-black text-xs rounded-xl shadow-lg shadow-[#FF9800]/20 flex items-center justify-center gap-2 transition-transform hover:scale-[1.01] cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {isBusy
                            ? 'Claiming Ride...'
                            : `ACCEPT RIDE (₹${Math.round(job.pricing?.driverEarning || job.pricing?.totalAmount || 380).toLocaleString('en-IN')})`}
                        </span>
                      </button>
                    ) : matchingApprovedVehicle ? (
                      <button
                        type="button"
                        disabled={Boolean(processingJobId)}
                        onClick={() => handleAcceptJob(job.id, offerId, matchingApprovedVehicle.id)}
                        className="flex-1 py-3 bg-[#FF9800] hover:bg-[#FFB52E] disabled:opacity-60 text-[#0B1424] font-black text-xs rounded-xl shadow-lg shadow-[#FF9800]/20 flex items-center justify-center gap-1.5 transition-transform hover:scale-[1.01] cursor-pointer"
                      >
                        <Truck className="w-4 h-4" />
                        <span>{isBusy ? 'Claiming...' : `Switch to ${matchingApprovedVehicle.vehicleModel} & Accept`}</span>
                      </button>
                    ) : (
                      <span
                        className="flex-1 py-3 px-3 bg-slate-200 dark:bg-[#17263B] text-slate-600 dark:text-[#B7C2D0] font-bold text-xs rounded-xl border border-slate-300 dark:border-[#1E314D] flex items-center justify-center gap-1.5 cursor-not-allowed"
                        title={`Requires an Admin-approved ${reqVehicleName} on your account`}
                      >
                        <AlertCircle className="w-4 h-4 text-[#F57C00]" />
                        <span>Requires Approved {reqVehicleName}</span>
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(processingJobId)}
                      onClick={() => handleRejectJob(job.id, offerId)}
                      className="px-4 py-3 bg-white dark:bg-[#17263B] hover:bg-slate-100 dark:hover:bg-[#1E314D] disabled:opacity-60 text-[#142033] dark:text-white font-bold text-xs rounded-xl border border-slate-300 dark:border-[#1E314D] cursor-pointer"
                    >
                      {isBusy ? '...' : 'Reject'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 text-center bg-[#EEF2F7] dark:bg-[#0B1424] rounded-2xl border border-dashed border-slate-300 dark:border-[#1E314D] space-y-3">
            <div className="relative w-12 h-12 mx-auto flex items-center justify-center">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FF9800] opacity-40" />
              <div className="w-10 h-10 rounded-full bg-[#FF9800]/20 text-[#F57C00] dark:text-[#FF9800] flex items-center justify-center">
                <Radio className="w-5 h-5 animate-pulse" />
              </div>
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#142033] dark:text-white">
                Radar Active for {driverProfile.vehicleModel}
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#B7C2D0] max-w-md mx-auto mt-0.5">
                Listening for deliveries matched to your active vehicle. New orders appear automatically without page reloads.
              </p>
              {filterMyVehicleOnly && allFleetRadarJobs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterMyVehicleOnly(false)}
                  className="text-xs text-[#F57C00] dark:text-[#FF9800] font-bold mt-2 underline cursor-pointer"
                >
                  View {allFleetRadarJobs.length} request{allFleetRadarJobs.length === 1 ? '' : 's'} for other fleet vehicles in All Fleet
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Live Fleet Matrix Across Small to Heavy Commercial Vehicles */}
      {fleetDeliveries.length > 0 && (
        <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-[#17263B] shadow-sm space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#F57C00] dark:text-[#FF9800]" />
                <span>Linked Drivers Across All Vehicles (2-Wheeler Bikes &rarr; 14ft Heavy Trucks)</span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Live assignment status across all active vehicle classes on PORTEX Cargo
              </p>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#EEF2F7] dark:bg-[#FF9800]/15 text-[#F57C00] dark:text-[#FFB52E] border border-slate-200 dark:border-[#FF9800]/30">
              {fleetDeliveries.filter(d => d.driverId).length} / {fleetDeliveries.length} Driver Linked
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {fleetDeliveries.slice(0, 9).map(fd => (
              <div
                key={fd.id}
                className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900/80 border border-slate-200/80 dark:border-zinc-800 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[11px] text-[#F57C00] dark:text-[#FF9800]">
                    {fd.trackingNumber}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-300 font-bold text-[10px]">
                    {fd.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="font-bold text-slate-900 dark:text-white truncate">{fd.vehicleName}</div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                  {fd.pickup?.address?.split(',')[0]} &rarr; {fd.drop?.address?.split(',')[0]}
                </div>
                <div className="pt-1 border-t border-slate-200/70 dark:border-zinc-800 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700 dark:text-zinc-200 truncate">
                    {fd.driverName ? `${fd.driverName} (${fd.driverVehicleNo || 'Verified'})` : 'Assigning Pilot...'}
                  </span>
                  <Link href={`/tracking/${fd.id}`} className="text-[#F57C00] dark:text-[#FF9800] font-bold hover:underline shrink-0">
                    Track
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs navigation */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-4 sm:gap-6 text-xs font-bold overflow-x-auto pb-1">
        {[
          { id: 'trips', label: 'Active Trip & Delivery Terminal' },
          { id: 'history', label: `Completed Trip Records (${completedDeliveries.length})` },
          { id: 'earnings', label: 'Earnings & Bank Payouts' },
          { id: 'vehicle', label: 'Vehicle Management' },
          { id: 'kyc', label: 'KYC & Commercial License' },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`pb-3 transition-colors relative whitespace-nowrap ${
              activeTab === tab.id
                ? 'text-emerald-600 dark:text-emerald-400 border-b-2 border-emerald-500'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Active Trip Terminal */}
      {activeTab === 'trips' && (
        <div className="space-y-6">
          {activeTrip && activeTrip.status !== 'DELIVERED' ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white dark:bg-[#101D32] rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-[#F57C00] dark:text-[#FF9800] flex items-center justify-center font-black">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                        {activeTrip.packageType}
                      </h3>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-teal-600 dark:text-emerald-400 font-bold border border-emerald-500/30">
                        {activeTrip.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                      #{activeTrip.trackingNumber} &bull; Required Vehicle: <strong className="text-[#F57C00] dark:text-[#FF9800]">{getVehicleDisplayName(activeTrip.vehicleType)}</strong>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Link
                    href="/maps"
                    className="px-3.5 py-2 bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md shadow-[#FF9800]/20 transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Full Maps Explorer</span>
                  </Link>

                  <Link
                    href={`/tracking/${activeTrip.id}`}
                    className="px-3.5 py-2 bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md shadow-[#FF9800]/20 transition-colors"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Customer Tracker</span>
                  </Link>

                  <a
                    href={`tel:${activeTrip.drop.contactPhone}`}
                    className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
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
                    {!['ITEM_PICKED_UP', 'IN_TRANSIT', 'DELIVERED'].includes(activeTrip.status) && (
                      <div className="flex items-center gap-2">
                        <input
                          value={cancelReason}
                          onChange={e => setCancelReason(e.target.value)}
                          placeholder="Reason to release trip..."
                          className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch('/api/driver/withdraw', {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                action: 'cancelTrip',
                                deliveryId: activeTrip.id,
                                reason: cancelReason,
                              }),
                            });
                            const d = await res.json();
                            if (!res.ok) {
                              showToast(d.error || 'Could not cancel');
                              return;
                            }
                            showToast('Trip released and re-broadcasted to nearby fleet!');
                            setSosModalOpen(false);
                            loadDriverWorkspace();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#FF9800] text-[#0B1424] font-black cursor-pointer"
                        >
                          Cancel Pre-Pickup
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <select
                      value={sosSeverity}
                      onChange={e => setSosSeverity(e.target.value as any)}
                      className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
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
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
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
                  <p className="font-extrabold text-sm text-slate-900 dark:text-white">{activeTrip.pickup.contactName}</p>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{activeTrip.pickup.address}</p>
                  <div className="pt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 border-t border-emerald-500/15">
                    <span>Sender Contact: <strong className="text-slate-900 dark:text-white">{activeTrip.pickup.contactPhone}</strong></span>
                    <a
                      href={`tel:${activeTrip.pickup.contactPhone}`}
                      className="text-teal-600 dark:text-emerald-400 hover:underline font-bold flex items-center gap-1"
                    >
                      <Phone className="w-3 h-3" /> Call Source
                    </a>
                  </div>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-white to-[#EEF2F7] dark:from-[#101D32] dark:to-[#111524] border border-[#FF9800]/35 space-y-2 shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#F57C00] dark:text-[#FF9800] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      2. Destination (Drop Location)
                    </span>
                    <span className="font-mono text-[10px] text-white font-black bg-[#FF9800] px-2.5 py-0.5 rounded-lg">
                      {activeTrip.otps?.delivery?.verifiedAt ? '✓ Drop OTP Verified' : 'Ask Receiver for 4-Digit Drop OTP'}
                    </span>
                  </div>
                  <p className="font-extrabold text-sm text-slate-900 dark:text-white">{activeTrip.drop.contactName}</p>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{activeTrip.drop.address}</p>
                  <div className="pt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 border-t border-[#FF9800]/15">
                    <span>Receiver Contact: <strong className="text-slate-900 dark:text-white">{activeTrip.drop.contactPhone}</strong></span>
                    <a
                      href={`tel:${activeTrip.drop.contactPhone}`}
                      className="text-[#F57C00] dark:text-[#FF9800] hover:underline font-bold flex items-center gap-1"
                    >
                      <Phone className="w-3 h-3" /> Call Destination
                    </a>
                  </div>
                </div>
              </div>

              {/* Ola Maps Live Turn-by-Turn GPS HUD & Integrated Pickup/Drop OTP Handshake */}
              <OlaMapsNavigation
                booking={activeTrip}
                isDriverView={true}
                onPickupOtpSubmit={async (otp) => {
                  return await handleVerifyPickup(otp);
                }}
                onDropOtpSubmit={() => {
                  setPodModalOpen(true);
                  return false;
                }}
                onArrivedAtDrop={async () => {
                  await fetch(`/api/deliveries/${activeTrip.id}/telemetry`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ stage: 'OUT_FOR_DELIVERY', note: 'Driver arrived at destination' }),
                  });
                  await loadDriverWorkspace();
                  showToast('Marked arrived at destination! Complete POD & verify receiver OTP.');
                }}
              />

              <ProofOfDeliveryModal
                open={podModalOpen}
                defaultReceiverName={activeTrip.drop.contactName}
                trackingNumber={activeTrip.trackingNumber}
                onClose={() => setPodModalOpen(false)}
                onSubmit={handlePodSubmit}
              />
            </div>
          ) : (
            <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                All assigned deliveries completed!
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Keep Duty Status ON to receive incoming broadcast trip notifications when buyers place orders.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Tab: Completed Trip Records */}
      {activeTab === 'history' && (
        <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                Completed Trip Records &amp; Proof of Delivery (POD)
              </h3>
              <p className="text-xs text-slate-500">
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
                  className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-blue-600 dark:text-blue-400 text-sm">
                        {del.trackingNumber}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-teal-600 dark:text-emerald-400 font-black text-[10px] uppercase border border-emerald-500/30">
                        ✓ DELIVERED &amp; OTP VERIFIED
                      </span>
                    </div>

                    <h4 className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                      {del.packageType} &bull; {del.packageWeightKg} kg
                    </h4>

                    <div className="space-y-1 text-slate-600 dark:text-slate-300 text-[11px]">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Sender / Pickup:</span> {del.pickup.contactName} ({del.pickup.address})
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Recipient / Drop:</span> {del.drop.contactName} ({del.drop.address})
                      </div>
                    </div>

                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono pt-1">
                      POD Receiver: {del.proofOfDelivery?.receiverName || del.drop.contactName} &bull; Completed: {del.updatedAt}
                    </div>
                  </div>

                  <div className="flex flex-col sm:items-end justify-between gap-2 flex-shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-200 dark:border-slate-700">
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block sm:text-right">Driver Net Payout</span>
                      <span className="text-lg font-black text-emerald-500 block sm:text-right">
                        ₹{(del.pricing?.driverEarning ?? del.pricing?.totalAmount ?? 380).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <Link
                      href={`/tracking/${del.trackingNumber}`}
                      className="py-1.5 px-3 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-900 dark:text-white font-bold text-xs flex items-center justify-center gap-1 transition-colors"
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
        <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Pilot Fleet &amp; Transport Categories ({serverDriver?.vehicles?.length || 1} Registered)
              </h3>
              <p className="text-xs text-slate-500">
                Select or register Porter-style transport tiers for your Pilot profile. Admin RC, Insurance &amp; Fitness approval is required per vehicle.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddVehicle(!showAddVehicle)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] text-xs font-black cursor-pointer"
            >
              {showAddVehicle ? 'Close Registration Form' : '+ Register Additional Vehicle'}
            </button>
          </div>

          {/* Porter-Style Pilot Transport Categories Reference & Quick Picker */}
          <div className="space-y-3">
            <div className="p-4 rounded-2xl bg-gradient-to-b from-[#EEF2F7] via-[#F5F7FA] to-white dark:from-slate-800/90 dark:to-zinc-900 border-2 border-[#0B1424] dark:border-sky-400 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <VehicleIllustration
                  vehicleType={selectedTier.type}
                  size="lg"
                  dimensionLabel={selectedTier.dimCallout}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black text-slate-900 dark:text-white">
                      {selectedTier.name}
                    </span>
                    <Info className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    {selectedTier.badge && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-700 text-white text-[9px] font-black uppercase">
                        {selectedTier.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                    {selectedTier.spec}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddVehicle(true)}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-extrabold text-xs shadow-sm cursor-pointer"
              >
                Register {selectedTier.name}
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/40 dark:bg-slate-950/40">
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
                        ? 'bg-blue-50/80 dark:bg-[#17263B]/40'
                        : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <VehicleIllustration vehicleType={tier.type} size="sm" />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                            {tier.name}
                          </span>
                          {tier.badge && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-700 text-white text-[9px] font-black uppercase">
                              {tier.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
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
              className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-[#17263B] space-y-3 text-xs"
            >
              <h4 className="font-black text-[#F57C00] dark:text-[#FF9800] uppercase text-[11px]">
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
                  <label className="w-full py-2 px-3 rounded-xl bg-[#FF9800]/15 text-[#F57C00] dark:text-[#FFB52E] border border-[#FF9800]/30 font-bold text-center cursor-pointer">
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
                className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-3">
                  <VehicleIllustration vehicleType={veh.vehicleType} size="sm" />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-sm text-slate-900 dark:text-white">{veh.vehicleModel}</span>
                    <span className="font-mono px-2 py-0.5 rounded bg-[#FF9800]/15 text-[#F57C00] dark:text-[#FFB52E] font-bold text-[10px]">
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
                        className="px-2 py-0.5 rounded-lg bg-[#FF9800]/15 text-[#F57C00] dark:text-[#FFB52E] border border-[#FF9800]/30 font-bold text-[10px] cursor-pointer"
                      >
                        {editingVehId === veh.id ? 'Close editor' : 'Edit details'}
                      </button>
                    )}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 mt-1">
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
                      className="mt-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-[#FF9800]/50 dark:border-slate-700 space-y-2"
                    >
                      <div className="text-[10px] font-black uppercase tracking-wider text-[#F57C00] dark:text-[#FF9800]">
                        Vehicle KYC details (entered by you, verified by Admin)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold mb-1">Vehicle Model *</label>
                          <input name="vehicleModel" defaultValue={veh.vehicleModel} required className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">Registration Number *</label>
                          <input name="regNumber" defaultValue={veh.regNumber} required className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-mono uppercase" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">Vehicle Category *</label>
                          <select name="vehicleType" defaultValue={veh.vehicleType} className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]">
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
                          <input name="maxPayloadKg" type="number" min="1" defaultValue={veh.maxPayloadKg} className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-mono" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">RC Document No *</label>
                          <input name="rcNumber" defaultValue={veh.rcNumber} required className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-mono" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">Insurance Policy No</label>
                          <input name="insuranceNumber" defaultValue={veh.insuranceNumber} className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">Fitness Certificate No</label>
                          <input name="fitnessCertNo" defaultValue={veh.fitnessCertNo} className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold mb-1">PUC Certificate No</label>
                          <input name="pollutionCertNo" defaultValue={veh.pollutionCertNo} className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]" />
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
                          : 'bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424]'
                      }`}
                    >
                      {veh.isActive || serverDriver?.activeVehicleId === veh.id ? '✓ Active Vehicle' : 'Use for Dispatch'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-[#F57C00] dark:text-[#FF9800]" /> Vehicle Photographs &amp; Operating Base Address
              </span>
              <label className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black cursor-pointer">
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
                  <img key={idx} src={src} alt="Vehicle" className="w-24 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700" />
                ))}
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* Tab 3: KYC & License */}
      {activeTab === 'kyc' && (
        <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">KYC Verification Status</h3>
              <p className="text-xs text-slate-500">Reviewed by Operations Admin Compliance Desk</p>
            </div>
            <span className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${
              driverProfile.kycStatus === 'APPROVED'
                ? 'bg-emerald-500/20 text-teal-600 dark:text-emerald-400'
                : 'bg-[#FF9800]/20 text-[#F57C00] dark:text-[#FF9800]'
            }`}>
              <CheckCircle2 className="w-3.5 h-3.5" /> {driverProfile.kycStatus}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {kycDocs.length > 0 ? kycDocs.map(doc => (
              <div key={doc.id} className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <div>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{doc.docType}</span>
                  <p className="text-[11px] text-slate-500 font-mono">{doc.docNumber}</p>
                </div>
                <span className="text-emerald-500 font-bold text-xs">{doc.status}</span>
              </div>
            )) : (
              <>
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 dark:text-slate-200">Commercial Driving Licence</span>
                    <p className="text-[11px] text-slate-500">{serverDriver?.drivingLicense || 'UP32 20190048192'}</p>
                  </div>
                  <span className="text-emerald-500 font-bold text-xs">{driverProfile.kycStatus}</span>
                </div>
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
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
            className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
          >
            <div>
              <h4 className="font-black text-[#F57C00] dark:text-[#FF9800] text-[11px] uppercase tracking-wider">
                Enter / update your KYC details
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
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
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black text-xs cursor-pointer disabled:opacity-60"
            >
              {savingKyc ? 'Submitting...' : 'Save & submit for verification'}
            </button>
          </form>
        </div>
      )}

      {/* Tab 4: Earnings & Bank Payouts */}
      {activeTab === 'earnings' && (
        <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">Bank Account &amp; Settlement Ledger</h3>
              <p className="text-xs text-slate-500 font-mono">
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
              <div className="text-slate-500 dark:text-slate-400">Available Withdrawable Balance</div>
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
                className="w-32 px-3 py-2 rounded-xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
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
                <div key={w.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-950/50 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{w.referenceId}</span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">{w.bankIfsc} &bull; A/C ****{String(w.bankAccountNo || '').slice(-4)}</span>
                  </div>
                  <div className="text-right">
                    <span className="font-black text-[#F57C00] dark:text-[#FF9800] block">₹{w.amount}</span>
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
              <p className="text-slate-500 dark:text-slate-400">
                Each completed delivery immediately records Customer Fare, Commission/Charges &amp; Net Driver Earnings here.
              </p>
            ) : (
              driverEarningsLedger.map((er: any) => (
                <div
                  key={er.id}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-[#F57C00] dark:text-[#FF9800]">
                        #{er.trackingNumber}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-bold">
                        {er.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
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
              <p className="text-slate-500 dark:text-slate-400">No bank settlements processed yet.</p>
            ) : (
              payoutRecords.map(p => (
                <div key={p.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{p.referenceId}</span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">{p.bankAccount} &bull; {new Date(p.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="text-right">
                    <span className="font-black text-teal-600 dark:text-emerald-400 block">₹{p.amount.toLocaleString('en-IN')}</span>
                    <span className="text-[10px] uppercase font-bold text-[#F57C00] dark:text-[#FFB52E]">{p.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
