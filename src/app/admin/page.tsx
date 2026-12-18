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
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import AdminLiveDispatchMap from '@/components/admin/AdminLiveDispatchMap';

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
  const [data, setData] = useState<any>(null);
  const [deliveriesList, setDeliveriesList] = useState<any[]>([]);
  const [listingsList, setListingsList] = useState<any[]>([]);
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
      });
      setAuthError(null);
      await loadAdminData();
    } catch {
      showToast('Network error during Admin re-authentication.');
    } finally {
      setReauthing(false);
    }
  };

  const adminAction = async (payload: Record<string, unknown>, successMsg: string) => {
    const res = await fetch('/api/admin/overview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok || !d.success) {
      if (res.status === 401 || res.status === 403) {
        setAuthError(
          d.error ||
            'Your browser session was switched to a non-admin account in another tab. Re-authenticate as Admin.'
        );
      }
      showToast(d.error || 'Admin operation failed.');
      return;
    }
    showToast(successMsg);
    loadAdminData();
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
      });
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
      <div className="min-h-screen bg-[#060914] flex flex-col items-center justify-center gap-3 text-xs font-bold text-sky-400">
        <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center animate-pulse">
          <ShieldCheck className="w-5 h-5 text-blue-400" />
        </div>
        <span className="animate-pulse">Verifying Admin 2FA Session &amp; Loading Operations Data...</span>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="min-h-screen bg-[#060914] text-white flex flex-col">
        {/* Top Enterprise Brand Bar */}
        <div className="h-16 px-4 sm:px-8 border-b border-slate-800/80 bg-[#090e1e]/90 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white font-black flex items-center justify-center shadow-lg shadow-blue-600/30">
              P
            </div>
            <div>
              <div className="text-sm font-black tracking-tight leading-none">PORTEX</div>
              <div className="text-[11px] text-slate-400 font-semibold mt-0.5">Admin Console</div>
            </div>
          </div>
          <Link
            href="/"
            className="px-3 py-1.5 rounded-xl bg-[#11172a] hover:bg-slate-800 border border-slate-700/80 text-xs font-bold text-slate-300"
          >
            &larr; Back to PORTEX
          </Link>
        </div>

        {/* Centered Enterprise Admin Console Login Gate */}
        <div className="flex-1 flex items-center justify-center p-4 sm:p-8 relative overflow-hidden">
          <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[540px] h-[280px] bg-blue-600/15 blur-[110px] rounded-full pointer-events-none" />

          <div className="w-full max-w-md rounded-3xl bg-[#0c1224]/95 border border-slate-800/90 shadow-2xl p-6 sm:p-8 space-y-6 relative z-10">
            <div className="flex items-start gap-3">
              <div className="flex items-center gap-1 pt-1 shrink-0">
                <span className="w-1.5 h-6 bg-blue-500 rounded-full -skew-x-12 inline-block" />
                <span className="w-1.5 h-6 bg-indigo-500 rounded-full -skew-x-12 inline-block" />
              </div>
              <div>
                <div className="text-[10px] font-black tracking-widest text-blue-400 uppercase">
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
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070b16] border border-slate-700/80 text-xs text-white focus:outline-none focus:border-blue-500"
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
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#070b16] border border-slate-700/80 text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-purple-300 mb-1 flex items-center gap-1">
                    <KeyRound className="w-3 h-3" /> 2FA Code
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={adminLogin2fa}
                    onChange={e => setAdminLogin2fa(e.target.value)}
                    placeholder="918273"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#070b16] border border-purple-500/40 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-purple-400"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={reauthing}
                className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs shadow-lg shadow-blue-600/25 flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
              >
                <span>{reauthing ? 'Authenticating Admin Session...' : 'Sign In to Admin Console'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
              <div className="p-2.5 rounded-xl bg-[#070b16] border border-slate-800 text-[11px] font-mono text-sky-300 text-center">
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
    <div className="min-h-screen bg-[#060914] text-white flex">
      {/* Left Persistent Dark Sidebar */}
      <aside className="hidden lg:flex lg:w-60 xl:w-64 shrink-0 flex-col bg-[#0a0f1f] border-r border-slate-800/80 justify-between py-5 px-3">
        <div className="space-y-6">
          {/* Sidebar Brand Header */}
          <div className="flex items-center gap-3 px-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white font-black text-base flex items-center justify-center shadow-lg shadow-blue-600/30">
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
                      ? 'bg-gradient-to-r from-blue-600/90 to-indigo-600/70 text-white shadow-md shadow-blue-600/20 font-bold'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-[#121a30] text-slate-300 border border-slate-800'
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
        </div>
      </aside>

      {/* Main Fluid Enterprise Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Global Search + User Bar */}
        <header className="h-16 px-4 sm:px-6 border-b border-slate-800/80 bg-[#0a0f1f]/90 flex items-center justify-between gap-4">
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
              className="w-full pl-9 pr-16 py-2 rounded-xl bg-[#0e1529] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            <span className="hidden sm:inline-block absolute right-2.5 top-1.5 px-2 py-0.5 rounded-md bg-[#16203d] border border-slate-700/70 text-[10px] font-mono text-slate-400">
              Ctrl + K
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTab('disputes')}
              className="relative p-2 rounded-xl bg-[#0e1529] border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
              title="Open Disputes & Alerts"
            >
              <Bell className="w-4 h-4" />
              {((kpis.openDisputes || 0) + (kpis.pendingListings || 0)) > 0 && (
                <span className="w-2 h-2 rounded-full bg-blue-500 absolute top-1.5 right-1.5" />
              )}
            </button>

            <div className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-2xl bg-[#0e1529] border border-slate-800">
              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-xs font-black">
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
                <span className="w-2 h-7 bg-blue-500 rounded-full -skew-x-12 inline-block" />
                <span className="w-2 h-7 bg-indigo-500 rounded-full -skew-x-12 inline-block" />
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
                className="px-4 py-2.5 rounded-xl bg-[#0e1529] hover:bg-slate-800 border border-slate-700/80 text-white font-bold text-xs flex items-center gap-2"
              >
                <Download className="w-3.5 h-3.5 text-slate-300" />
                <span>Export Deliveries CSV</span>
              </a>
              <button
                type="button"
                onClick={loadAdminData}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs flex items-center gap-1.5 shadow-lg shadow-blue-600/25 cursor-pointer"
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
                iconBg: 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300',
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
                iconBg: 'bg-violet-500/15 border-violet-500/30 text-violet-300',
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
                iconBg: 'bg-purple-500/15 border-purple-500/30 text-purple-300',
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
                className="p-4 rounded-2xl bg-[#0b1022]/90 border border-slate-800/90 hover:border-slate-700 transition-colors flex items-center gap-3.5"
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
            <div className="lg:col-span-5 p-5 rounded-2xl bg-[#0b1022]/90 border border-slate-800/90 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-white flex items-center gap-2">
                  <TrendingUpPlaceholder /> Revenue Overview
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-[#121931] border border-slate-800 text-[10px] font-bold text-slate-300">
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
                      <stop offset="0%" stopColor="#6366f1" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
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
                    stroke="#818cf8"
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
            <div className="lg:col-span-4 p-5 rounded-2xl bg-[#0b1022]/90 border border-slate-800/90 space-y-3">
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
                  { name: 'PostgreSQL / Cloud DB', ok: data.integrations?.postgresDatabase, icon: <Database className="w-3.5 h-3.5 text-indigo-400" /> },
                  { name: 'Razorpay Payments & Webhooks', ok: data.integrations?.razorpay, icon: <Zap className="w-3.5 h-3.5 text-amber-400" /> },
                  ...(showAllIntegrations
                    ? [
                        { name: 'Google OAuth Sign-In', ok: data.integrations?.googleOAuth, icon: <Globe className="w-3.5 h-3.5 text-emerald-400" /> },
                        { name: 'SMS / OTP Gateway', ok: data.integrations?.smsGateway, icon: <PhoneIconPlaceholder /> },
                      ]
                    : []),
                ].map((int, idx) => (
                  <div key={idx} className="px-3 py-2.5 rounded-xl bg-[#080d1c] border border-slate-800/80 flex items-center justify-between gap-2">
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
            <div className="lg:col-span-3 p-5 rounded-2xl bg-[#0b1022]/90 border border-slate-800/90 space-y-3">
              <span className="text-xs font-extrabold text-white flex items-center gap-2">
                <Zap className="w-4 h-4 text-sky-400" /> Quick Actions
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { label: 'Customers', icon: <UserPlus className="w-4 h-4 text-sky-400" />, target: 'customers' as AdminTab, cls: 'from-blue-500/15 to-indigo-500/10 border-blue-500/30' },
                  { label: 'Verify KYC', icon: <ShieldCheck className="w-4 h-4 text-emerald-400" />, target: 'drivers' as AdminTab, cls: 'from-emerald-500/15 to-teal-500/10 border-emerald-500/30' },
                  { label: 'Approve Listings', icon: <Store className="w-4 h-4 text-purple-400" />, target: 'marketplace' as AdminTab, cls: 'from-purple-500/15 to-indigo-500/10 border-purple-500/30' },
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
          <div className="p-5 rounded-2xl bg-[#0b1022]/90 border border-slate-800/90 space-y-4">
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
                    <div className="w-full h-2.5 rounded-full bg-[#070b16] overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-sky-500 to-teal-400" style={{ width: `${pct}%` }} />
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
            className="w-full sm:w-96 px-4 py-2.5 rounded-xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 text-slate-900 dark:text-white"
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
                  <div key={u.id} className="p-4 rounded-2xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-sm text-slate-900 dark:text-white">{u.fullName}</span>
                        <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-slate-700 dark:text-zinc-300 font-bold text-[10px]">{u.role}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${u.isSuspended ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-teal-600 dark:text-emerald-400'}`}>
                          {u.isSuspended ? 'SUSPENDED' : 'ACTIVE'}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-zinc-400 mt-1">
                        {u.email} &bull; {u.phone} &bull; Bookings: <strong className="text-white">{userBookings}</strong> &bull; Wallet: <strong className="text-teal-600 dark:text-emerald-400">₹{u.walletBalance}</strong> &bull; Points: <strong className="text-indigo-700 dark:text-sky-300">{u.loyaltyPoints || 0}</strong> &bull; Tickets: {userTickets}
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

      {/* 2. DRIVER KYC & MANAGEMENT */}
      {tab === 'drivers' && (
        <div className="space-y-4 text-xs">
          {[...(data.drivers || [])]
            .sort((a: any, b: any) => {
              const rank = (s: string) =>
                s === 'PENDING_REVIEW' || s === 'UNDER_REVIEW' ? 0 : s === 'REJECTED' ? 1 : 2;
              const diff = rank(a.kycStatus) - rank(b.kycStatus);
              if (diff !== 0) return diff;
              return new Date(b.createdAt || b.updatedAt || 0).getTime() - new Date(a.createdAt || a.updatedAt || 0).getTime();
            })
            .map((drv: any) => {
              const docs = (data.kycDocuments || []).filter((doc: any) => doc.userId === drv.userId);
              const isPendingKyc = drv.kycStatus === 'PENDING_REVIEW' || drv.kycStatus === 'UNDER_REVIEW';
              return (
                <div
                  key={drv.id}
                  className={`p-5 rounded-3xl bg-white dark:bg-[#121522] border space-y-3 ${
                    isPendingKyc
                      ? 'border-amber-500/60 ring-1 ring-amber-500/30'
                      : 'border-indigo-100 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-black">{drv.fullName}</h3>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                            drv.kycStatus === 'APPROVED'
                              ? 'bg-emerald-500/20 text-teal-600 dark:text-emerald-400'
                              : isPendingKyc
                              ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/30'
                              : 'bg-indigo-500/20 text-indigo-700 dark:text-sky-300'
                          }`}
                        >
                          {isPendingKyc ? 'NEW REGISTRATION — PENDING KYC VERIFICATION' : drv.kycStatus}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-slate-700 dark:text-zinc-300 font-mono text-[10px]">
                          {drv.vehicleType} • {drv.vehicleRegNumber}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-zinc-400 mt-1">
                        Phone: {drv.phone} &bull; DL: {drv.drivingLicense} &bull; PAN: {drv.panNumber} &bull; Aadhaar: {drv.aadhaarMasked} &bull; Trips: {drv.totalTrips} &bull; Earnings: ₹{drv.totalEarnings}
                      </p>
                    </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        adminAction({ action: 'reviewDriverKyc', userId: drv.userId, decision: 'APPROVED' }, `Approved ${drv.fullName}`)
                      }
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black cursor-pointer"
                    >
                      Approve KYC
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminAction({ action: 'reviewDriverKyc', userId: drv.userId, decision: 'REJECTED' }, `Rejected ${drv.fullName}`)
                      }
                      className="px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 font-bold cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminAction({ action: 'reviewDriverKyc', userId: drv.userId, decision: 'SUSPENDED' }, `Suspended ${drv.fullName}`)
                      }
                      className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-slate-700 dark:text-zinc-300 font-bold cursor-pointer"
                    >
                      Suspend
                    </button>
                  </div>
                </div>

                {docs.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-indigo-100 dark:border-zinc-800">
                    {docs.map((doc: any) => (
                      <div key={doc.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-100 dark:border-zinc-800 flex items-center justify-between">
                        <div>
                          <span className="font-bold text-indigo-700 dark:text-sky-300 block">{doc.docType}</span>
                          <span className="font-mono text-[10px] text-slate-600 dark:text-zinc-400">{doc.docNumber}</span>
                        </div>
                        <span className="text-[10px] font-bold text-slate-700 dark:text-zinc-300">{doc.status}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Per-Vehicle Verification & Approval Desk */}
                {Array.isArray(drv.vehicles) && drv.vehicles.length > 0 && (
                  <div className="pt-3 border-t border-indigo-100 dark:border-zinc-800 space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-zinc-400 block">
                      Registered Driver Vehicles ({drv.vehicles.length}) — Individual Vehicle Document Approval
                    </span>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {drv.vehicles.map((veh: any) => (
                        <div key={veh.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900/80 border border-indigo-100 dark:border-zinc-800 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <span className="font-black text-slate-900 dark:text-white">{veh.vehicleModel}</span>
                              <span className="ml-2 font-mono text-[10px] text-indigo-600 dark:text-sky-400">{veh.regNumber}</span>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                              veh.kycStatus === 'APPROVED'
                                ? 'bg-emerald-500/20 text-emerald-500'
                                : veh.kycStatus === 'REJECTED'
                                ? 'bg-rose-500/20 text-rose-400'
                                : 'bg-amber-500/20 text-amber-400'
                            }`}>
                              {veh.kycStatus}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-600 dark:text-zinc-400 font-mono">
                            {veh.vehicleType} &bull; Max {veh.maxPayloadKg}kg &bull; RC: {veh.rcNumber} &bull; Ins: {veh.insuranceNumber} &bull; Fit: {veh.fitnessCertNo}
                          </div>
                          <div className="flex items-center gap-2 pt-1 flex-wrap">
                            <input
                              type="text"
                              placeholder="Review note / rejection reason..."
                              value={rejectionNotes[veh.id] || ''}
                              onChange={e => setRejectionNotes(p => ({ ...p, [veh.id]: e.target.value }))}
                              className="flex-1 min-w-[140px] px-2 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-indigo-200 dark:border-zinc-700 text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                adminAction(
                                  {
                                    action: 'reviewDriverVehicle',
                                    userId: drv.userId,
                                    vehicleId: veh.id,
                                    decision: 'APPROVED',
                                    notes: rejectionNotes[veh.id],
                                  },
                                  `Approved ${veh.vehicleModel} (${veh.regNumber})`
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-emerald-500 text-black font-black text-[11px] cursor-pointer"
                            >
                              Approve Vehicle
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                adminAction(
                                  {
                                    action: 'reviewDriverVehicle',
                                    userId: drv.userId,
                                    vehicleId: veh.id,
                                    decision: 'REJECTED',
                                    notes: rejectionNotes[veh.id] || 'Vehicle documents incomplete/rejected',
                                  },
                                  `Rejected ${veh.vehicleModel} (${veh.regNumber})`
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-400 font-bold text-[11px] cursor-pointer"
                            >
                              Reject Vehicle
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 3. VEHICLE PRICING ENGINE */}
      {tab === 'fleet' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {(data.vehicleCategories || []).map((v: any) => (
            <form
              key={v.type}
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
                    dimensionsLabel: String(fd.get('dimensionsLabel') || ''),
                    isAvailable: fd.get('isAvailable') === 'on',
                  }),
                });
                if (res.ok) {
                  showToast(`Updated ${v.name} pricing rules!`);
                  loadAdminData();
                }
              }}
              className="p-5 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-black text-sm">{v.name}</h3>
                  <span className="font-mono text-[10px] text-indigo-600 dark:text-sky-400">{v.type}</span>
                </div>
                <label className="flex items-center gap-1.5 font-bold cursor-pointer">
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
                    <label className="block text-[10px] text-slate-600 dark:text-zinc-400 mb-1">{f.label}</label>
                    <input
                      type="number"
                      step="0.5"
                      name={f.name}
                      defaultValue={f.val}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="w-full py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white font-black cursor-pointer"
              >
                Save Vehicle Rules
              </button>
            </form>
          ))}
        </div>
      )}

      {/* 4. DELIVERIES & DISPATCH CONSOLE */}
      {tab === 'deliveries' && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={bookingSearch}
              onChange={e => setBookingSearch(e.target.value)}
              placeholder="Search Tracking ID or Customer..."
              className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 text-slate-900 dark:text-white"
            />
            {['ALL', 'ACTIVE', 'SEARCHING_FOR_DRIVER', 'PORTER_DIRECT', 'MARKETPLACE_LINKED', 'DELIVERED', 'CANCELLED'].map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setDeliveryStatusFilter(st)}
                className={`px-3 py-2 rounded-xl border font-bold cursor-pointer ${
                  deliveryStatusFilter === st ? 'bg-gradient-to-r from-indigo-600 to-teal-500 text-white border-indigo-300' : 'bg-white dark:bg-[#121522] border-indigo-100 dark:border-zinc-800 text-slate-700 dark:text-zinc-300'
                }`}
              >
                {st.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredDeliveries.map(del => (
              <div key={del.id} className="p-4 rounded-2xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-black text-indigo-600 dark:text-sky-400">#{del.trackingNumber}</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-teal-700 dark:text-emerald-300 font-bold text-[10px]">
                      {del.status}
                    </span>
                    <span className="text-slate-600 dark:text-zinc-400">{del.vehicleName} &bull; {del.distanceKm} km &bull; ₹{del.pricing?.totalAmount}</span>
                  </div>
                  <p className="text-slate-900 dark:text-white font-bold">
                    {del.customerName} &bull; {del.pickup.address} &rarr; {del.drop.address}
                  </p>
                  <p className="text-slate-600 dark:text-zinc-400">
                    Driver: <strong className="text-slate-900 dark:text-white">{del.driverName || 'UNASSIGNED'}</strong>
                    {del.proofOfDelivery?.receiverName ? ` • POD: ${del.proofOfDelivery.receiverName}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={assignDriverMap[del.id] || ''}
                    onChange={e => setAssignDriverMap(p => ({ ...p, [del.id]: e.target.value }))}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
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
                      if (!dId) return;
                      await fetch('/api/deliveries', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: del.id, driverId: dId }),
                      });
                      showToast('Driver assigned manually!');
                      loadAdminData();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                  >
                    Assign
                  </button>
                  <Link
                    href={`/tracking/${del.id}`}
                    className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-slate-900 dark:text-white font-bold"
                  >
                    Track / POD
                  </Link>
                  {del.status !== 'CANCELLED' && del.status !== 'DELIVERED' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch('/api/deliveries', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ id: del.id, action: 'cancel', reason: 'Admin cancellation' }),
                        });
                        showToast('Booking cancelled by Admin.');
                        loadAdminData();
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. SELLER VERIFICATION, MARKETPLACE ORDERS & LISTINGS MODERATION */}
      {tab === 'marketplace' && (
        <div className="space-y-6 text-xs">
          {/* Seller KYC Verification Queue */}
          <div className="space-y-3">
            <h3 className="font-black text-sm text-indigo-600 dark:text-sky-400">
              Seller Verification &amp; Onboarding Queue ({(data.sellers || []).length})
            </h3>
            {(data.sellers || []).map((sel: any) => (
              <div
                key={sel.id}
                className="p-4 rounded-2xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-2.5"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-black text-sm text-slate-900 dark:text-white">{sel.storeName}</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                          sel.kycStatus === 'APPROVED'
                            ? 'bg-emerald-500/20 text-emerald-500'
                            : sel.kycStatus === 'REJECTED' || sel.kycStatus === 'SUSPENDED'
                            ? 'bg-rose-500/20 text-rose-400'
                            : 'bg-amber-500/20 text-amber-400'
                        }`}
                      >
                        {sel.kycStatus}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-zinc-400 mt-1">
                      Owner: {sel.fullName} &bull; {sel.phone} &bull; PAN: <strong className="font-mono">{sel.panNumber}</strong>
                      {sel.gstin ? ` • GSTIN: ${sel.gstin}` : ''} &bull; Bank A/C: ****{String(sel.bankAccountNo || '').slice(-4)} ({sel.bankIfsc || 'N/A'})
                    </p>
                    {sel.address && <p className="text-[11px] text-slate-500 mt-0.5">Address: {sel.address}</p>}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      placeholder="Review note / reason..."
                      value={rejectionNotes[sel.id] || ''}
                      onChange={e => setRejectionNotes(p => ({ ...p, [sel.id]: e.target.value }))}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        adminAction(
                          { action: 'reviewSellerKyc', userId: sel.userId, decision: 'APPROVED', notes: rejectionNotes[sel.id] },
                          `Approved seller ${sel.storeName}`
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-emerald-500 text-black font-black cursor-pointer"
                    >
                      Approve Seller
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminAction(
                          {
                            action: 'reviewSellerKyc',
                            userId: sel.userId,
                            decision: 'REJECTED',
                            notes: rejectionNotes[sel.id] || 'Documents require resubmission',
                          },
                          `Rejected seller ${sel.storeName}`
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-400 font-bold cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminAction(
                          { action: 'reviewSellerKyc', userId: sel.userId, decision: 'SUSPENDED', notes: rejectionNotes[sel.id] },
                          `Suspended seller ${sel.storeName}`
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-zinc-800 text-zinc-300 font-bold cursor-pointer"
                    >
                      Suspend
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Unified Marketplace Orders (Self-Pickup + Porter Delivery) */}
          <div className="space-y-3">
            <h3 className="font-black text-sm text-indigo-600 dark:text-sky-400">
              Marketplace Orders (Self-Pickup &amp; Porter Delivery) ({(data.orders || []).length})
            </h3>
            {(data.orders || []).length === 0 ? (
              <p className="text-slate-500 dark:text-zinc-400">No marketplace orders placed yet.</p>
            ) : (
              (data.orders || []).map((ord: any) => (
                <div
                  key={ord.id}
                  className="p-4 rounded-2xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-black text-indigo-600 dark:text-sky-400">#{ord.orderNumber}</span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-sky-300 font-bold text-[10px]">
                        {ord.fulfillmentMode || 'PORTER_DELIVERY'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-bold text-[10px]">
                        Escrow: {ord.escrowStatus}
                      </span>
                    </div>
                    <p className="font-bold text-slate-900 dark:text-white mt-1">{ord.listingTitle}</p>
                    <p className="text-slate-600 dark:text-zinc-400">
                      Buyer: {ord.buyerName} &bull; Seller: {ord.sellerName} &bull; Total ₹{ord.totalAmount}
                      {ord.linkedDelivery ? ` • Porter #${ord.linkedDelivery.trackingNumber} (${ord.linkedDelivery.status})` : ` • Self-Pickup (${ord.selfPickupStatus || 'CONFIRMED'})`}
                    </p>
                  </div>
                  {ord.deliveryId && (
                    <Link
                      href={`/tracking/${ord.deliveryId}`}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white font-bold text-xs shrink-0"
                    >
                      Inspect Linked Delivery
                    </Link>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="space-y-3">
            <h3 className="font-black text-sm text-indigo-600 dark:text-sky-400">Product Listings Moderation ({listingsList.length})</h3>
            {listingsList.map(l => (
              <div key={l.id} className="p-4 rounded-2xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img src={l.images?.[0]} alt={l.title} className="w-12 h-12 rounded-xl object-cover border border-indigo-200 dark:border-zinc-700" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{l.title}</span>
                      <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-[10px] font-bold">
                        {l.verificationStatus} &bull; {l.status}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-zinc-400">₹{l.price} &bull; Seller: {l.sellerName} &bull; {l.category}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/listings', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: l.id, verificationStatus: 'APPROVED' }),
                      });
                      const json = await res.json().catch(() => ({}));
                      if (!res.ok || !json?.success) {
                        showToast(json?.error || 'Failed to approve listing.');
                        return;
                      }
                      showToast('Listing approved & synced to Buyer TradeSquare!');
                      await Promise.all([loadAdminData(), syncFromServer()]);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500 text-black font-black cursor-pointer"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/listings', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: l.id, isFeatured: !l.isFeatured }),
                      });
                      if (!res.ok) {
                        showToast('Failed updating featured status.');
                        return;
                      }
                      await Promise.all([loadAdminData(), syncFromServer()]);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-indigo-500/20 text-indigo-700 dark:text-sky-300 font-bold cursor-pointer"
                  >
                    {l.isFeatured ? 'Unfeature' : 'Feature'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch(`/api/listings?id=${l.id}`, { method: 'DELETE' });
                      if (!res.ok) {
                        showToast('Failed removing listing.');
                        return;
                      }
                      showToast('Listing removed.');
                      await Promise.all([loadAdminData(), syncFromServer()]);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 font-bold cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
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
                className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 hover:bg-indigo-50 dark:hover:bg-zinc-800 border border-indigo-200 dark:border-zinc-700 font-bold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-teal-600 dark:text-emerald-400" />
                <span className="capitalize">Download {ds} CSV</span>
              </a>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-2.5">
              <h4 className="font-black text-sm text-teal-600 dark:text-emerald-400">Driver Payout Queue ({(data.payouts || []).length})</h4>
              {(data.payouts || []).map((p: any) => (
                <div key={p.id} className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">{p.driverName}</span>
                    <span className="block text-[10px] font-mono text-slate-600 dark:text-zinc-400">{p.referenceId} • {p.status}</span>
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

              <h4 className="font-black text-sm text-indigo-600 dark:text-sky-400 pt-2">Pending Withdrawal Requests ({(data.withdrawalRequests || []).length})</h4>
              {(data.withdrawalRequests || []).map((w: any) => (
                <div key={w.id} className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">{w.driverName}</span>
                    <span className="block text-[10px] font-mono text-slate-600 dark:text-zinc-400">{w.referenceId} • {w.bankIfsc} • {w.status}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-black text-indigo-700 dark:text-sky-300">₹{w.amount}</span>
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

            <div className="p-4 rounded-2xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-2.5">
              <h4 className="font-black text-sm text-indigo-600 dark:text-sky-400">Payments &amp; Refunds ({(data.payments || []).length})</h4>
              {(data.payments || []).map((pay: any) => (
                <div key={pay.id} className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900 flex items-center justify-between">
                  <div>
                    <span className="font-mono text-slate-900 dark:text-white font-bold">{pay.providerOrderId}</span>
                    <span className="block text-[10px] text-slate-600 dark:text-zinc-400">{pay.entityType} • {pay.method} • {pay.status}</span>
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
          <div className="p-5 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">Vehicle Class GMV &amp; Utilization Analytics</h3>
              <span className="text-[11px] font-mono text-indigo-600 dark:text-sky-400">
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
                    <div className="w-full h-2.5 rounded-full bg-slate-50 dark:bg-zinc-900 overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-sky-500 to-teal-400" style={{ width: `${pct}%` }} />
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
            className="w-full sm:w-96 px-4 py-2.5 rounded-xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 text-slate-900 dark:text-white"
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
                  <div key={u.id} className="p-4 rounded-2xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-sm text-slate-900 dark:text-white">{u.fullName}</span>
                        <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-slate-700 dark:text-zinc-300 font-bold text-[10px]">{u.role}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${u.isSuspended ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-teal-600 dark:text-emerald-400'}`}>
                          {u.isSuspended ? 'SUSPENDED' : 'ACTIVE'}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-zinc-400 mt-1">
                        {u.email} &bull; {u.phone} &bull; Bookings: <strong className="text-white">{userBookings}</strong> &bull; Wallet: <strong className="text-teal-600 dark:text-emerald-400">₹{u.walletBalance}</strong> &bull; Points: <strong className="text-indigo-700 dark:text-sky-300">{u.loyaltyPoints || 0}</strong> &bull; Tickets: {userTickets}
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
            className="p-5 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-3"
          >
            <h4 className="font-black text-sm flex items-center gap-1.5">
              <Tag className="w-4 h-4 text-indigo-600 dark:text-sky-400" /> Promotional Offers &amp; Coupons (With Expiry &amp; Usage Caps)
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <input
                type="text"
                required
                value={couponCode}
                onChange={e => setCouponCode(e.target.value.toUpperCase())}
                placeholder="Code"
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 font-mono"
              />
              <select
                value={couponType}
                onChange={e => setCouponType(e.target.value as any)}
                className="px-2 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
              >
                <option value="FLAT">FLAT ₹</option>
                <option value="PERCENT">PERCENT %</option>
              </select>
              <input
                type="number"
                value={couponVal}
                onChange={e => setCouponVal(Number(e.target.value))}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
                title="Discount Value"
              />
              <input
                type="number"
                value={couponLimit}
                onChange={e => setCouponLimit(Number(e.target.value))}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
                title="Usage Limit"
              />
              <input
                type="date"
                value={couponExpiry}
                onChange={e => setCouponExpiry(e.target.value)}
                className="px-2 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-500 text-white font-black cursor-pointer">
              Save Promotional Coupon
            </button>
            {(data.coupons || []).map((c: any) => (
              <div key={c.code} className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-indigo-700 dark:text-sky-300">{c.code}</span>
                  <span className="text-slate-600 dark:text-zinc-400 ml-2">{c.description}</span>
                </div>
                <span className="text-[10px] font-mono text-slate-600 dark:text-zinc-400">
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
            className="p-5 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-3"
          >
            <h4 className="font-black text-sm flex items-center gap-1.5">
              <Settings className="w-4 h-4 text-blue-400" /> Pricing Versioning &amp; Cancellation Policy (v{data.settings?.pricingVersion || 1})
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="text-[10px] text-slate-600 dark:text-zinc-400 block">Cancel Fee (₹)</label>
                <input name="cancellationFeeAmount" type="number" defaultValue={data.settings?.cancellationFeeAmount || 50} className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700" />
              </div>
              <div>
                <label className="text-[10px] text-slate-600 dark:text-zinc-400 block">Free Window (m)</label>
                <input name="freeCancelWindowMinutes" type="number" defaultValue={data.settings?.freeCancelWindowMinutes || 5} className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700" />
              </div>
              <div>
                <label className="text-[10px] text-slate-600 dark:text-zinc-400 block">Commission %</label>
                <input name="deliveryCommissionPercent" type="number" step="0.5" defaultValue={data.settings?.deliveryCommissionPercent || 12.5} className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700" />
              </div>
              <div>
                <label className="text-[10px] text-slate-600 dark:text-zinc-400 block">GST %</label>
                <input name="gstRatePercent" type="number" defaultValue={data.settings?.gstRatePercent || 18} className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700" />
              </div>
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white font-black cursor-pointer">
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
            className="p-5 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-3"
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
                className="col-span-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
              />
              <input
                type="number"
                step="0.05"
                value={peakInput}
                onChange={e => setPeakInput(Number(e.target.value))}
                title="Peak Multiplier"
                className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
              />
              <button type="submit" className="px-3 py-2 rounded-xl bg-emerald-500 text-black font-black cursor-pointer">
                Add/Edit
              </button>
            </div>
            {(data.serviceAreas || []).map((a: any) => (
              <div key={a.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 flex justify-between">
                <span className="font-bold text-slate-900 dark:text-white">{a.city}, {a.state}</span>
                <span className="font-mono text-slate-600 dark:text-zinc-400">Radius: {a.dispatchRadiusKm}km • Peak: {a.peakMultiplier}x</span>
              </div>
            ))}
          </form>
        </div>
      )}

      {/* 8. DISPUTES & SUPPORT */}
      {tab === 'disputes' && (
        <div className="space-y-3 text-xs">
          {(data.disputes || []).map((dsp: any) => (
            <div key={dsp.id} className="p-4 rounded-2xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <span className="font-bold text-rose-300">{dsp.title} ({dsp.status})</span>
                <p className="text-slate-600 dark:text-zinc-400">{dsp.description}</p>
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
            <div key={t.id} className="p-4 rounded-2xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <span className="font-mono text-indigo-600 dark:text-sky-400 font-bold">{t.id} • {t.category}</span>
                <p className="font-bold text-slate-900 dark:text-white">{t.subject}</p>
                <p className="text-slate-600 dark:text-zinc-400">{t.message}</p>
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
            <div key={log.id} className="p-3.5 rounded-2xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <span className="font-mono font-bold text-indigo-600 dark:text-sky-400">{log.action}</span>
                <span className="text-slate-600 dark:text-zinc-400 ml-2">[{log.module}] by {log.adminName}</span>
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
          <div className="p-4 rounded-2xl bg-[#0b1022]/90 border border-slate-800/90 space-y-2.5 mt-4">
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
                      ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white border-indigo-400 font-black shadow-md shadow-indigo-600/20'
                      : 'bg-[#080d1c] text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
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
