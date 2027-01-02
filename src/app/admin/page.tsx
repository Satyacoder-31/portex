'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Truck,
  Users,
  DollarSign,
  Download,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Settings,
  FileCheck,
  Package,
  RefreshCw,
  Tag,
  Globe,
  Crown,
  Server,
  Lock,
  LayoutGrid,
  Map as MapIcon,
  Store,
  Calendar,
  Layers,
  Wallet,
  RotateCcw,
  MessageSquare,
  FileText,
  Search,
  Bell,
  ChevronDown,
  Zap,
  UserPlus,
  Database,
  Plug,
  ArrowRight,
  KeyRound,
  Clock,
  Ban,
  Eye,
  Edit3,
  History,
  SlidersHorizontal,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import { getTabSessionToken } from '@/lib/client/tabSession';
import {
  getDeliveryStatusBadgeClasses,
  getDeliveryStatusLabel,
  isTerminalDeliveryStatus,
} from '@/lib/utils/deliveryStatus';
import AdminLiveDispatchMap from '@/components/admin/AdminLiveDispatchMap';
import VehicleIllustration from '@/components/delivery/VehicleIllustration';

type AdminTab =
  | 'overview'
  | 'dispatch_map'
  | 'customers'
  | 'drivers'
  | 'fleet'
  | 'deliveries'
  | 'marketplace'
  | 'finance'
  | 'settings'
  | 'disputes'
  | 'logs';

export default function AdminPage() {
  const { currentUser, showToast, loginUser, syncFromServer } = usePortex();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [reauthing, setReauthing] = useState(false);
  const [adminLoginEmail, setAdminLoginEmail] = useState('admin@portexlogistics.in');
  const [adminLoginPass, setAdminLoginPass] = useState('admin123');
  const [adminLogin2fa, setAdminLogin2fa] = useState('918273');
  const [showAllIntegrations, setShowAllIntegrations] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const [driverFilter, setDriverFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [driverDetailSubTab, setDriverDetailSubTab] = useState<'docs' | 'vehicles' | 'activity'>('docs');
  const [driverReviewNote, setDriverReviewNote] = useState('');
  const [viewingDocId, setViewingDocId] = useState<string | null>(null);
  const [fleetFilter, setFleetFilter] = useState<'ALL' | 'two_wheeler' | 'three_wheeler' | 'electric' | 'truck'>('ALL');
  const [fleetSearch, setFleetSearch] = useState('');
  const [editingVehicleType, setEditingVehicleType] = useState<string | null>(null);
  const [detailsVehicleType, setDetailsVehicleType] = useState<string | null>(null);
  const [pricingConfigTab, setPricingConfigTab] = useState<'vehicle_rules' | 'surcharges' | 'dynamic' | 'zones' | 'history'>('vehicle_rules');
  const [data, setData] = useState<any>(null);
  const [deliveriesList, setDeliveriesList] = useState<any[]>([]);
  const [listingsList, setListingsList] = useState<any[]>([]);
  const [moderatingListingId, setModeratingListingId] = useState<string | null>(null);
  const [reviewingSellerId, setReviewingSellerId] = useState<string | null>(null);
  const [bookingSearch, setBookingSearch] = useState('');
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState('ALL');
  const [assignDriverMap, setAssignDriverMap] = useState<Record<string, string>>({});
  const [rejectionNotes, setRejectionNotes] = useState<Record<string, string>>({});

  // Coupons / Service area quick forms
  const [couponCode, setCouponCode] = useState('');
  const [couponVal, setCouponVal] = useState(50);
  const [couponType, setCouponType] = useState<'FLAT' | 'PERCENT'>('FLAT');
  const [couponLimit, setCouponLimit] = useState(200);
  const [couponExpiry, setCouponExpiry] = useState(new Date(Date.now() + 60 * 86400 * 1000).toISOString().slice(0, 10));
  const [customerSearch, setCustomerSearch] = useState('');
  const [cityInput, setCityInput] = useState('');
  const [peakInput, setPeakInput] = useState(1.1);
  const [radiusInput, setRadiusInput] = useState(12);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, delRes, lstRes] = await Promise.all([
        fetch('/api/admin/overview', { cache: 'no-store' }),
        fetch('/api/deliveries', { cache: 'no-store' }),
        fetch('/api/listings?includeAll=true', { cache: 'no-store' }),
      ]);

      if (ovRes.status === 401 || ovRes.status === 403) {
        const err = await ovRes.json().catch(() => ({}));
        setAuthError(err.error || 'Admin authentication (role ADMIN + 2FA) required.');
        setLoading(false);
        return;
      }

      const ovData = await ovRes.json();
      if (ovData.success) {
        setAuthError(null);
        setData(ovData);
      }

      if (delRes.ok) {
        const dJson = await delRes.json();
        setDeliveriesList(dJson.deliveries || []);
      }
      if (lstRes.ok) {
        const lJson = await lstRes.json();
        setListingsList(lJson.listings || []);
      }
    } catch {
      setAuthError('Failed connecting to Admin API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  // Real-time SSE + periodic refresh so Admin Console receives every new delivery, acceptance, cancellation & completion
  useEffect(() => {
    if (typeof window === 'undefined' || authError) return;
    let sse: EventSource | null = null;
    try {
      const token = getTabSessionToken();
      const url = token
        ? `/api/realtime/stream?token=${encodeURIComponent(token)}`
        : '/api/realtime/stream';
      sse = new EventSource(url);
      const refresh = () => {
        if (!document.hidden) loadAdminData();
      };
      sse.addEventListener('delivery:update', refresh);
      sse.addEventListener('dispatch:offer', refresh);
      sse.addEventListener('driver:duty', refresh);
    } catch {}
    const pollId = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadAdminData();
    }, 10000);
    return () => {
      clearInterval(pollId);
      sse?.close();
    };
  }, [loadAdminData, authError]);

  // Pull the newest KYC submissions whenever an Operations desk is opened,
  // so accounts registered after page load still appear without a manual refresh.
  useEffect(() => {
    if (!data) return;
    loadAdminData();
    // loadAdminData is stable (useCallback) and data only gates the first paint
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    const verifySessionOnFocus = async () => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (!res.ok) return;
        const d = await res.json();
        if (!d?.authenticated || d?.user?.role !== 'ADMIN') {
          const activeRole = d?.user?.role || 'NONE';
          setAuthError(
            activeRole === 'NONE'
              ? 'Admin session signed out. Re-authenticate to continue.'
              : `Your browser session switched to '${activeRole}' (likely in another tab). Re-authenticate as Operations Admin.`
          );
        }
      } catch {}
    };
    window.addEventListener('focus', verifySessionOnFocus);
    return () => window.removeEventListener('focus', verifySessionOnFocus);
  }, []);

  const handleQuickAdminReauth = async () => {
    setReauthing(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: 'password',
          identifier: 'admin@portexlogistics.in',
          password: 'admin123',
          twoFactorCode: '918273',
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        showToast(d.error || 'Admin re-authentication failed.');
        return;
      }
      loginUser({
        id: d.user.id,
        name: d.user.fullName || 'Ops Admin',
        email: d.user.email,
        phone: d.user.phone || '+91 98111 00001',
        role: 'ADMIN',
        avatar: d.user.avatarUrl || 'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=250&q=80',
        city: d.user.city || 'Lucknow',
        isVerified: true,
        rating: 5.0,
        totalDeals: 0,
      }, d.sessionToken);
      setAuthError(null);
      await loadAdminData();
    } catch {
      showToast('Network error during Admin re-authentication.');
    } finally {
      setReauthing(false);
    }
  };

  const adminAction = async (payload: Record<string, unknown>, successMsg: string): Promise<any | null> => {
    try {
      const res = await fetch('/api/admin/overview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.success) {
        if (res.status === 401 || res.status === 403) {
          setAuthError(
            d.error ||
              'Your browser session was switched to a non-admin account in another tab. Re-authenticate as Admin.'
          );
        }
        showToast(d.error || `Admin operation failed (HTTP ${res.status}).`);
        if (res.status === 409) {
          await loadAdminData();
        }
        return null;
      }
      showToast(successMsg);
      await loadAdminData();
      return d;
    } catch {
      showToast('Network error executing admin operation. Please try again.');
      return null;
    }
  };

  const handleAdminFormLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setReauthing(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: 'password',
          identifier: adminLoginEmail.trim(),
          password: adminLoginPass,
          twoFactorCode: adminLogin2fa.trim(),
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        showToast(d.error || 'Admin sign in failed. Verify password and 2FA code.');
        return;
      }
      loginUser({
        id: d.user.id,
        name: d.user.fullName || 'Ops Admin',
        email: d.user.email,
        phone: d.user.phone || '',
        role: 'ADMIN',
        avatar: d.user.avatarUrl || '',
        city: d.user.city || 'Lucknow',
        isVerified: true,
        rating: 5,
        totalDeals: 0,
      }, d.sessionToken);
      await syncFromServer();
      setAuthError(null);
      await loadAdminData();
      showToast('Authenticated as Operations Admin.');
    } catch {
      showToast('Network error during Admin sign in.');
    } finally {
      setReauthing(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (loading && !data && !authError) {
    return (
      <div className="min-h-screen bg-[#172033] flex flex-col items-center justify-center gap-3 text-xs font-bold text-sky-400">
        <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center animate-pulse">
          <ShieldCheck className="w-5 h-5 text-blue-400" />
        </div>
        <span className="animate-pulse">Verifying Admin 2FA Session &amp; Loading Operations Data...</span>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="min-h-screen bg-[#172033] text-white flex flex-col">
        {/* Top Enterprise Brand Bar */}
        <div className="h-16 px-4 sm:px-8 border-b border-slate-800/80 bg-[#090e1e]/90 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0755C9] text-white font-black flex items-center justify-center shadow-lg shadow-[#0755C9]/30">
              P
            </div>
            <div>
              <div className="text-sm font-black tracking-tight leading-none">PORTEX</div>
              <div className="text-[11px] text-slate-400 font-semibold mt-0.5">Admin Console</div>
            </div>
          </div>
          <Link
            href="/"
            className="px-3 py-1.5 rounded-xl bg-[#12213A] hover:bg-[#1A2D4D] border border-[#1A2D4D] text-xs font-bold text-slate-300"
          >
            &larr; Back to PORTEX
          </Link>
        </div>

        {/* Centered Enterprise Admin Console Login Gate */}
        <div className="flex-1 flex items-center justify-center p-4 sm:p-8 relative overflow-hidden">
          <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[540px] h-[280px] bg-[#0755C9]/15 blur-[110px] rounded-full pointer-events-none" />

          <div className="w-full max-w-md rounded-3xl bg-[#12213A]/95 border border-[#1A2D4D] shadow-2xl p-6 sm:p-8 space-y-6 relative z-10">
            <div className="flex items-start gap-3">
              <div className="flex items-center gap-1 pt-1 shrink-0">
                <span className="w-1.5 h-6 bg-[#0755C9] rounded-full -skew-x-12 inline-block" />
                <span className="w-1.5 h-6 bg-[#4C8DF6] rounded-full -skew-x-12 inline-block" />
              </div>
              <div>
                <div className="text-[10px] font-black tracking-widest text-[#0755C9] uppercase">
                  ENTERPRISE ADMIN CONSOLE
                </div>
                <h2 className="text-2xl font-black tracking-tight text-white mt-0.5">
                  Welcome to PORTEX
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Sign in with Operations Admin credentials &amp; 2FA to unlock Fleet, KYC &amp; Escrow controls
                </p>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{authError}</span>
            </div>

            <form onSubmit={handleAdminFormLogin} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Admin Email Address
                </label>
                <input
                  type="email"
                  required
                  value={adminLoginEmail}
                  onChange={e => setAdminLoginEmail(e.target.value)}
                  placeholder="admin@portexlogistics.in"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#172033] border border-slate-700/80 text-xs text-white focus:outline-none focus:border-[#0755C9]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={adminLoginPass}
                    onChange={e => setAdminLoginPass(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#172033] border border-slate-700/80 text-xs text-white focus:outline-none focus:border-[#0755C9]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C8DF6] mb-1 flex items-center gap-1">
                    <KeyRound className="w-3 h-3" /> 2FA Code
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={adminLogin2fa}
                    onChange={e => setAdminLogin2fa(e.target.value)}
                    placeholder="918273"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#172033] border border-[#0755C9]/40 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-[#0755C9]/40"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={reauthing}
                className="w-full py-3 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white font-black text-xs shadow-lg shadow-[#0755C9]/25 flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
              >
                <span>{reauthing ? 'Authenticating Admin Session...' : 'Sign In to Admin Console'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
              <div className="p-2.5 rounded-xl bg-[#172033] border border-slate-800 text-[11px] font-mono text-sky-300 text-center">
                Sandbox Admin: admin@portexlogistics.in / admin123 &bull; 2FA: 918273
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={reauthing}
                  onClick={handleQuickAdminReauth}
                  className="py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-xs cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>1-Tap Demo Admin</span>
                </button>
                <Link
                  href="/login?next=/admin"
                  className="py-2.5 px-3 rounded-xl bg-[#131b31] hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs text-center"
                >
                  Unified Login Page
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const filteredDeliveries = deliveriesList.filter(d => {
    const q = bookingSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      String(d.trackingNumber).toLowerCase().includes(q) ||
      String(d.customerName).toLowerCase().includes(q) ||
      String(d.driverName || '').toLowerCase().includes(q) ||
      String(d.vehicleType || '').toLowerCase().includes(q) ||
      String(d.pickup?.city || '').toLowerCase().includes(q) ||
      String(d.linkedOrderId || '').toLowerCase().includes(q);
    const matchesStatus =
      deliveryStatusFilter === 'ALL'
        ? true
        : deliveryStatusFilter === 'ACTIVE'
        ? !['DELIVERED', 'CANCELLED'].includes(d.status)
        : deliveryStatusFilter === 'MARKETPLACE_LINKED'
        ? Boolean(d.linkedOrderId)
        : deliveryStatusFilter === 'PORTER_DIRECT'
        ? !d.linkedOrderId
        : d.status === deliveryStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const sidebarNavItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutGrid className="w-4 h-4" /> },
    { id: 'dispatch_map', label: 'Live Dispatch', icon: <MapIcon className="w-4 h-4" /> },
    { id: 'customers', label: 'Customers', icon: <Users className="w-4 h-4" />, badge: kpis.totalCustomers || 0 },
    { id: 'drivers', label: 'Drivers & Fleet', icon: <Truck className="w-4 h-4" /> },
    { id: 'marketplace', label: 'Marketplace', icon: <Store className="w-4 h-4" />, badge: kpis.pendingListings || 0 },
    { id: 'fleet', label: 'Pricing Engine', icon: <Tag className="w-4 h-4" /> },
    { id: 'deliveries', label: 'Deliveries', icon: <Package className="w-4 h-4" />, badge: deliveriesList.length },
    { id: 'finance', label: 'Finance & Payouts', icon: <Wallet className="w-4 h-4" /> },
    { id: 'settings', label: 'Promos & Policy', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'disputes', label: 'Disputes & Support', icon: <MessageSquare className="w-4 h-4" />, badge: (kpis.openDisputes || 0) + (kpis.openTickets || 0) },
    { id: 'logs', label: 'Audit Logs', icon: <FileText className="w-4 h-4" />, badge: (data.adminLogs || []).length },
  ];

  return (
    <div className="min-h-screen bg-[#172033] text-white flex">
      {/* Left Persistent Dark Sidebar */}
      <aside className="hidden lg:flex lg:w-60 xl:w-64 shrink-0 flex-col bg-[#12213A] border-r border-slate-800/80 justify-between py-5 px-3">
        <div className="space-y-6">
          {/* Sidebar Brand Header */}
          <div className="flex items-center gap-3 px-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0755C9] text-white font-black text-base flex items-center justify-center shadow-lg shadow-[#0755C9]/30">
              P
            </div>
            <div>
              <div className="text-sm font-black tracking-tight leading-none text-white">PORTEX</div>
              <div className="text-[11px] text-slate-400 font-medium mt-0.5">Admin Console</div>
            </div>
          </div>

          {/* Primary Nav */}
          <nav className="space-y-1">
            {sidebarNavItems.map(item => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white shadow-md shadow-[#0755C9]/20 font-bold'
                      : 'text-[#B7C2D0] hover:text-white hover:bg-[#1A2D4D]/70'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      active ? 'bg-[#172033]/15 text-[#172033]' : 'bg-[#1A2D4D] text-[#B7C2D0] border border-[#1A2D4D]'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Utility Links */}
        <div className="pt-4 border-t border-slate-800/80 space-y-1">
          <button
            type="button"
            onClick={() => {
              setTab('overview');
              setShowAllIntegrations(true);
            }}
            className="w-full px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800/50 flex items-center gap-2.5 cursor-pointer"
          >
            <Plug className="w-4 h-4" />
            <span>Integrations</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className="w-full px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800/50 flex items-center gap-2.5 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span>Settings</span>
          </button>

          <div className="mt-2 p-2.5 rounded-xl bg-[#172033] border border-slate-800/90 flex items-center gap-2.5">
            <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="text-[11px] font-bold text-white">System Healthy</div>
              <div className="text-[10px] text-slate-400 truncate">All services operational</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Fluid Enterprise Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Global Search + User Bar */}
        <header className="h-16 px-4 sm:px-6 border-b border-slate-800/80 bg-[#12213A]/90 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
            <input
              ref={searchInputRef}
              type="text"
              value={globalQuery}
              onChange={e => {
                setGlobalQuery(e.target.value);
                setBookingSearch(e.target.value);
                setCustomerSearch(e.target.value);
              }}
              placeholder="Search users, bookings, vehicles, listings..."
              className="w-full pl-9 pr-16 py-2 rounded-xl bg-[#1A2D4D] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#0755C9]"
            />
            <span className="hidden sm:inline-block absolute right-2.5 top-1.5 px-2 py-0.5 rounded-md bg-[#1A2D4D] border border-slate-700/70 text-[10px] font-mono text-slate-400">
              Ctrl + K
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTab('disputes')}
              className="relative p-2 rounded-xl bg-[#1A2D4D] border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
              title="Open Disputes & Alerts"
            >
              <Bell className="w-4 h-4" />
              {((kpis.openDisputes || 0) + (kpis.pendingListings || 0)) > 0 && (
                <span className="w-2 h-2 rounded-full bg-blue-500 absolute top-1.5 right-1.5" />
              )}
            </button>

            <div className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-2xl bg-[#1A2D4D] border border-slate-800">
              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#0755C9] to-[#0645A5] text-white flex items-center justify-center text-xs font-black">
                {(currentUser?.name || 'S')[0].toUpperCase()}
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <div className="text-xs font-bold text-white truncate max-w-[110px]">
                  {(currentUser?.name || 'Siddharth').split(' ')[0]}
                </div>
                <div className="text-[10px] text-slate-400">Admin Console</div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
            </div>
          </div>
        </header>

        <div className="p-4 sm:p-6 lg:p-7 pb-24 space-y-5">
          {/* Welcome Hero Banner */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="hidden sm:flex items-center gap-1 pt-2 shrink-0">
                <span className="w-2 h-7 bg-[#0755C9] rounded-full -skew-x-12 inline-block" />
                <span className="w-2 h-7 bg-[#4C8DF6] rounded-full -skew-x-12 inline-block" />
              </div>
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  ENTERPRISE ADMIN CONSOLE
                </div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                  Welcome to PORTEX
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Operations, Fleet Pricing, KYC &amp; Financial Ledger
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <a
                href="/api/admin/overview?export=csv&dataset=deliveries"
                className="px-4 py-2.5 rounded-xl bg-[#1A2D4D] hover:bg-slate-800 border border-slate-700/80 text-white font-bold text-xs flex items-center gap-2"
              >
                <Download className="w-3.5 h-3.5 text-slate-300" />
                <span>Export Deliveries CSV</span>
              </a>
              <button
                type="button"
                onClick={loadAdminData}
                className="px-4 py-2.5 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white font-black text-xs flex items-center gap-1.5 shadow-lg shadow-[#0755C9]/25 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          {/* 2x4 KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 text-xs">
            {[
              {
                label: 'Total Users',
                value: kpis.totalUsers ?? 0,
                sub: `${kpis.totalCustomers || 0} Customers`,
                trend: '+12%',
                iconBg: 'bg-blue-500/15 border-blue-500/30 text-blue-400',
                icon: <Users className="w-5 h-5" />,
              },
              {
                label: 'Drivers & Sellers',
                value: `${kpis.totalDrivers || 0} / ${kpis.totalSellers || 0}`,
                sub: `${kpis.pendingDriverKyc || 0} Driver KYC Pending`,
                iconBg: 'bg-[#0755C9]/15 border-[#0755C9]/30 text-[#4C8DF6]',
                icon: <Truck className="w-5 h-5" />,
              },
              {
                label: 'Bookings',
                value: `${kpis.activeDeliveries || 0} / ${kpis.completedDeliveries || 0}`,
                sub: `${kpis.cancelledDeliveries || 0} Cancelled`,
                iconBg: 'bg-sky-500/15 border-sky-500/30 text-sky-300',
                icon: <Calendar className="w-5 h-5" />,
              },
              {
                label: 'Gross Merchandise Value',
                value: `₹${Number(kpis.gmvTotal || 0).toLocaleString('en-IN')}`,
                sub: `Today: ₹${Number(kpis.todayRevenue || 0).toLocaleString('en-IN')} • Month: ₹${Number(kpis.monthlyRevenue || 0).toLocaleString('en-IN')}`,
                iconBg: 'bg-[#0755C9]/15 border-[#0755C9]/30 text-[#4C8DF6]',
                icon: <Layers className="w-5 h-5" />,
              },
              {
                label: 'Driver Payouts',
                value: `₹${Number(kpis.totalPayouts || 0).toLocaleString('en-IN')}`,
                sub: 'Ledger Settlements',
                iconBg: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400',
                icon: <Wallet className="w-5 h-5" />,
              },
              {
                label: 'Held Escrow Balance',
                value: `₹${Number(kpis.heldEscrow || 0).toLocaleString('en-IN')}`,
                sub: 'Buyer Protection Hold',
                iconBg: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400',
                icon: <ShieldCheck className="w-5 h-5" />,
              },
              {
                label: 'Marketplace Listings',
                value: kpis.totalListings ?? 0,
                sub: `${kpis.pendingListings || 0} Pending Approval`,
                iconBg: 'bg-[#0755C9]/15 border-[#0755C9]/30 text-[#4C8DF6]',
                icon: <Store className="w-5 h-5" />,
              },
              {
                label: 'Refunds Processed',
                value: `₹${Number(kpis.totalRefunds || 0).toLocaleString('en-IN')}`,
                sub: `${kpis.openDisputes || 0} Open Disputes`,
                valueColor: 'text-rose-400',
                iconBg: 'bg-slate-700/30 border-slate-600/40 text-slate-300',
                icon: <RotateCcw className="w-5 h-5" />,
              },
            ].map((k, idx) => (
              <div
                key={idx}
                className="p-4 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 hover:border-slate-700 transition-colors flex items-center gap-3.5"
              >
                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${k.iconBg}`}>
                  {k.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-semibold text-slate-400 block truncate">{k.label}</span>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className={`text-xl font-black tracking-tight ${k.valueColor || 'text-white'}`}>
                      {k.value}
                    </span>
                    {k.trend && (
                      <span className="text-[10px] font-bold text-emerald-400">{k.trend}</span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 block truncate mt-0.5">{k.sub}</span>
                </div>
              </div>
            ))}
          </div>

          {/* 3-Column Bento: Revenue Overview + System & Integrations + Quick Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Revenue Overview Spline Card */}
            <div className="lg:col-span-5 p-5 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-white flex items-center gap-2">
                  <TrendingUpPlaceholder /> Revenue Overview
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-[#1A2D4D] border border-slate-800 text-[10px] font-bold text-slate-300">
                  This Month
                </span>
              </div>
              <div className="flex items-baseline gap-2.5">
                <span className="text-2xl font-black text-white">
                  ₹{Number(kpis.monthlyRevenue || kpis.gmvTotal || 0).toLocaleString('en-IN')}
                </span>
                <span className="text-[11px] font-bold text-emerald-400">+18.4% vs last month</span>
              </div>
              <div className="pt-1">
                <svg viewBox="0 0 360 110" className="w-full h-28 overflow-visible" aria-hidden="true">
                  <defs>
                    <linearGradient id="portexRevFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0755C9" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#0755C9" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="25" x2="360" y2="25" stroke="#1e293b" strokeDasharray="3 3" strokeWidth="1" />
                  <line x1="0" y1="55" x2="360" y2="55" stroke="#1e293b" strokeDasharray="3 3" strokeWidth="1" />
                  <line x1="0" y1="85" x2="360" y2="85" stroke="#1e293b" strokeDasharray="3 3" strokeWidth="1" />
                  <path
                    d="M 8 92 C 38 66, 62 66, 88 76 C 118 86, 134 52, 166 56 C 194 60, 210 42, 236 44 C 266 46, 286 24, 314 26 C 332 28, 342 18, 352 14 L 352 102 L 8 102 Z"
                    fill="url(#portexRevFill)"
                  />
                  <path
                    d="M 8 92 C 38 66, 62 66, 88 76 C 118 86, 134 52, 166 56 C 194 60, 210 42, 236 44 C 266 46, 286 24, 314 26 C 332 28, 342 18, 352 14"
                    fill="none"
                    stroke="#4C8DF6"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <circle cx="352" cy="14" r="5" fill="#60a5fa" opacity="0.35" />
                  <circle cx="352" cy="14" r="3" fill="#ffffff" />
                </svg>
                <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-1">
                  <span>Dec 1</span><span>Dec 7</span><span>Dec 14</span><span>Dec 21</span><span>Today</span>
                </div>
              </div>
            </div>

            {/* System & Integrations Card */}
            <div className="lg:col-span-4 p-5 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-sky-400" /> System &amp; Integrations
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllIntegrations(prev => !prev)}
                  className="text-[11px] font-bold text-blue-400 hover:underline cursor-pointer"
                >
                  {showAllIntegrations ? 'Compact' : 'View All →'}
                </button>
              </div>
              <div className="space-y-2 text-xs">
                {[
                  { name: 'Ola Krutrim Maps API', ok: data.integrations?.olaMaps, icon: <MapIcon className="w-3.5 h-3.5 text-sky-400" /> },
                  { name: 'PostgreSQL / Cloud DB', ok: data.integrations?.postgresDatabase, icon: <Database className="w-3.5 h-3.5 text-[#4C8DF6]" /> },
                  { name: 'Razorpay Payments & Webhooks', ok: data.integrations?.razorpay, icon: <Zap className="w-3.5 h-3.5 text-amber-400" /> },
                  ...(showAllIntegrations
                    ? [
                        { name: 'Google OAuth Sign-In', ok: data.integrations?.googleOAuth, icon: <Globe className="w-3.5 h-3.5 text-emerald-400" /> },
                        { name: 'SMS / OTP Gateway', ok: data.integrations?.smsGateway, icon: <PhoneIconPlaceholder /> },
                      ]
                    : []),
                ].map((int, idx) => (
                  <div key={idx} className="px-3 py-2.5 rounded-xl bg-[#12213A] border border-slate-800/80 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-semibold text-slate-200 truncate">
                      {int.icon}
                      <span className="truncate">{int.name}</span>
                    </span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                      int.ok ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-blue-500/15 text-sky-300 border border-sky-500/30'
                    }`}>
                      {int.ok ? 'LIVE' : 'SANDBOX'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Actions 2x2 Grid */}
            <div className="lg:col-span-3 p-5 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 space-y-3">
              <span className="text-xs font-extrabold text-white flex items-center gap-2">
                <Zap className="w-4 h-4 text-sky-400" /> Quick Actions
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { label: 'Customers', icon: <UserPlus className="w-4 h-4 text-sky-400" />, target: 'customers' as AdminTab, cls: 'from-blue-500/15 to-[#4C8DF6]/20 border-blue-500/30' },
                  { label: 'Verify KYC', icon: <ShieldCheck className="w-4 h-4 text-emerald-400" />, target: 'drivers' as AdminTab, cls: 'from-emerald-500/15 to-teal-500/10 border-emerald-500/30' },
                  { label: 'Approve Listings', icon: <Store className="w-4 h-4 text-[#4C8DF6]" />, target: 'marketplace' as AdminTab, cls: 'from-[#4C8DF6]/20 to-[#4C8DF6]/20 border-[#0755C9]/30' },
                  { label: 'Process Payout', icon: <Wallet className="w-4 h-4 text-amber-400" />, target: 'finance' as AdminTab, cls: 'from-amber-500/15 to-orange-500/10 border-amber-500/30' },
                ].map(qa => (
                  <button
                    key={qa.label}
                    type="button"
                    onClick={() => setTab(qa.target)}
                    className={`p-3 rounded-xl bg-gradient-to-br ${qa.cls} border hover:scale-[1.02] transition-transform flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer`}
                  >
                    {qa.icon}
                    <span className="text-[11px] font-bold text-slate-200">{qa.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Analytics Chart: Vehicle Class Revenue & Utilization */}
          <div className="p-5 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">Vehicle Class GMV &amp; Utilization Analytics</h3>
              <span className="text-[11px] font-mono text-sky-400">
                Pricing Config v{data.settings?.pricingVersion || 1} &bull; Commission {data.settings?.deliveryCommissionPercent || 12.5}%
              </span>
            </div>
            <div className="space-y-2.5 text-xs">
              {(data.vehicleRevenueBreakdown || []).map((row: any) => {
                const maxGmv = Math.max(1, ...(data.vehicleRevenueBreakdown || []).map((r: any) => Number(r.gmv || 0)));
                const pct = Math.max(4, Math.round((Number(row.gmv || 0) / maxGmv) * 100));
                return (
                  <div key={row.vehicleType} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-200">{row.name}</span>
                      <span className="font-mono text-emerald-400">{row.bookingsCount} trips &bull; ₹{Number(row.gmv || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-[#172033] overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-[#0755C9] via-[#4C8DF6] to-[#0645A5]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* LIVE DISPATCH MAP */}
      {tab === 'dispatch_map' && (
        <AdminLiveDispatchMap
          drivers={data.drivers || []}
          deliveries={deliveriesList}
          onAssignDriver={async (deliveryId, driverUserId) => {
            await fetch('/api/deliveries', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: deliveryId, driverId: driverUserId }),
            });
            showToast('Driver assigned on Live Dispatch Map!');
            loadAdminData();
          }}
        />
      )}

      {/* CUSTOMER MANAGEMENT */}
      {tab === 'customers' && (
        <div className="space-y-4 text-xs">
          <input
            type="text"
            value={customerSearch}
            onChange={e => setCustomerSearch(e.target.value)}
            placeholder="Search customers by name, email or phone..."
            className="w-full sm:w-96 px-4 py-2.5 rounded-xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 text-[#172033] dark:text-white"
          />
          <div className="space-y-2.5">
            {(data.users || [])
              .filter((u: any) => u.role !== 'ADMIN')
              .filter((u: any) => {
                const q = customerSearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  String(u.fullName || '').toLowerCase().includes(q) ||
                  String(u.email || '').toLowerCase().includes(q) ||
                  String(u.phone || '').toLowerCase().includes(q)
                );
              })
              .map((u: any) => {
                const userBookings = deliveriesList.filter(d => d.customerId === u.id).length;
                const userTickets = (data.supportTickets || []).filter((t: any) => t.userId === u.id).length;
                return (
                  <div key={u.id} className="p-4 rounded-2xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-sm text-[#172033] dark:text-white">{u.fullName}</span>
                        <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-slate-700 dark:text-zinc-300 font-bold text-[10px]">{u.role}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${u.isSuspended ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-teal-600 dark:text-emerald-400'}`}>
                          {u.isSuspended ? 'SUSPENDED' : 'ACTIVE'}
                        </span>
                      </div>
                      <div className="text-[#526075] dark:text-zinc-400 mt-1">
                        {u.email} &bull; {u.phone} &bull; Bookings: <strong className="text-white">{userBookings}</strong> &bull; Wallet: <strong className="text-teal-600 dark:text-emerald-400">₹{u.walletBalance}</strong> &bull; Points: <strong className="text-[#0645A5] dark:text-[#4C8DF6]">{u.loyaltyPoints || 0}</strong> &bull; Tickets: {userTickets}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        adminAction(
                          { action: 'toggleCustomerStatus', userId: u.id, suspend: !u.isSuspended },
                          `${u.isSuspended ? 'Reactivated' : 'Suspended'} ${u.fullName}`
                        )
                      }
                      className={`px-3.5 py-2 rounded-xl font-black cursor-pointer ${
                        u.isSuspended
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-black'
                          : 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40'
                      }`}
                    >
                      {u.isSuspended ? 'Reactivate Account' : 'Suspend Account'}
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* 2. DRIVERS & FLEET: MASTER-DETAIL KYC & VEHICLE VERIFICATION */}
      {tab === 'drivers' && (() => {
        const allDrivers = [...(data.drivers || [])].sort((a: any, b: any) => {
          const rank = (s: string) =>
            s === 'PENDING_REVIEW' || s === 'UNDER_REVIEW' ? 0 : s === 'REJECTED' || s === 'SUSPENDED' ? 1 : 2;
          const diff = rank(a.kycStatus) - rank(b.kycStatus);
          if (diff !== 0) return diff;
          return new Date(b.createdAt || b.updatedAt || 0).getTime() - new Date(a.createdAt || a.updatedAt || 0).getTime();
        });
        const pendingDriversCount = allDrivers.filter((d: any) => d.kycStatus === 'PENDING_REVIEW' || d.kycStatus === 'UNDER_REVIEW').length;
        const approvedDriversCount = allDrivers.filter((d: any) => d.kycStatus === 'APPROVED').length;
        const rejectedDriversCount = allDrivers.filter((d: any) => d.kycStatus === 'REJECTED' || d.kycStatus === 'SUSPENDED').length;

        const q = globalQuery.trim().toLowerCase();
        const filteredDrivers = allDrivers.filter((d: any) => {
          if (driverFilter === 'PENDING' && d.kycStatus !== 'PENDING_REVIEW' && d.kycStatus !== 'UNDER_REVIEW') return false;
          if (driverFilter === 'APPROVED' && d.kycStatus !== 'APPROVED') return false;
          if (driverFilter === 'REJECTED' && d.kycStatus !== 'REJECTED' && d.kycStatus !== 'SUSPENDED') return false;
          if (!q) return true;
          return (
            String(d.fullName || '').toLowerCase().includes(q) ||
            String(d.id || '').toLowerCase().includes(q) ||
            String(d.vehicleRegNumber || '').toLowerCase().includes(q) ||
            String(d.phone || '').toLowerCase().includes(q)
          );
        });

        const activeDriver =
          filteredDrivers.find((d: any) => d.id === selectedDriverId) ||
          filteredDrivers[0] ||
          allDrivers[0] ||
          null;
        const activeDocs = activeDriver
          ? (data.kycDocuments || []).filter((doc: any) => doc.userId === activeDriver.userId)
          : [];
        const activeDriverTrips = activeDriver
          ? deliveriesList.filter((del: any) => del.driverId === activeDriver.userId)
          : [];

        const docSlots = [
          { key: 'VEHICLE_RC', label: 'Vehicle RC', num: activeDriver?.rcNumber || 'Pending' },
          { key: 'DRIVING_LICENSE', label: 'Driving Licence', num: activeDriver?.drivingLicense || 'Pending' },
          { key: 'PAN_CARD', label: 'PAN', num: activeDriver?.panNumber || 'Pending' },
          { key: 'AADHAAR', label: 'Aadhaar', num: activeDriver?.aadhaarMasked || 'Pending' },
        ];

        return (
        <div className="space-y-5 text-xs">
          {/* Header Row */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Drivers &amp; Fleet</div>
                <h2 className="text-xl font-black text-white">Driver KYC &amp; Vehicle Verification</h2>
                <p className="text-[11px] text-slate-400">Review, verify and manage driver registrations and their vehicles.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <a
                href="/api/admin/overview?export=csv&dataset=deliveries"
                className="px-3.5 py-2 rounded-xl bg-[#1A2D4D] hover:bg-slate-800 border border-slate-700/80 text-white font-bold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </a>
              <Link
                href="/login?tab=register&role=DRIVER"
                className="px-4 py-2 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white font-black flex items-center gap-1.5 shadow-lg shadow-[#0755C9]/25"
              >
                + Add Driver
              </Link>
            </div>
          </div>

          {/* 4 Driver KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              { label: 'Total Drivers', val: allDrivers.length, badge: '+12%', icon: <Users className="w-5 h-5" />, cls: 'bg-blue-500/15 border-blue-500/30 text-blue-400' },
              { label: 'KYC Approved', val: approvedDriversCount, icon: <ShieldCheck className="w-5 h-5" />, cls: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400' },
              { label: 'Pending Review', val: pendingDriversCount, icon: <Clock className="w-5 h-5" />, cls: 'bg-amber-500/15 border-amber-500/30 text-amber-400' },
              { label: 'Rejected / Suspended', val: rejectedDriversCount, icon: <Ban className="w-5 h-5" />, cls: 'bg-rose-500/15 border-rose-500/30 text-rose-400' },
            ].map(card => (
              <div key={card.label} className="p-4 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 flex items-center gap-3.5">
                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${card.cls}`}>
                  {card.icon}
                </div>
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-xl font-black text-white">{card.val}</span>
                    {card.badge && <span className="text-[10px] font-bold text-emerald-400">{card.badge}</span>}
                  </div>
                  <span className="text-[11px] text-slate-400 font-semibold">{card.label}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Two-Column Master-Detail Driver Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Driver Queue List */}
            <div className="lg:col-span-5 p-4 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'ALL', label: `All (${allDrivers.length})` },
                  { id: 'PENDING', label: `Pending (${pendingDriversCount})` },
                  { id: 'APPROVED', label: `Approved (${approvedDriversCount})` },
                  { id: 'REJECTED', label: `Rejected (${rejectedDriversCount})` },
                ] as const).map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDriverFilter(f.id)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                      driverFilter === f.id
                        ? 'bg-[#0755C9] text-white border-[#0755C9]'
                        : 'bg-[#12213A] text-slate-300 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {filteredDrivers.map((drv: any) => {
                  const isSel = activeDriver?.id === drv.id;
                  const isApproved = drv.kycStatus === 'APPROVED';
                  const isPending = drv.kycStatus === 'PENDING_REVIEW' || drv.kycStatus === 'UNDER_REVIEW';
                  return (
                    <button
                      key={drv.id}
                      type="button"
                      onClick={() => {
                        setSelectedDriverId(drv.id);
                        setViewingDocId(null);
                      }}
                      className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer ${
                        isSel
                          ? 'bg-[#1A2D4D] border-[#0755C9] shadow-md shadow-[#0755C9]/15'
                          : 'bg-[#12213A] border-slate-800/80 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#172033] to-[#1A2D4D] flex items-center justify-center font-black text-white shrink-0">
                          {(drv.fullName || 'D')[0].toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">{drv.fullName}</div>
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            {drv.id} &bull; {drv.vehicleRegNumber}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                            isApproved
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : isPending
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {isApproved ? 'Approved' : isPending ? 'Pending' : drv.kycStatus}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                      </div>
                    </button>
                  );
                })}
                {filteredDrivers.length === 0 && (
                  <div className="p-6 text-center text-slate-400">No drivers match this filter.</div>
                )}
              </div>
              <div className="text-[10px] text-slate-500 pt-1">
                Showing {filteredDrivers.length} of {allDrivers.length} drivers
              </div>
            </div>

            {/* Right Driver Verification Detail Desk */}
            {activeDriver && (
              <div className="lg:col-span-7 p-5 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 space-y-4">
                {/* Driver Profile Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#172033] to-[#1A2D4D] flex items-center justify-center text-base font-black text-white">
                      {(activeDriver.fullName || 'D')[0].toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-black text-white">{activeDriver.fullName}</h3>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                            activeDriver.kycStatus === 'APPROVED'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : activeDriver.kycStatus === 'PENDING_REVIEW' || activeDriver.kycStatus === 'UNDER_REVIEW'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-rose-500/20 text-rose-400'
                          }`}
                        >
                          {activeDriver.kycStatus}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                        Driver ID: {activeDriver.id} &bull; Trips: {activeDriver.totalTrips || 0}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-slate-300">
                    <span>{activeDriver.phone}</span>
                    <span className="flex items-center gap-1 text-slate-400">
                      <MapIcon className="w-3.5 h-3.5 text-sky-400" />
                      {activeDriver.preferredArea || 'Lucknow'}
                    </span>
                  </div>
                </div>

                {/* Sub-tabs: KYC Documents | Vehicle Details | Activity & History */}
                <div className="flex flex-wrap gap-2">
                  {([
                    { id: 'docs', label: 'KYC Documents' },
                    { id: 'vehicles', label: `Vehicle Details (${(activeDriver.vehicles || []).length || 1})` },
                    { id: 'activity', label: `Activity & History (${activeDriverTrips.length})` },
                  ] as const).map(st => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setDriverDetailSubTab(st.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        driverDetailSubTab === st.id
                          ? 'bg-[#0755C9] text-white'
                          : 'bg-[#12213A] text-slate-400 hover:text-white border border-slate-800'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                {/* Sub-Tab 1: KYC Documents */}
                {driverDetailSubTab === 'docs' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {docSlots.map(slot => {
                        const matched = activeDocs.find((d: any) =>
                          String(d.docType || '').toUpperCase().includes(slot.key.split('_')[0])
                        );
                        const statusText = matched?.status === 'APPROVED' || activeDriver.kycStatus === 'APPROVED' ? 'Verified' : matched?.status || 'Pending';
                        const isOpen = viewingDocId === slot.key;
                        return (
                          <div
                            key={slot.key}
                            className={`p-3 rounded-xl border space-y-2 ${
                              statusText === 'Verified'
                                ? 'bg-emerald-950/35 border-emerald-500/35'
                                : 'bg-[#12213A] border-slate-800'
                            }`}
                          >
                            <div className="font-bold text-white flex items-center gap-1.5">
                              <FileCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                              <span className="truncate">{slot.label}</span>
                            </div>
                            <div className={`text-[11px] font-bold flex items-center gap-1 ${statusText === 'Verified' ? 'text-emerald-400' : 'text-amber-300'}`}>
                              <CheckCircle2 className="w-3 h-3" /> {statusText}
                            </div>
                            <button
                              type="button"
                              onClick={() => setViewingDocId(isOpen ? null : slot.key)}
                              className="w-full py-1 rounded-lg bg-[#1A2D4D] hover:bg-slate-800 border border-slate-700/80 text-[10px] font-bold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" /> {isOpen ? 'Hide' : 'View'}
                            </button>
                            {isOpen && (
                              <div className="text-[10px] font-mono text-sky-300 break-all pt-1 border-t border-slate-800">
                                {matched?.docNumber || slot.num}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Verification Summary + Vehicle Information */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl bg-[#12213A] border border-slate-800 space-y-2">
                        <div className="font-bold text-white flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-sky-400" /> Verification Summary
                        </div>
                        <div className="space-y-1.5 text-[11px]">
                          {[
                            { k: 'Driver KYC', v: activeDriver.kycStatus },
                            { k: 'Vehicle RC', v: activeDriver.rcNumber || 'Submitted' },
                            { k: 'Driving Licence', v: activeDriver.drivingLicense || 'Submitted' },
                            { k: 'PAN', v: activeDriver.panNumber || 'Submitted' },
                            { k: 'Aadhaar', v: activeDriver.aadhaarMasked || 'Submitted' },
                          ].map(row => (
                            <div key={row.k} className="flex justify-between gap-2">
                              <span className="text-slate-400">{row.k}</span>
                              <span className="font-bold text-emerald-400 font-mono truncate max-w-[150px]">{row.v}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#12213A] border border-slate-800 space-y-2">
                        <div className="font-bold text-white flex items-center gap-1.5">
                          <Truck className="w-4 h-4 text-sky-400" /> Vehicle Information
                        </div>
                        <div className="space-y-1.5 text-[11px]">
                          <div className="flex justify-between"><span className="text-slate-400">Registered Vehicle</span><strong className="text-white">{activeDriver.vehicleModel || activeDriver.vehicleType}</strong></div>
                          <div className="flex justify-between"><span className="text-slate-400">Vehicle Number</span><strong className="font-mono text-sky-300">{activeDriver.vehicleRegNumber}</strong></div>
                          <div className="flex justify-between"><span className="text-slate-400">Category</span><strong className="text-white">{activeDriver.vehicleType}</strong></div>
                          <div className="flex justify-between"><span className="text-slate-400">Max Load</span><strong className="text-white">{activeDriver.maxPayloadKg || 750} kg</strong></div>
                          <div className="flex justify-between"><span className="text-slate-400">Fitness Cert</span><strong className="font-mono text-slate-300">{activeDriver.fitnessCertNo || 'Verified'}</strong></div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Sub-Tab 2: Multi-Vehicle Approval Desk */}
                {driverDetailSubTab === 'vehicles' && (
                  <div className="space-y-2.5">
                    {Array.isArray(activeDriver.vehicles) && activeDriver.vehicles.length > 0 ? (
                      activeDriver.vehicles.map((veh: any) => (
                        <div key={veh.id} className="p-3.5 rounded-xl bg-[#12213A] border border-slate-800 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <VehicleIllustration vehicleType={veh.vehicleType} size="sm" />
                              <div>
                                <div className="font-black text-white">{veh.vehicleModel}</div>
                                <div className="font-mono text-[10px] text-sky-400">{veh.regNumber} &bull; Max {veh.maxPayloadKg} kg</div>
                              </div>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                              veh.kycStatus === 'APPROVED'
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : veh.kycStatus === 'REJECTED'
                                ? 'bg-rose-500/20 text-rose-400'
                                : 'bg-amber-500/20 text-amber-400'
                            }`}>
                              {veh.kycStatus}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            RC: {veh.rcNumber} &bull; Ins: {veh.insuranceNumber} &bull; Fit: {veh.fitnessCertNo}
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <input
                              type="text"
                              placeholder="Review note / rejection reason..."
                              value={rejectionNotes[veh.id] || ''}
                              onChange={e => setRejectionNotes(p => ({ ...p, [veh.id]: e.target.value }))}
                              className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg bg-[#12213A] border border-slate-700 text-[11px] text-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                adminAction(
                                  {
                                    action: 'reviewDriverVehicle',
                                    userId: activeDriver.userId,
                                    vehicleId: veh.id,
                                    decision: 'APPROVED',
                                    notes: rejectionNotes[veh.id],
                                  },
                                  `Approved ${veh.vehicleModel} (${veh.regNumber})`
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black text-[11px] cursor-pointer"
                            >
                              Approve Vehicle
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                adminAction(
                                  {
                                    action: 'reviewDriverVehicle',
                                    userId: activeDriver.userId,
                                    vehicleId: veh.id,
                                    decision: 'REJECTED',
                                    notes: rejectionNotes[veh.id] || 'Vehicle documents incomplete/rejected',
                                  },
                                  `Rejected ${veh.vehicleModel} (${veh.regNumber})`
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/30 font-bold text-[11px] cursor-pointer"
                            >
                              Reject Vehicle
                            </button>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="p-4 rounded-xl bg-[#12213A] border border-slate-800 text-slate-400">
                        Primary Vehicle: <strong className="text-white">{activeDriver.vehicleModel}</strong> ({activeDriver.vehicleRegNumber})
                      </div>
                    )}
                  </div>
                )}

                {/* Sub-Tab 3: Activity & History */}
                {driverDetailSubTab === 'activity' && (
                  <div className="space-y-2">
                    <div className="p-3 rounded-xl bg-[#12213A] border border-slate-800 flex justify-between">
                      <span className="text-slate-400">Total Trips Completed</span>
                      <strong className="text-white">{activeDriver.totalTrips || 0} &bull; Earnings: ₹{activeDriver.totalEarnings || 0}</strong>
                    </div>
                    {activeDriverTrips.map((tr: any) => (
                      <div key={tr.id} className="p-3 rounded-xl bg-[#12213A] border border-slate-800 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-sky-400">#{tr.trackingNumber}</div>
                          <div className="text-[11px] text-slate-300 truncate">{tr.pickup?.address} &rarr; {tr.drop?.address}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-bold shrink-0">
                          {tr.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Bottom Reviewer Notes + Approve / Reject / Suspend Bar */}
                <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="relative flex-1">
                    <Edit3 className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5" />
                    <input
                      type="text"
                      value={driverReviewNote}
                      onChange={e => setDriverReviewNote(e.target.value)}
                      placeholder="Reviewer Notes: All documents verified..."
                      className="w-full pl-3 pr-8 py-2 rounded-xl bg-[#12213A] border border-slate-800 text-xs text-white"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        adminAction(
                          { action: 'reviewDriverKyc', userId: activeDriver.userId, decision: 'APPROVED', notes: driverReviewNote },
                          `Approved ${activeDriver.fullName}`
                        )
                      }
                      className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black cursor-pointer flex items-center gap-1"
                    >
                      ✓ Approve KYC
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminAction(
                          { action: 'reviewDriverKyc', userId: activeDriver.userId, decision: 'REJECTED', notes: driverReviewNote },
                          `Rejected ${activeDriver.fullName}`
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-bold cursor-pointer"
                    >
                      ✕ Reject
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminAction(
                          { action: 'reviewDriverKyc', userId: activeDriver.userId, decision: 'SUSPENDED', notes: driverReviewNote },
                          `Suspended ${activeDriver.fullName}`
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-[#1A2D4D] hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold cursor-pointer"
                    >
                      || Suspend
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* 3. VEHICLE PRICING ENGINE */}
      {tab === 'fleet' && (() => {
        const vehiclesList: any[] = data.vehicleCategories || [];
        const activeRulesCount = vehiclesList.filter(v => v.isAvailable).length;
        const avgBaseFare = vehiclesList.length
          ? Math.round(vehiclesList.reduce((acc, v) => acc + Number(v.baseFare || 0), 0) / vehiclesList.length)
          : 0;
        const avgPerKm = vehiclesList.length
          ? (vehiclesList.reduce((acc, v) => acc + Number(v.perKmRate || 0), 0) / vehiclesList.length).toFixed(1)
          : '0';

        const q = (fleetSearch || globalQuery).trim().toLowerCase();
        const filteredVehicles = vehiclesList.filter((v: any) => {
          if (fleetFilter !== 'ALL') {
            const t = String(v.type || '');
            if (fleetFilter === 'two_wheeler' && t !== 'TWO_WHEELER') return false;
            if (fleetFilter === 'three_wheeler' && t !== 'THREE_WHEELER_AUTO') return false;
            if (fleetFilter === 'electric' && t !== 'ELECTRIC_CARGO') return false;
            if (fleetFilter === 'truck' && !['TATA_ACE_MINI_TRUCK', 'PICKUP_8FT', 'TEMPO_CLOSED', 'EICHER_14FT'].includes(t)) return false;
          }
          if (!q) return true;
          return String(v.name || '').toLowerCase().includes(q) || String(v.type || '').toLowerCase().includes(q);
        });

        return (
        <div className="space-y-5 text-xs">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <span className="px-2 py-0.5 rounded bg-blue-600/20 text-blue-300 border border-blue-500/30 text-[10px] font-bold">
                  Pricing Engine
                </span>
                <h2 className="text-xl font-black text-white mt-0.5">Vehicle Pricing &amp; Rate Configuration</h2>
                <p className="text-[11px] text-slate-400">
                  Manage base fares, per km rates, weight, loading and other pricing rules for all vehicle categories.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <a
                href="/api/admin/overview?export=csv&dataset=deliveries"
                className="px-3.5 py-2 rounded-xl bg-[#1A2D4D] hover:bg-slate-800 border border-slate-700/80 text-white font-bold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </a>
              <button
                type="button"
                onClick={() => setTab('settings')}
                className="px-4 py-2 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white font-black cursor-pointer"
              >
                + Surge &amp; Promos
              </button>
            </div>
          </div>

          {/* 4 Vehicle Pricing KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              { label: 'Total Vehicle Types', val: vehiclesList.length, icon: <Truck className="w-5 h-5" />, cls: 'bg-blue-500/15 border-blue-500/30 text-blue-400' },
              { label: 'Active Rules', val: activeRulesCount, icon: <CheckCircle2 className="w-5 h-5" />, cls: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400' },
              { label: 'Avg. Base Fare', val: `₹${avgBaseFare}`, icon: <Layers className="w-5 h-5" />, cls: 'bg-[#0755C9]/15 border-[#0755C9]/30 text-[#4C8DF6]' },
              { label: 'Avg. Per Km Rate', val: `₹${avgPerKm}`, icon: <TrendingUpPlaceholder />, cls: 'bg-sky-500/15 border-sky-500/30 text-sky-300' },
            ].map(card => (
              <div key={card.label} className="p-4 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 flex items-center gap-3.5">
                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${card.cls}`}>
                  {card.icon}
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 font-semibold block">{card.label}</span>
                  <span className="text-xl font-black text-white">{card.val}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Filter Pills + Search */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'ALL', label: `All Vehicles (${vehiclesList.length})` },
                { id: 'two_wheeler', label: '2-Wheeler' },
                { id: 'three_wheeler', label: '3-Wheeler' },
                { id: 'electric', label: 'Cargo / EV' },
                { id: 'truck', label: 'Trucks & Heavy' },
              ] as const).map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFleetFilter(f.id)}
                  className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold border cursor-pointer ${
                    fleetFilter === f.id
                      ? 'bg-[#0755C9] text-white border-[#0755C9]'
                      : 'bg-[#12213A] text-slate-300 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={fleetSearch}
                onChange={e => setFleetSearch(e.target.value)}
                placeholder="Search vehicle type..."
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#12213A] border border-slate-800 text-xs text-white"
              />
            </div>
          </div>

          {/* Main Grid (Vehicle Rule Cards + Right Pricing Configuration Panel) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            <div className="xl:col-span-9 grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredVehicles.map((v: any) => {
                const isEditing = editingVehicleType === v.type;
                const isViewing = detailsVehicleType === v.type;

                return (
                  <div
                    key={v.type}
                    className="p-5 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 space-y-4 hover:border-slate-700 transition-colors"
                  >
                    {/* Card Header with Thumbnail, Name & Available Switch */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-16 h-12 rounded-xl bg-[#172033] border border-slate-800 flex items-center justify-center shrink-0">
                          <VehicleIllustration vehicleType={v.type} size="sm" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-black text-sm text-white truncate">{v.name}</h3>
                          <span className="font-mono text-[10px] text-slate-400 block truncate">{v.type}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          const res = await fetch('/api/vehicles', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ type: v.type, isAvailable: !v.isAvailable }),
                          });
                          if (res.ok) {
                            showToast(`${v.name} marked as ${!v.isAvailable ? 'Available' : 'Unavailable'}`);
                            loadAdminData();
                          }
                        }}
                        className="flex items-center gap-1.5 text-[11px] font-bold cursor-pointer shrink-0"
                        title="Toggle vehicle availability"
                      >
                        <span className={`w-8 h-4 rounded-full p-0.5 transition-colors flex items-center ${v.isAvailable ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'}`}>
                          <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
                        </span>
                        <span className={v.isAvailable ? 'text-emerald-400' : 'text-slate-400'}>
                          {v.isAvailable ? 'Available' : 'Paused'}
                        </span>
                      </button>
                    </div>

                    {/* 4-Metric Row */}
                    <div className="grid grid-cols-4 gap-2 pt-1 border-t border-slate-800/70">
                      <div>
                        <span className="text-[10px] text-slate-400 block">Base Fare</span>
                        <strong className="text-sm font-black text-white">₹{v.baseFare}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Per Km</span>
                        <strong className="text-sm font-black text-white">₹{v.perKmRate}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Min Fare</span>
                        <strong className="text-sm font-black text-white">₹{v.minimumFare}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Max Load</span>
                        <strong className="text-sm font-black text-white">{v.maxPayloadKg} kg</strong>
                      </div>
                    </div>

                    {/* Bottom Action Buttons */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setEditingVehicleType(isEditing ? null : v.type)}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          isEditing
                            ? 'bg-[#0755C9] text-white border-[#0755C9]'
                            : 'bg-[#12213A] hover:bg-slate-800 text-slate-200 border-slate-700/80'
                        }`}
                      >
                        <Edit3 className="w-3.5 h-3.5" /> {isEditing ? 'Close Rules' : 'Edit Rules'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailsVehicleType(isViewing ? null : v.type)}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          isViewing
                            ? 'bg-[#0755C9] text-white border-[#0755C9]'
                            : 'bg-[#12213A] hover:bg-slate-800 text-slate-200 border-slate-700/80'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" /> {isViewing ? 'Hide Details' : 'View Details'}
                      </button>
                    </div>

                    {/* Expandable View Details */}
                    {isViewing && (
                      <div className="p-3 rounded-xl bg-[#12213A] border border-slate-800 space-y-1 text-[11px] text-slate-300 animate-in fade-in">
                        <div>Dimensions Label: <strong className="font-mono text-white">{v.dimensionsLabel}</strong></div>
                        <div>Max L×W×H: <strong className="font-mono text-white">{v.maxLengthCm || 150} × {v.maxWidthCm || 120} × {v.maxHeightCm || 120} cm</strong></div>
                        <div>Loading Charge: <strong className="text-white">₹{v.loadingCharge}</strong> &bull; Wait/min: <strong className="text-white">₹{v.waitingChargePerMin}</strong> &bull; Extra/kg: <strong className="text-white">₹{v.extraWeightChargePerKg}</strong></div>
                      </div>
                    )}

                    {/* Expandable Edit Rules Form */}
                    {isEditing && (
                      <form
                        onSubmit={async e => {
                          e.preventDefault();
                          const fd = new FormData(e.currentTarget);
                          const res = await fetch('/api/vehicles', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              type: v.type,
                              maxPayloadKg: Number(fd.get('maxPayloadKg')),
                              baseFare: Number(fd.get('baseFare')),
                              perKmRate: Number(fd.get('perKmRate')),
                              minimumFare: Number(fd.get('minimumFare')),
                              loadingCharge: Number(fd.get('loadingCharge')),
                              waitingChargePerMin: Number(fd.get('waitingChargePerMin')),
                              extraWeightChargePerKg: Number(fd.get('extraWeightChargePerKg')),
                              maxLengthCm: Number(fd.get('maxLengthCm')),
                              maxWidthCm: Number(fd.get('maxWidthCm')),
                              maxHeightCm: Number(fd.get('maxHeightCm')),
                              dimensionsLabel: String(fd.get('dimensionsLabel') || v.dimensionsLabel || ''),
                              isAvailable: fd.get('isAvailable') === 'on',
                            }),
                          });
                          if (res.ok) {
                            showToast(`Updated ${v.name} pricing rules!`);
                            setEditingVehicleType(null);
                            loadAdminData();
                          }
                        }}
                        className="p-3.5 rounded-xl bg-[#12213A] border border-blue-500/40 space-y-3 animate-in fade-in"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-black text-sky-400 uppercase">Edit Pricing &amp; Dimensions</span>
                          <label className="flex items-center gap-1.5 font-bold text-[11px] cursor-pointer">
                            <input type="checkbox" name="isAvailable" defaultChecked={v.isAvailable} />
                            <span>Available</span>
                          </label>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {[
                            { name: 'baseFare', label: 'Base Fare (₹)', val: v.baseFare },
                            { name: 'perKmRate', label: 'Per Km (₹)', val: v.perKmRate },
                            { name: 'minimumFare', label: 'Min Fare (₹)', val: v.minimumFare },
                            { name: 'maxPayloadKg', label: 'Max Kg', val: v.maxPayloadKg },
                            { name: 'loadingCharge', label: 'Loading (₹)', val: v.loadingCharge },
                            { name: 'waitingChargePerMin', label: 'Wait/Min (₹)', val: v.waitingChargePerMin },
                            { name: 'extraWeightChargePerKg', label: 'Extra/Kg (₹)', val: v.extraWeightChargePerKg },
                            { name: 'maxLengthCm', label: 'Max L (cm)', val: v.maxLengthCm || 150 },
                            { name: 'maxWidthCm', label: 'Max W (cm)', val: v.maxWidthCm || 120 },
                            { name: 'maxHeightCm', label: 'Max H (cm)', val: v.maxHeightCm || 120 },
                          ].map(f => (
                            <div key={f.name}>
                              <label className="block text-[10px] text-slate-400 mb-1">{f.label}</label>
                              <input
                                type="number"
                                step="0.5"
                                name={f.name}
                                defaultValue={f.val}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-[#12213A] border border-slate-700 font-mono text-white"
                              />
                            </div>
                          ))}
                        </div>
                        <button
                          type="submit"
                          className="w-full py-2 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white font-black cursor-pointer"
                        >
                          Save Vehicle Rules
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Right Pricing Configuration Sidebar Panel */}
            <div className="xl:col-span-3 p-4 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 space-y-3">
              <div className="text-sm font-black text-white flex items-center gap-2 pb-2 border-b border-slate-800">
                <SlidersHorizontal className="w-4 h-4 text-sky-400" />
                <span>Pricing Configuration</span>
              </div>

              <div className="space-y-1.5">
                {([
                  { id: 'vehicle_rules', title: 'Vehicle Rules', desc: 'Base fare, per km, weight and limits', icon: <Truck className="w-4 h-4" /> },
                  { id: 'surcharges', title: 'Surcharges', desc: 'Peak hour, loading & extra weight fees', icon: <Layers className="w-4 h-4" /> },
                  { id: 'dynamic', title: 'Dynamic Pricing', desc: 'Demand-based fare & commission rate', icon: <TrendingUpPlaceholder /> },
                  { id: 'zones', title: 'Zones & Regions', desc: 'City-wise or area-wise pricing', icon: <MapIcon className="w-4 h-4" /> },
                  { id: 'history', title: 'Rule History', desc: 'View config version & audit log', icon: <History className="w-4 h-4" /> },
                ] as const).map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPricingConfigTab(item.id)}
                    className={`w-full p-3 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer transition-colors ${
                      pricingConfigTab === item.id
                        ? 'bg-[#1A2D4D] border-[#0755C9] text-white'
                        : 'bg-[#12213A] border-slate-800/80 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="text-sky-400 mt-0.5 shrink-0">{item.icon}</span>
                    <span className="min-w-0">
                      <span className="block font-bold text-xs">{item.title}</span>
                      <span className="block text-[10px] text-slate-400">{item.desc}</span>
                    </span>
                  </button>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-[#12213A] border border-slate-800 text-[11px] space-y-1.5">
                {pricingConfigTab === 'vehicle_rules' && (
                  <p className="text-slate-300">Click <strong>Edit Rules</strong> on any vehicle card to adjust live fares &amp; payload limits.</p>
                )}
                {pricingConfigTab === 'surcharges' && (
                  <p className="text-slate-300">Loading, waiting/min, and extra-kg charges are editable per vehicle card.</p>
                )}
                {pricingConfigTab === 'dynamic' && (
                  <div className="space-y-1">
                    <div className="flex justify-between"><span className="text-slate-400">Commission</span><strong className="text-emerald-400">{data.settings?.deliveryCommissionPercent || 12.5}%</strong></div>
                    <div className="flex justify-between"><span className="text-slate-400">GST Rate</span><strong className="text-white">18%</strong></div>
                  </div>
                )}
                {pricingConfigTab === 'zones' && (
                  <button type="button" onClick={() => setTab('settings')} className="w-full py-1.5 rounded-lg bg-[#0755C9] text-white font-bold cursor-pointer">
                    Manage City Multipliers →
                  </button>
                )}
                {pricingConfigTab === 'history' && (
                  <div className="text-slate-300">
                    Active Config <strong className="text-sky-400">v{data.settings?.pricingVersion || 1}</strong> &bull; <button type="button" onClick={() => setTab('logs')} className="text-blue-400 underline cursor-pointer">Audit Logs</button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* 4. DELIVERIES & DISPATCH CONSOLE */}
      {tab === 'deliveries' && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={bookingSearch}
              onChange={e => setBookingSearch(e.target.value)}
              placeholder="Search Tracking ID or Customer..."
              className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 text-[#172033] dark:text-white"
            />
            {['ALL', 'ACTIVE', 'SEARCHING_FOR_DRIVER', 'PORTER_DIRECT', 'MARKETPLACE_LINKED', 'DELIVERED', 'CANCELLED'].map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setDeliveryStatusFilter(st)}
                className={`px-3 py-2 rounded-xl border font-bold cursor-pointer ${
                  deliveryStatusFilter === st ? 'bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white border-[#0755C9]/50' : 'bg-white dark:bg-[#12213A] border-[#E3E8F0] dark:border-zinc-800 text-slate-700 dark:text-zinc-300'
                }`}
              >
                {st.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredDeliveries.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white dark:bg-[#12213A] border border-dashed border-[#E3E8F0] dark:border-zinc-700 text-center text-[#526075] dark:text-zinc-400">
                No delivery requests match the selected filter.
              </div>
            ) : filteredDeliveries.map(del => {
              const isTerminal = isTerminalDeliveryStatus(del.status);
              const isCompleted = del.status === 'DELIVERED';
              return (
              <div key={del.id} className="p-4 rounded-2xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-black text-[#0645A5] dark:text-[#4C8DF6]">#{del.trackingNumber}</span>
                    <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${getDeliveryStatusBadgeClasses(del.status)}`}>
                      {isCompleted ? 'COMPLETED' : getDeliveryStatusLabel(del.status)}
                    </span>
                    <span className="text-[#526075] dark:text-zinc-400">{del.vehicleName} &bull; {del.distanceKm} km &bull; ₹{del.pricing?.totalAmount}</span>
                  </div>
                  <p className="text-[#172033] dark:text-white font-bold">
                    {del.customerName} &bull; {del.pickup.address} &rarr; {del.drop.address}
                  </p>
                  <p className="text-[#526075] dark:text-zinc-400">
                    Driver: <strong className="text-[#172033] dark:text-white">{del.driverName || 'UNASSIGNED'}</strong>
                    {del.cancellationReason ? ` • Cancel reason: ${del.cancellationReason}` : ''}
                    {del.proofOfDelivery?.receiverName ? ` • POD: ${del.proofOfDelivery.receiverName}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {!isTerminal && (
                    <>
                      <select
                        value={assignDriverMap[del.id] || ''}
                        onChange={e => setAssignDriverMap(p => ({ ...p, [del.id]: e.target.value }))}
                        className="px-2.5 py-1.5 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700 text-[#172033] dark:text-white"
                      >
                        <option value="">Assign Driver...</option>
                        {(data.drivers || []).map((drv: any) => (
                          <option key={drv.userId} value={drv.userId}>
                            {drv.fullName} ({drv.vehicleType})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          const dId = assignDriverMap[del.id];
                          if (!dId) {
                            showToast('Select a driver first.');
                            return;
                          }
                          const res = await fetch('/api/deliveries', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ id: del.id, driverId: dId }),
                          });
                          const d = await res.json().catch(() => ({}));
                          if (!res.ok || !d.success) {
                            showToast(d.error || 'Could not assign driver.');
                            return;
                          }
                          showToast('Driver assigned manually!');
                          loadAdminData();
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#0755C9] hover:bg-[#0645A5] text-white font-bold cursor-pointer"
                      >
                        Assign
                      </button>
                      <select
                        value=""
                        onChange={async e => {
                          const nextStatus = e.target.value;
                          if (!nextStatus) return;
                          const res = await fetch('/api/deliveries', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ id: del.id, status: nextStatus }),
                          });
                          const d = await res.json().catch(() => ({}));
                          if (!res.ok || !d.success) {
                            showToast(d.error || 'Status update failed.');
                            return;
                          }
                          showToast(`Status updated to ${getDeliveryStatusLabel(nextStatus)}.`);
                          loadAdminData();
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700 text-[#172033] dark:text-white"
                      >
                        <option value="">Update Status...</option>
                        <option value="SEARCHING_FOR_DRIVER">Searching for Driver</option>
                        <option value="DRIVER_ASSIGNED">Driver Assigned</option>
                        <option value="ACCEPTED">Accepted</option>
                        <option value="DRIVER_ARRIVED_PICKUP">Reached Pickup</option>
                        <option value="IN_TRANSIT">In Transit</option>
                        <option value="REACHED_DESTINATION">Reached Destination</option>
                      </select>
                    </>
                  )}
                  <Link
                    href={`/tracking/${del.id}`}
                    className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-bold"
                  >
                    {isCompleted ? 'View POD' : 'Track / POD'}
                  </Link>
                  {!isTerminal && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch('/api/deliveries', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ id: del.id, action: 'cancel', reason: 'Admin cancellation' }),
                        });
                        const d = await res.json().catch(() => ({}));
                        if (!res.ok || !d.success) {
                          showToast(d.error || 'Could not cancel booking.');
                          return;
                        }
                        showToast('Booking cancelled by Admin.');
                        loadAdminData();
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 font-bold cursor-pointer"
                    >
                      Cancel / Reject
                    </button>
                  )}
                </div>
              </div>
            );
            })}
          </div>
        </div>
      )}

      {/* 5. SELLER VERIFICATION, MARKETPLACE ORDERS & LISTINGS MODERATION */}
      {tab === 'marketplace' && (
        <div className="space-y-6 text-xs">
          {/* Seller KYC Verification Queue */}
          <div className="space-y-3">
            <h3 className="font-black text-sm text-[#0645A5] dark:text-[#4C8DF6]">
              Seller Verification &amp; Onboarding Queue ({(data.sellers || []).length})
            </h3>
            {(data.sellers || []).map((sel: any) => {
              const isSellerApproved = sel.kycStatus === 'APPROVED';
              const isReviewBusy = reviewingSellerId === sel.id;
              return (
              <div
                key={sel.id}
                className="p-4 rounded-2xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 space-y-2.5"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-black text-sm text-[#172033] dark:text-white">{sel.storeName}</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                          isSellerApproved
                            ? 'bg-emerald-500/20 text-emerald-500'
                            : sel.kycStatus === 'REJECTED' || sel.kycStatus === 'SUSPENDED'
                            ? 'bg-rose-500/20 text-rose-400'
                            : 'bg-amber-500/20 text-amber-400'
                        }`}
                      >
                        {sel.kycStatus}
                      </span>
                    </div>
                    <p className="text-[#526075] dark:text-zinc-400 mt-1">
                      Owner: {sel.fullName} &bull; {sel.phone} &bull; PAN: <strong className="font-mono">{sel.panNumber}</strong>
                      {sel.gstin ? ` • GSTIN: ${sel.gstin}` : ''} &bull; Bank A/C: ****{String(sel.bankAccountNo || '').slice(-4)} ({sel.bankIfsc || 'N/A'})
                    </p>
                    {sel.address && <p className="text-[11px] text-slate-500 mt-0.5">Address: {sel.address}</p>}
                    {sel.reviewNotes && (
                      <p className="text-[11px] text-sky-400 mt-0.5">Review Note: {sel.reviewNotes}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      placeholder="Review note / reason..."
                      value={rejectionNotes[sel.id] || ''}
                      onChange={e => setRejectionNotes(p => ({ ...p, [sel.id]: e.target.value }))}
                      className="px-2.5 py-1.5 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700 text-xs"
                    />
                    {isSellerApproved ? (
                      <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-black inline-flex items-center gap-1 select-none">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approved</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(reviewingSellerId)}
                        onClick={async () => {
                          setReviewingSellerId(sel.id);
                          try {
                            const out = await adminAction(
                              { action: 'reviewSellerKyc', userId: sel.userId, decision: 'APPROVED', notes: rejectionNotes[sel.id] },
                              `Approved seller ${sel.storeName}`
                            );
                            if (out?.seller) {
                              setData((prev: any) =>
                                prev
                                  ? {
                                      ...prev,
                                      sellers: (prev.sellers || []).map((s: any) =>
                                        s.id === sel.id ? { ...s, ...out.seller } : s
                                      ),
                                    }
                                  : prev
                              );
                              setRejectionNotes(p => ({ ...p, [sel.id]: '' }));
                            }
                          } finally {
                            setReviewingSellerId(null);
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-black font-black cursor-pointer"
                      >
                        {isReviewBusy ? 'Approving...' : 'Approve Seller'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(reviewingSellerId)}
                      onClick={async () => {
                        setReviewingSellerId(sel.id);
                        try {
                          const out = await adminAction(
                            {
                              action: 'reviewSellerKyc',
                              userId: sel.userId,
                              decision: 'REJECTED',
                              notes: rejectionNotes[sel.id] || 'Documents require resubmission',
                            },
                            `Rejected seller ${sel.storeName}`
                          );
                          if (out?.seller) {
                            setData((prev: any) =>
                              prev
                                ? {
                                    ...prev,
                                    sellers: (prev.sellers || []).map((s: any) =>
                                      s.id === sel.id ? { ...s, ...out.seller } : s
                                    ),
                                  }
                                : prev
                            );
                            setRejectionNotes(p => ({ ...p, [sel.id]: '' }));
                          }
                        } finally {
                          setReviewingSellerId(null);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-60 text-rose-400 font-bold cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(reviewingSellerId)}
                      onClick={async () => {
                        setReviewingSellerId(sel.id);
                        try {
                          const out = await adminAction(
                            { action: 'reviewSellerKyc', userId: sel.userId, decision: 'SUSPENDED', notes: rejectionNotes[sel.id] },
                            `Suspended seller ${sel.storeName}`
                          );
                          if (out?.seller) {
                            setData((prev: any) =>
                              prev
                                ? {
                                    ...prev,
                                    sellers: (prev.sellers || []).map((s: any) =>
                                      s.id === sel.id ? { ...s, ...out.seller } : s
                                    ),
                                  }
                                : prev
                            );
                            setRejectionNotes(p => ({ ...p, [sel.id]: '' }));
                          }
                        } finally {
                          setReviewingSellerId(null);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-60 text-zinc-300 font-bold cursor-pointer"
                    >
                      Suspend
                    </button>
                  </div>
                </div>
              </div>
              );
            })}
          </div>

          {/* Unified Marketplace Orders (Self-Pickup + Porter Delivery) */}
          <div className="space-y-3">
            <h3 className="font-black text-sm text-[#0645A5] dark:text-[#4C8DF6]">
              Marketplace Orders (Self-Pickup &amp; Porter Delivery) ({(data.orders || []).length})
            </h3>
            {(data.orders || []).length === 0 ? (
              <p className="text-[#526075] dark:text-zinc-400">No marketplace orders placed yet.</p>
            ) : (
              (data.orders || []).map((ord: any) => (
                <div
                  key={ord.id}
                  className="p-4 rounded-2xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-black text-[#0645A5] dark:text-[#4C8DF6]">#{ord.orderNumber}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#0755C9]/15 text-[#0645A5] dark:text-sky-300 font-bold text-[10px]">
                        {ord.fulfillmentMode || 'PORTER_DELIVERY'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-bold text-[10px]">
                        Escrow: {ord.escrowStatus}
                      </span>
                    </div>
                    <p className="font-bold text-[#172033] dark:text-white mt-1">{ord.listingTitle}</p>
                    <p className="text-[#526075] dark:text-zinc-400">
                      Buyer: {ord.buyerName} &bull; Seller: {ord.sellerName} &bull; Total ₹{ord.totalAmount}
                      {ord.linkedDelivery ? ` • Porter #${ord.linkedDelivery.trackingNumber} (${ord.linkedDelivery.status})` : ` • Self-Pickup (${ord.selfPickupStatus || 'CONFIRMED'})`}
                    </p>
                  </div>
                  {ord.deliveryId && (
                    <Link
                      href={`/tracking/${ord.deliveryId}`}
                      className="px-3.5 py-2 rounded-xl bg-[#0755C9] text-white font-bold text-xs shrink-0"
                    >
                      Inspect Linked Delivery
                    </Link>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="space-y-3">
            <h3 className="font-black text-sm text-[#0645A5] dark:text-[#4C8DF6]">Product Listings Moderation ({listingsList.length})</h3>
            {listingsList.map(l => {
              const isApproved = l.verificationStatus === 'APPROVED' && l.status !== 'REJECTED';
              const isBusy = moderatingListingId === l.id;
              return (
              <div key={l.id} className="p-4 rounded-2xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img src={l.images?.[0]} alt={l.title} className="w-12 h-12 rounded-xl object-cover border border-[#E3E8F0] dark:border-zinc-700" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#172033] dark:text-white">{l.title}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isApproved
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                          : 'bg-zinc-800 text-white'
                      }`}>
                        {l.verificationStatus} &bull; {l.status}
                      </span>
                    </div>
                    <p className="text-[#526075] dark:text-zinc-400">₹{l.price} &bull; Seller: {l.sellerName} &bull; {l.category}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {isApproved ? (
                    <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-black inline-flex items-center gap-1 select-none">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approved</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(moderatingListingId)}
                      onClick={async () => {
                        setModeratingListingId(l.id);
                        try {
                          const res = await fetch('/api/listings', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ id: l.id, verificationStatus: 'APPROVED' }),
                          });
                          const json = await res.json().catch(() => ({}));
                          if (!res.ok || !json?.success) {
                            showToast(json?.error || `Failed to approve listing (HTTP ${res.status}).`);
                            if (res.status === 409) await loadAdminData();
                            return;
                          }
                          if (json.listing) {
                            setListingsList(prev =>
                              prev.map(item => (item.id === l.id ? json.listing : item))
                            );
                          }
                          showToast('Listing approved & live on Buyer TradeSquare!');
                          await Promise.all([loadAdminData(), syncFromServer()]);
                        } catch {
                          showToast('Network error approving listing. Please try again.');
                        } finally {
                          setModeratingListingId(null);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-black font-black cursor-pointer"
                    >
                      {isBusy ? 'Approving...' : 'Approve'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={Boolean(moderatingListingId)}
                    onClick={async () => {
                      setModeratingListingId(l.id);
                      try {
                        const res = await fetch('/api/listings', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ id: l.id, isFeatured: !l.isFeatured }),
                        });
                        const json = await res.json().catch(() => ({}));
                        if (!res.ok || !json?.success) {
                          showToast(json?.error || `Failed updating featured status (HTTP ${res.status}).`);
                          return;
                        }
                        if (json.listing) {
                          setListingsList(prev =>
                            prev.map(item => (item.id === l.id ? json.listing : item))
                          );
                        }
                        showToast(json.listing?.isFeatured ? 'Listing marked as Featured.' : 'Listing unfeatured.');
                        await Promise.all([loadAdminData(), syncFromServer()]);
                      } catch {
                        showToast('Network error updating featured status.');
                      } finally {
                        setModeratingListingId(null);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#0755C9]/20 text-[#0645A5] dark:text-[#4C8DF6] disabled:opacity-60 font-bold cursor-pointer"
                  >
                    {l.isFeatured ? 'Unfeature' : 'Feature'}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(moderatingListingId)}
                    onClick={async () => {
                      setModeratingListingId(l.id);
                      try {
                        const res = await fetch(`/api/listings?id=${encodeURIComponent(l.id)}`, { method: 'DELETE' });
                        const json = await res.json().catch(() => ({}));
                        if (!res.ok || !json?.success) {
                          showToast(json?.error || `Failed removing listing (HTTP ${res.status}).`);
                          return;
                        }
                        setListingsList(prev => prev.filter(item => item.id !== l.id));
                        showToast('Listing removed.');
                        await Promise.all([loadAdminData(), syncFromServer()]);
                      } catch {
                        showToast('Network error removing listing.');
                      } finally {
                        setModeratingListingId(null);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 disabled:opacity-60 font-bold cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 6. FINANCE, ESCROW, REFUNDS & CSV */}
      {tab === 'finance' && (
        <div className="space-y-5 text-xs">
          <div className="flex flex-wrap gap-2">
            {['deliveries', 'payments', 'payouts', 'settlements'].map(ds => (
              <a
                key={ds}
                href={`/api/admin/overview?export=csv&dataset=${ds}`}
                className="px-3.5 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 hover:bg-[#EEF5FF] dark:hover:bg-zinc-800 border border-[#E3E8F0] dark:border-zinc-700 font-bold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-teal-600 dark:text-emerald-400" />
                <span className="capitalize">Download {ds} CSV</span>
              </a>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 space-y-2.5">
              <h4 className="font-black text-sm text-teal-600 dark:text-emerald-400">Driver Payout Queue ({(data.payouts || []).length})</h4>
              {(data.payouts || []).map((p: any) => (
                <div key={p.id} className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[#172033] dark:text-white">{p.driverName}</span>
                    <span className="block text-[10px] font-mono text-[#526075] dark:text-zinc-400">{p.referenceId} • {p.status}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-black text-teal-600 dark:text-emerald-400">₹{p.amount}</span>
                    {p.status !== 'COMPLETED' && (
                      <button
                        type="button"
                        onClick={() =>
                          adminAction({ action: 'completeDriverPayout', payoutId: p.id }, `Settled ${p.referenceId}`)
                        }
                        className="px-2.5 py-1 rounded-lg bg-emerald-500 text-black font-black cursor-pointer"
                      >
                        Settle
                      </button>
                    )}
                  </div>
                </div>
              ))}

              <h4 className="font-black text-sm text-[#0645A5] dark:text-[#4C8DF6] pt-2">Pending Withdrawal Requests ({(data.withdrawalRequests || []).length})</h4>
              {(data.withdrawalRequests || []).map((w: any) => (
                <div key={w.id} className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#172033] dark:text-white">{w.driverName}</span>
                    <span className="block text-[10px] font-mono text-[#526075] dark:text-zinc-400">{w.referenceId} • {w.bankIfsc} • {w.status}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-black text-[#0645A5] dark:text-[#4C8DF6]">₹{w.amount}</span>
                    {w.status === 'PENDING' && (
                      <>
                        <button
                          type="button"
                          onClick={() => adminAction({ action: 'reviewWithdrawal', requestId: w.id, decision: 'COMPLETED' }, `Paid withdrawal ${w.referenceId}`)}
                          className="px-2 py-1 rounded-lg bg-emerald-500 text-black font-black cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => adminAction({ action: 'reviewWithdrawal', requestId: w.id, decision: 'REJECTED' }, `Rejected ${w.referenceId}`)}
                          className="px-2 py-1 rounded-lg bg-rose-500/20 text-rose-300 font-bold cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 space-y-2.5">
              <h4 className="font-black text-sm text-[#0645A5] dark:text-[#4C8DF6]">Payments &amp; Refunds ({(data.payments || []).length})</h4>
              {(data.payments || []).map((pay: any) => (
                <div key={pay.id} className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 flex items-center justify-between">
                  <div>
                    <span className="font-mono text-[#172033] dark:text-white font-bold">{pay.providerOrderId}</span>
                    <span className="block text-[10px] text-[#526075] dark:text-zinc-400">{pay.entityType} • {pay.method} • {pay.status}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-black">₹{pay.amount}</span>
                    {pay.status === 'CAPTURED' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch('/api/payments', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'refund', paymentId: pay.id, reason: 'Admin refund' }),
                          });
                          showToast('Refund processed!');
                          loadAdminData();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 font-bold cursor-pointer"
                      >
                        Refund
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Analytics Chart: Vehicle Class Revenue & Utilization */}
          <div className="p-5 rounded-3xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#172033] dark:text-white">Vehicle Class GMV &amp; Utilization Analytics</h3>
              <span className="text-[11px] font-mono text-[#0645A5] dark:text-[#4C8DF6]">
                Pricing Config v{data.settings?.pricingVersion || 1} &bull; Commission {data.settings?.deliveryCommissionPercent || 12.5}%
              </span>
            </div>
            <div className="space-y-2.5 text-xs">
              {(data.vehicleRevenueBreakdown || []).map((row: any) => {
                const maxGmv = Math.max(1, ...(data.vehicleRevenueBreakdown || []).map((r: any) => Number(r.gmv || 0)));
                const pct = Math.max(4, Math.round((Number(row.gmv || 0) / maxGmv) * 100));
                return (
                  <div key={row.vehicleType} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800 dark:text-zinc-200">{row.name}</span>
                      <span className="font-mono text-teal-600 dark:text-emerald-400">{row.bookingsCount} trips &bull; ₹{Number(row.gmv || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-[#F7F9FC] dark:bg-zinc-900 overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-[#0755C9] via-[#4C8DF6] to-[#0645A5]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* LIVE DISPATCH MAP */}
      {tab === 'dispatch_map' && (
        <AdminLiveDispatchMap
          drivers={data.drivers || []}
          deliveries={deliveriesList}
          onAssignDriver={async (deliveryId, driverUserId) => {
            await fetch('/api/deliveries', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: deliveryId, driverId: driverUserId }),
            });
            showToast('Driver assigned on Live Dispatch Map!');
            loadAdminData();
          }}
        />
      )}

      {/* CUSTOMER MANAGEMENT */}
      {tab === 'customers' && (
        <div className="space-y-4 text-xs">
          <input
            type="text"
            value={customerSearch}
            onChange={e => setCustomerSearch(e.target.value)}
            placeholder="Search customers by name, email or phone..."
            className="w-full sm:w-96 px-4 py-2.5 rounded-xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 text-[#172033] dark:text-white"
          />
          <div className="space-y-2.5">
            {(data.users || [])
              .filter((u: any) => u.role !== 'ADMIN')
              .filter((u: any) => {
                const q = customerSearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  String(u.fullName || '').toLowerCase().includes(q) ||
                  String(u.email || '').toLowerCase().includes(q) ||
                  String(u.phone || '').toLowerCase().includes(q)
                );
              })
              .map((u: any) => {
                const userBookings = deliveriesList.filter(d => d.customerId === u.id).length;
                const userTickets = (data.supportTickets || []).filter((t: any) => t.userId === u.id).length;
                return (
                  <div key={u.id} className="p-4 rounded-2xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-sm text-[#172033] dark:text-white">{u.fullName}</span>
                        <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-slate-700 dark:text-zinc-300 font-bold text-[10px]">{u.role}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${u.isSuspended ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-teal-600 dark:text-emerald-400'}`}>
                          {u.isSuspended ? 'SUSPENDED' : 'ACTIVE'}
                        </span>
                      </div>
                      <div className="text-[#526075] dark:text-zinc-400 mt-1">
                        {u.email} &bull; {u.phone} &bull; Bookings: <strong className="text-white">{userBookings}</strong> &bull; Wallet: <strong className="text-teal-600 dark:text-emerald-400">₹{u.walletBalance}</strong> &bull; Points: <strong className="text-[#0645A5] dark:text-[#4C8DF6]">{u.loyaltyPoints || 0}</strong> &bull; Tickets: {userTickets}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        adminAction(
                          { action: 'toggleCustomerStatus', userId: u.id, suspend: !u.isSuspended },
                          `${u.isSuspended ? 'Reactivated' : 'Suspended'} ${u.fullName}`
                        )
                      }
                      className={`px-3.5 py-2 rounded-xl font-black cursor-pointer ${
                        u.isSuspended
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-black'
                          : 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40'
                      }`}
                    >
                      {u.isSuspended ? 'Reactivate Account' : 'Suspend Account'}
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* 7. SETTINGS: PROMOS, SERVICE AREAS & TAX */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
          <form
            onSubmit={e => {
              e.preventDefault();
              adminAction(
                {
                  action: 'upsertCoupon',
                  code: couponCode,
                  discountType: couponType,
                  discountValue: couponVal,
                  usageLimit: couponLimit,
                  expiresAt: new Date(couponExpiry).toISOString(),
                },
                `Saved coupon ${couponCode}`
              );
              setCouponCode('');
            }}
            className="p-5 rounded-3xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 space-y-3"
          >
            <h4 className="font-black text-sm flex items-center gap-1.5">
              <Tag className="w-4 h-4 text-[#0645A5] dark:text-[#4C8DF6]" /> Promotional Offers &amp; Coupons (With Expiry &amp; Usage Caps)
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <input
                type="text"
                required
                value={couponCode}
                onChange={e => setCouponCode(e.target.value.toUpperCase())}
                placeholder="Code"
                className="px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700 font-mono"
              />
              <select
                value={couponType}
                onChange={e => setCouponType(e.target.value as any)}
                className="px-2 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700"
              >
                <option value="FLAT">FLAT ₹</option>
                <option value="PERCENT">PERCENT %</option>
              </select>
              <input
                type="number"
                value={couponVal}
                onChange={e => setCouponVal(Number(e.target.value))}
                className="px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700"
                title="Discount Value"
              />
              <input
                type="number"
                value={couponLimit}
                onChange={e => setCouponLimit(Number(e.target.value))}
                className="px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700"
                title="Usage Limit"
              />
              <input
                type="date"
                value={couponExpiry}
                onChange={e => setCouponExpiry(e.target.value)}
                className="px-2 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white font-black cursor-pointer">
              Save Promotional Coupon
            </button>
            {(data.coupons || []).map((c: any) => (
              <div key={c.code} className="p-2.5 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-[#0645A5] dark:text-[#4C8DF6]">{c.code}</span>
                  <span className="text-[#526075] dark:text-zinc-400 ml-2">{c.description}</span>
                </div>
                <span className="text-[10px] font-mono text-[#526075] dark:text-zinc-400">
                  Used {c.usedCount || 0}/{c.usageLimit || '∞'} &bull; Exp {c.expiresAt ? String(c.expiresAt).slice(0, 10) : 'None'}
                </span>
              </div>
            ))}
          </form>

          <form
            onSubmit={e => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              adminAction(
                {
                  action: 'updateSettings',
                  settings: {
                    cancellationFeeAmount: Number(fd.get('cancellationFeeAmount')) || 50,
                    freeCancelWindowMinutes: Number(fd.get('freeCancelWindowMinutes')) || 5,
                    deliveryCommissionPercent: Number(fd.get('deliveryCommissionPercent')) || 12.5,
                    gstRatePercent: Number(fd.get('gstRatePercent')) || 18,
                  },
                },
                'Pricing version bumped & cancellation policy updated!'
              );
            }}
            className="p-5 rounded-3xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 space-y-3"
          >
            <h4 className="font-black text-sm flex items-center gap-1.5">
              <Settings className="w-4 h-4 text-blue-400" /> Pricing Versioning &amp; Cancellation Policy (v{data.settings?.pricingVersion || 1})
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="text-[10px] text-[#526075] dark:text-zinc-400 block">Cancel Fee (₹)</label>
                <input name="cancellationFeeAmount" type="number" defaultValue={data.settings?.cancellationFeeAmount || 50} className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700" />
              </div>
              <div>
                <label className="text-[10px] text-[#526075] dark:text-zinc-400 block">Free Window (m)</label>
                <input name="freeCancelWindowMinutes" type="number" defaultValue={data.settings?.freeCancelWindowMinutes || 5} className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700" />
              </div>
              <div>
                <label className="text-[10px] text-[#526075] dark:text-zinc-400 block">Commission %</label>
                <input name="deliveryCommissionPercent" type="number" step="0.5" defaultValue={data.settings?.deliveryCommissionPercent || 12.5} className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700" />
              </div>
              <div>
                <label className="text-[10px] text-[#526075] dark:text-zinc-400 block">GST %</label>
                <input name="gstRatePercent" type="number" defaultValue={data.settings?.gstRatePercent || 18} className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700" />
              </div>
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#0755C9] text-white font-black cursor-pointer">
              Update Policy &amp; Bump Pricing Version
            </button>
          </form>

          <form
            onSubmit={e => {
              e.preventDefault();
              adminAction(
                { action: 'upsertServiceArea', city: cityInput, peakMultiplier: peakInput, dispatchRadiusKm: radiusInput },
                `Updated service area ${cityInput}`
              );
              setCityInput('');
            }}
            className="p-5 rounded-3xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 space-y-3"
          >
            <h4 className="font-black text-sm flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-teal-600 dark:text-emerald-400" /> Operating Cities, Peak Multiplier &amp; Radius
            </h4>
            <div className="grid grid-cols-4 gap-2">
              <input
                type="text"
                required
                value={cityInput}
                onChange={e => setCityInput(e.target.value)}
                placeholder="City"
                className="col-span-2 px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700"
              />
              <input
                type="number"
                step="0.05"
                value={peakInput}
                onChange={e => setPeakInput(Number(e.target.value))}
                title="Peak Multiplier"
                className="px-2.5 py-2 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700"
              />
              <button type="submit" className="px-3 py-2 rounded-xl bg-emerald-500 text-black font-black cursor-pointer">
                Add/Edit
              </button>
            </div>
            {(data.serviceAreas || []).map((a: any) => (
              <div key={a.id} className="p-2.5 rounded-xl bg-[#F7F9FC] dark:bg-zinc-900 flex justify-between">
                <span className="font-bold text-[#172033] dark:text-white">{a.city}, {a.state}</span>
                <span className="font-mono text-[#526075] dark:text-zinc-400">Radius: {a.dispatchRadiusKm}km • Peak: {a.peakMultiplier}x</span>
              </div>
            ))}
          </form>
        </div>
      )}

      {/* 8. DISPUTES & SUPPORT */}
      {tab === 'disputes' && (
        <div className="space-y-3 text-xs">
          {(data.disputes || []).map((dsp: any) => (
            <div key={dsp.id} className="p-4 rounded-2xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <span className="font-bold text-rose-300">{dsp.title} ({dsp.status})</span>
                <p className="text-[#526075] dark:text-zinc-400">{dsp.description}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/support', {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ disputeId: dsp.id, status: 'RESOLVED_REFUND' }),
                    });
                    loadAdminData();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-rose-500 text-white font-bold cursor-pointer"
                >
                  Refund Buyer
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/support', {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ disputeId: dsp.id, status: 'RESOLVED_RELEASE' }),
                    });
                    loadAdminData();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500 text-black font-black cursor-pointer"
                >
                  Release Escrow
                </button>
              </div>
            </div>
          ))}
          {(data.supportTickets || []).map((t: any) => (
            <div key={t.id} className="p-4 rounded-2xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 flex items-center justify-between">
              <div>
                <span className="font-mono text-[#0645A5] dark:text-[#4C8DF6] font-bold">{t.id} • {t.category}</span>
                <p className="font-bold text-[#172033] dark:text-white">{t.subject}</p>
                <p className="text-[#526075] dark:text-zinc-400">{t.message}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await fetch('/api/support', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ticketId: t.id, status: 'RESOLVED' }),
                  });
                  loadAdminData();
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/20 text-teal-700 dark:text-emerald-300 font-bold cursor-pointer"
              >
                Mark Resolved ({t.status})
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 9. AUDIT LOGS */}
      {tab === 'logs' && (
        <div className="space-y-2 text-xs">
          {(data.adminLogs || []).map((log: any) => (
            <div key={log.id} className="p-3.5 rounded-2xl bg-white dark:bg-[#12213A] border border-[#E3E8F0] dark:border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <span className="font-mono font-bold text-[#0645A5] dark:text-[#4C8DF6]">{log.action}</span>
                <span className="text-[#526075] dark:text-zinc-400 ml-2">[{log.module}] by {log.adminName}</span>
                <p className="text-slate-700 dark:text-zinc-300 mt-0.5">{log.details}</p>
              </div>
              <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                {new Date(log.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}
          {/* Operational Modules Switcher Bar */}
          <div className="p-4 rounded-2xl bg-[#12213A]/90 border border-slate-800/90 space-y-2.5 mt-4">
            <div className="text-xs font-extrabold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-400" />
              <span>Operational Modules</span>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-bold">
              {sidebarNavItems.map(m => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTab(m.id)}
                  className={`px-3.5 py-2 rounded-xl border flex items-center gap-1.5 cursor-pointer transition-colors ${
                    tab === m.id
                      ? 'bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white border-[#0755C9]/60 font-black shadow-md shadow-[#0755C9]/30'
                      : 'bg-[#12213A] text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                  {typeof m.badge === 'number' && <span>({m.badge})</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TrendingUpPlaceholder() {
  return (
    <svg viewBox="0 0 16 16" className="w-4 h-4 text-sky-400" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M2 12V4M6 12V7M10 12V5M14 12V2" strokeLinecap="round" />
    </svg>
  );
}

function PhoneIconPlaceholder() {
  return (
    <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 text-teal-400" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M3 2h3l1.5 3.5-2 1.5a9 9 0 0 0 3.5 3.5l1.5-2L14 10v3a1 1 0 0 1-1 1A11 11 0 0 1 2 3a1 1 0 0 1 1-1z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
