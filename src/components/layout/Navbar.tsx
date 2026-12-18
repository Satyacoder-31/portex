'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Truck,
  PlusCircle,
  Search,
  MapPin,
  MessageSquare,
  Package,
  ShieldCheck,
  User as UserIcon,
  ChevronDown,
  ChevronRight,
  Menu,
  X,
  Bell,
  Sparkles,
  Smartphone,
  Check,
  SlidersHorizontal,
  ArrowRight,
  Compass,
  Building2,
  HelpCircle,
  Sun,
  Moon,
  Banknote,
  Navigation,
  ShoppingBag,
  FileText,
  Settings,
  Mic,
  Wallet,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import { UserRole } from '@/types';
import { CATEGORIES } from '@/lib/data/mockData';
import { GoogleLogo } from '@/components/auth/GoogleAccountChooserModal';

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    userRole,
    setUserRole,
    currentUser,
    isLoggedIn,
    enabledRoles,
    buyerProfile,
    sellerProfile,
    switchProfileMode,
    deliveries,
    conversations,
    listings,
    theme,
    toggleTheme,
    openAuthModal,
    logoutUser,
    openGoogleChooser,
    googleAccounts,
    switchGoogleAccount,
    openVoiceSearch,
  } = usePortex();

  const [selectedCity, setSelectedCity] = useState('Lucknow');
  const [showCityDropdown, setShowCityDropdown] = useState(false);
  const [showProfileDropdown, setShowProfileDropdown] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  const cityDropdownRef = useRef<HTMLDivElement>(null);
  const profileDropdownRef = useRef<HTMLDivElement>(null);
  const notifDropdownRef = useRef<HTMLDivElement>(null);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [notificationsList, setNotificationsList] = useState<any[]>([]);
  const [unreadNotifs, setUnreadNotifs] = useState(0);

  const loadNotifications = React.useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        if (d.success) {
          setNotificationsList(d.notifications || []);
          setUnreadNotifs(d.unreadCount || 0);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (isLoggedIn) {
      loadNotifications();
      const timer = setInterval(loadNotifications, 12000);
      const activeDisplayName =
    userRole === 'SELLER'
      ? sellerProfile?.storeName || currentUser.name
      : buyerProfile?.displayName || currentUser.name;
  const activeDisplayAvatar =
    userRole === 'SELLER'
      ? sellerProfile?.profilePhotoUrl || sellerProfile?.shopLogoUrl || currentUser.avatar
      : buyerProfile?.profilePhotoUrl || currentUser.avatar;
  const hasDualBuyerSeller =
    enabledRoles.includes('BUYER') && enabledRoles.includes('SELLER');

  return () => clearInterval(timer);
    }
  }, [isLoggedIn, loadNotifications]);

  useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    const activeDisplayName =
    userRole === 'SELLER'
      ? sellerProfile?.storeName || currentUser.name
      : buyerProfile?.displayName || currentUser.name;
  const activeDisplayAvatar =
    userRole === 'SELLER'
      ? sellerProfile?.profilePhotoUrl || sellerProfile?.shopLogoUrl || currentUser.avatar
      : buyerProfile?.profilePhotoUrl || currentUser.avatar;
  const hasDualBuyerSeller =
    enabledRoles.includes('BUYER') && enabledRoles.includes('SELLER');

  return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (cityDropdownRef.current && !cityDropdownRef.current.contains(event.target as Node)) {
        setShowCityDropdown(false);
      }
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(event.target as Node)) {
        setShowProfileDropdown(false);
      }
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(event.target as Node)) {
        setShowNotifDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    const activeDisplayName =
    userRole === 'SELLER'
      ? sellerProfile?.storeName || currentUser.name
      : buyerProfile?.displayName || currentUser.name;
  const activeDisplayAvatar =
    userRole === 'SELLER'
      ? sellerProfile?.profilePhotoUrl || sellerProfile?.shopLogoUrl || currentUser.avatar
      : buyerProfile?.profilePhotoUrl || currentUser.avatar;
  const hasDualBuyerSeller =
    enabledRoles.includes('BUYER') && enabledRoles.includes('SELLER');

  return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileMenuOpen(false);
    setMobileSearchOpen(false);
  }, [pathname]);

  const handleInstallApp = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') setDeferredPrompt(null);
    } else {
      alert(
        'To install PORTEX as an App:\n\n• On Chrome/Edge (PC): Click the Install icon (⊕) in the browser URL bar.\n• On Android: Tap Chrome menu (⋮) → "Install app" or "Add to Home screen".\n• On iPhone: Tap Share (⎋) in Safari → "Add to Home Screen".'
      );
    }
  };

  const getSearchPlaceholder = (role: UserRole) => {
    switch (role) {
      case 'DRIVER':
        return 'Search Trip ID, Pickup Location, Hub or Dispatch...';
      case 'ENTERPRISE':
        return 'Search Consignment, E-Way Bill, Dock or Fleet Driver...';
      case 'SELLER':
        return 'Search Your Listings, Buyer Inquiries, SKU...';
      case 'BUYER':
      default:
        return 'Search cars, laptops, mini trucks, or places...';
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      if (userRole === 'DRIVER') {
        router.push(`/dashboard?tab=trips&q=${encodeURIComponent(searchQuery.trim())}`);
      } else if (userRole === 'ENTERPRISE') {
        router.push(`/tracking?q=${encodeURIComponent(searchQuery.trim())}`);
      } else if (userRole === 'SELLER') {
        router.push(`/dashboard?tab=listings&q=${encodeURIComponent(searchQuery.trim())}`);
      } else {
        router.push(`/marketplace?q=${encodeURIComponent(searchQuery.trim())}`);
      }
      setMobileSearchOpen(false);
    }
  };

  const activeDeliveriesCount = deliveries.filter(d => d.status !== 'DELIVERED').length;
  const unreadMessagesCount = conversations.reduce((acc, c) => acc + c.unreadCount, 0);

  const cities = [
    { name: 'Lucknow', state: 'Uttar Pradesh', hub: 'Central Hub' },
    { name: 'Delhi NCR', state: 'Delhi', hub: 'Express Hub' },
    { name: 'Bangalore', state: 'Karnataka', hub: 'Tech Hub' },
    { name: 'Mumbai', state: 'Maharashtra', hub: 'Metro Hub' },
    { name: 'Hyderabad', state: 'Telangana', hub: 'South Hub' },
  ];

  const roleMeta: Record<UserRole, { title: string; color: string; badge: string; desc: string }> = {
    BUYER: { title: 'Buyer Mode', color: 'bg-indigo-600', badge: 'Shopper', desc: 'Browse marketplace & book deliveries' },
    SELLER: { title: 'Seller Mode', color: 'bg-violet-600', badge: 'Merchant', desc: 'Manage your listings & accept offers' },
    DRIVER: { title: 'Driver Partner', color: 'bg-teal-600', badge: 'Logistics', desc: 'Accept trips, view earnings & GPS route' },
    ADMIN: { title: 'Admin Console', color: 'bg-sky-600', badge: 'Operations', desc: 'Platform GMV, KYC & GST settings' },
    ENTERPRISE: { title: 'PORTEX Services', color: 'bg-indigo-700', badge: 'Business', desc: 'Bulk freight, B2B contracts & GST invoicing' },
  };

  const activeDisplayName =
    userRole === 'SELLER'
      ? sellerProfile?.storeName || currentUser.name
      : buyerProfile?.displayName || currentUser.name;
  const activeDisplayAvatar =
    userRole === 'SELLER'
      ? sellerProfile?.profilePhotoUrl || sellerProfile?.shopLogoUrl || currentUser.avatar
      : buyerProfile?.profilePhotoUrl || currentUser.avatar;
  const hasDualBuyerSeller =
    enabledRoles.includes('BUYER') && enabledRoles.includes('SELLER');

  return (
    <>
      <header className="sticky top-0 z-50 bg-white/90 dark:bg-[#0f1118]/90 text-slate-900 dark:text-white backdrop-blur-2xl border-b border-indigo-100/80 dark:border-indigo-950/60 transition-colors shadow-xs w-full max-w-full overflow-x-clip">
        {/* Subtle top gradient hairline */}
        <div className="h-[2px] w-full bg-gradient-to-r from-indigo-600 via-sky-500 to-teal-500" />
        {/* Clean Single-Row Header */}
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4 w-full">
          {/* Left: Mobile Trigger, Brand Lockup & City Picker */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-xl text-slate-600 dark:text-zinc-300 hover:bg-indigo-50 dark:hover:bg-zinc-800 transition-colors"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5 text-slate-900 dark:text-indigo-300" />
            </button>

            <Link href="/" className="flex items-center gap-2.5 group shrink-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-slate-900 via-indigo-800 to-teal-600 dark:from-indigo-500 dark:via-sky-500 dark:to-teal-500 text-white flex items-center justify-center font-black text-base shadow-sm transition-transform group-hover:scale-105">
                P
              </div>
              <span className="font-black text-lg sm:text-xl tracking-tight text-slate-900 dark:text-white">
                PORT<span className="bg-gradient-to-r from-indigo-600 to-teal-500 dark:from-indigo-400 dark:to-teal-400 bg-clip-text text-transparent">EX</span>
              </span>
            </Link>

            {/* Compact City Selector Pill */}
            <div className="relative" ref={cityDropdownRef}>
              <button
                onClick={() => setShowCityDropdown(!showCityDropdown)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-slate-50 to-indigo-50/70 dark:from-zinc-900 dark:to-indigo-950/40 hover:from-indigo-50 hover:to-sky-50 dark:hover:from-zinc-800 dark:hover:to-indigo-950/60 text-slate-700 dark:text-zinc-200 text-xs font-semibold transition-all border border-indigo-100 dark:border-zinc-800 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="truncate max-w-[68px] sm:max-w-[96px]">{selectedCity}</span>
                <ChevronDown className="w-3 h-3 text-slate-400 dark:text-zinc-500 shrink-0" />
              </button>

              {showCityDropdown && (
                <div className="absolute left-0 mt-2 w-56 bg-white dark:bg-[#121522] rounded-2xl shadow-2xl border border-indigo-100 dark:border-indigo-900/50 p-2 z-50 animate-in fade-in slide-in-from-top-2">
                  <div className="px-2.5 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Select City Hub
                  </div>
                  {cities.map(c => (
                    <button
                      key={c.name}
                      onClick={() => {
                        setSelectedCity(c.name);
                        setShowCityDropdown(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition-colors ${
                        selectedCity === c.name
                          ? 'bg-gradient-to-r from-indigo-50 to-sky-50 dark:from-indigo-950/60 dark:to-sky-950/50 text-indigo-600 dark:text-indigo-300 font-bold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div>
                        <div>{c.name}</div>
                        <span className="text-[10px] text-slate-400 block">{c.state}</span>
                      </div>
                      {selectedCity === c.name && <Check className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Center: Clean 4-Item Floating Pill Menu (Desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-0.5 rounded-full bg-gradient-to-r from-slate-100/90 via-indigo-50/70 to-sky-50/80 dark:from-zinc-900/95 dark:via-[#141620] dark:to-[#161925] border border-indigo-100/90 dark:border-zinc-800 p-1"
          >
            {[
              { href: '/', label: 'Home' },
              { href: '/deliver', label: 'Cargo' },
              { href: '/marketplace', label: 'TradeSquare' },
              { href: '/maps', label: 'Maps' },
            ].map(item => {
              const isActive = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);

  return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-gradient-to-r from-slate-900 via-indigo-900 to-teal-800 dark:from-indigo-500 dark:via-sky-500 dark:to-teal-500 text-white font-bold shadow-sm'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right: Search Toggle + Primary CTA + Utility Capsule + Profile Pill */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Compact Search Toggle (Desktop & Mobile) */}
            <button
              onClick={() => setMobileSearchOpen(!mobileSearchOpen)}
              className="flex items-center gap-1.5 h-9 px-2.5 lg:px-3.5 rounded-full bg-gradient-to-r from-slate-50 to-indigo-50/60 dark:from-zinc-900 dark:to-[#161a26] hover:from-indigo-50 hover:to-sky-50 dark:hover:from-zinc-800 border border-indigo-100 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 text-xs font-medium cursor-pointer transition-colors"
              aria-label="Toggle search bar"
              title="Search marketplace, vehicles & places"
            >
              <Search className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span className="hidden lg:inline">Search</span>
            </button>

            {/* Primary CTA on large desktop */}
            {userRole === 'DRIVER' ? (
              <Link
                href="/driver"
                className="hidden lg:flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-gradient-to-r from-sky-600 to-teal-600 hover:from-sky-500 hover:to-teal-500 text-white font-bold text-xs shadow-xs whitespace-nowrap"
              >
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                <span>Pilot Cockpit</span>
              </Link>
            ) : (
              <Link
                href="/sell"
                className="hidden xl:flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white font-semibold text-xs shadow-sm whitespace-nowrap transition-all"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Post Ad</span>
              </Link>
            )}

            {/* Grouped Clean Utility Icons Capsule */}
            <div className="hidden sm:flex items-center gap-0.5 bg-gradient-to-r from-slate-100 to-indigo-50/60 dark:from-zinc-900 dark:via-[#141620] dark:to-[#161925] border border-indigo-100/90 dark:border-zinc-800 rounded-full p-0.5">
              {/* Real-Time Notification Bell */}
              <div className="relative" ref={notifDropdownRef}>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifDropdown(!showNotifDropdown);
                    if (!showNotifDropdown && isLoggedIn) loadNotifications();
                  }}
                  className="relative p-1.5 rounded-full text-slate-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-white hover:bg-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  title="Real-Time Notifications"
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifs > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-3.5 px-1 bg-gradient-to-r from-indigo-600 to-teal-500 text-white text-[9px] font-black rounded-full flex items-center justify-center">
                      {unreadNotifs > 9 ? '9+' : unreadNotifs}
                    </span>
                  )}
                </button>

                {showNotifDropdown && (
                  <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#121522] rounded-2xl shadow-2xl border border-indigo-100 dark:border-indigo-900/50 p-3 z-50 space-y-2 text-xs">
                    <div className="flex items-center justify-between border-b border-indigo-100 dark:border-zinc-800 pb-2">
                      <span className="font-black text-slate-900 dark:text-white">Notifications ({unreadNotifs} unread)</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch('/api/notifications', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ markAll: true }),
                          });
                          loadNotifications();
                        }}
                        className="text-[11px] font-bold text-indigo-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-1.5">
                      {notificationsList.length === 0 ? (
                        <p className="text-slate-500 dark:text-zinc-400 py-4 text-center">No notifications yet.</p>
                      ) : (
                        notificationsList.slice(0, 8).map(n => (
                          <Link
                            key={n.id}
                            href={n.actionUrl || '/dashboard'}
                            onClick={() => setShowNotifDropdown(false)}
                            className={`block p-2.5 rounded-xl border transition-colors ${
                              n.isRead
                                ? 'bg-slate-50/50 dark:bg-zinc-900/40 border-transparent'
                                : 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800'
                            }`}
                          >
                            <div className="font-bold text-slate-900 dark:text-white">{n.title}</div>
                            <div className="text-[11px] text-slate-600 dark:text-zinc-400 mt-0.5 line-clamp-2">{n.message}</div>
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <Link
                href="/chat"
                className="relative p-1.5 rounded-full text-slate-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-white hover:bg-white dark:hover:bg-zinc-800 transition-colors"
                title="Chat & Offers"
              >
                <MessageSquare className="w-4 h-4" />
                {unreadMessagesCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 bg-gradient-to-r from-rose-500 to-pink-600 text-white text-[9px] font-black rounded-full flex items-center justify-center">
                    {unreadMessagesCount}
                  </span>
                )}
              </Link>
              <Link
                href="/tracking"
                className="relative p-1.5 rounded-full text-slate-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-white hover:bg-white dark:hover:bg-zinc-800 transition-colors"
                title="Active Shipments"
              >
                <Package className="w-4 h-4" />
                {activeDeliveriesCount > 0 && (
                  <span className="w-2 h-2 bg-teal-500 rounded-full absolute top-1 right-1" />
                )}
              </Link>
              <button
                onClick={toggleTheme}
                className="p-1.5 rounded-full text-slate-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-sky-300 hover:bg-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label="Toggle dark and light mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-sky-300" /> : <Moon className="w-4 h-4 text-indigo-700" />}
              </button>
            </div>

            {/* Profile & Auth Menu */}
            {!isLoggedIn ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/login"
                  className="h-9 px-3.5 rounded-full border border-indigo-200/80 dark:border-zinc-700 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-indigo-50 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <span>Login</span>
                </Link>
                <Link
                  href="/login?tab=register"
                  className="hidden sm:flex h-9 px-4 rounded-full bg-gradient-to-r from-slate-900 via-indigo-900 to-teal-800 hover:from-indigo-600 hover:to-teal-600 dark:from-white dark:to-indigo-100 text-white dark:text-slate-950 text-xs font-bold items-center whitespace-nowrap transition-all"
                >
                  <span>Sign up</span>
                </Link>
              </div>
            ) : (
              <div className="relative" ref={profileDropdownRef}>
                <button
                  onClick={() => setShowProfileDropdown(!showProfileDropdown)}
                  className="group flex items-center gap-2 p-1 sm:px-2.5 sm:py-1.5 rounded-full bg-gradient-to-r from-slate-100 to-indigo-50/70 dark:from-slate-800 dark:to-indigo-950/60 hover:from-indigo-50 hover:to-sky-50 border border-indigo-200/70 dark:border-indigo-900/50 shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  title={`Account: ${currentUser.name}`}
                  aria-label="Profile and account menu"
                >
                  <div className="relative flex-shrink-0">
                    <img
                      src={activeDisplayAvatar}
                      alt={activeDisplayName}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80';
                      }}
                      className="w-8 h-8 rounded-full object-cover ring-2 ring-indigo-500 ring-offset-1 ring-offset-white dark:ring-offset-slate-900 shadow-sm"
                    />
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${roleMeta[userRole].color} absolute -bottom-0.5 -right-0.5 border-2 border-white dark:border-slate-900`}
                    />
                  </div>

                  <div className="hidden sm:flex flex-col text-left leading-tight">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate max-w-[85px]">
                      {activeDisplayName.split(' ')[0]}
                    </span>
                    <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-300">
                      {roleMeta[userRole].title}
                    </span>
                  </div>

                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-transform duration-200 hidden sm:block" />
                </button>

                {showProfileDropdown && (
                  <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-[#121522] rounded-2xl shadow-2xl border border-indigo-100 dark:border-indigo-900/50 p-2 z-50 animate-in fade-in slide-in-from-top-2">
                    {/* User Profile Header */}
                    <div className="p-3 bg-gradient-to-br from-indigo-50/70 to-sky-50/70 dark:from-slate-800/80 dark:to-indigo-950/60 rounded-xl mb-2 flex items-center gap-3">
                      <img
                        src={activeDisplayAvatar}
                        alt={activeDisplayName}
                        className="w-10 h-10 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {activeDisplayName}
                        </h4>
                        <p className="text-[11px] text-slate-500 truncate">{currentUser.email}</p>
                        <span className="inline-block mt-0.5 text-[10px] font-bold px-2 py-0.2 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                          {roleMeta[userRole].title}
                        </span>
                      </div>
                    </div>

                    {hasDualBuyerSeller ? (
                      <div className="grid grid-cols-2 gap-1 p-1 mb-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-indigo-100 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await switchProfileMode('BUYER');
                            if (ok) {
                              setShowProfileDropdown(false);
                              router.push('/marketplace');
                            }
                          }}
                          className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                            userRole === 'BUYER'
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700'
                          }`}
                        >
                          Buyer Mode
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await switchProfileMode('SELLER');
                            if (ok) {
                              setShowProfileDropdown(false);
                              router.push('/dashboard?tab=listings');
                            }
                          }}
                          className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                            userRole === 'SELLER'
                              ? 'bg-violet-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700'
                          }`}
                        >
                          Seller Mode
                        </button>
                      </div>
                    ) : (userRole === 'BUYER' || userRole === 'SELLER') && (
                      <div className="mb-2 p-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-indigo-100 dark:border-slate-700 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400 px-1">
                          <span>Marketplace Options</span>
                          <span className="text-indigo-600 dark:text-indigo-300">
                            {userRole === 'BUYER' ? 'Buyer Active' : 'Seller Active'}
                          </span>
                        </div>
                        {userRole === 'BUYER' ? (
                          <Link
                            href="/dashboard?tab=profile#become-seller"
                            onClick={() => setShowProfileDropdown(false)}
                            className="w-full py-1.5 px-2.5 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-[11px] font-bold flex items-center justify-center gap-1 shadow-xs"
                          >
                            <Banknote className="w-3.5 h-3.5" />
                            <span>Become a Seller (Post &amp; Earn)</span>
                          </Link>
                        ) : (
                          <Link
                            href="/dashboard?tab=profile#activate-buyer"
                            onClick={() => setShowProfileDropdown(false)}
                            className="w-full py-1.5 px-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-[11px] font-bold flex items-center justify-center gap-1 shadow-xs"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>Activate Buyer Profile (Shop)</span>
                          </Link>
                        )}
                      </div>
                    )}

                    <div className="space-y-1">
                      <Link
                        href="/dashboard"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <UserIcon className="w-4 h-4 text-indigo-500" />
                        <span>My Dashboard &amp; Ads</span>
                      </Link>
                      <Link
                        href="/wallet"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Wallet className="w-4 h-4 text-emerald-500" />
                        <span>My Wallet</span>
                      </Link>
                      <Link
                        href="/negotiations"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <MessageSquare className="w-4 h-4 text-violet-500" />
                        <span>Buyer / Seller Negotiations</span>
                      </Link>
                      <Link
                        href="/maps"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Compass className="w-4 h-4 text-sky-500" />
                        <span>Ola Maps Explorer</span>
                      </Link>
                      <Link
                        href="/tracking"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Package className="w-4 h-4 text-teal-500" />
                        <span>Live Shipments ({activeDeliveriesCount})</span>
                      </Link>
                      <Link
                        href="/deliver"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Truck className="w-4 h-4 text-teal-500" />
                        <span>Book PORTEX Cargo Delivery</span>
                      </Link>
                      <Link
                        href="/business"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-teal-700 dark:text-teal-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Building2 className="w-4 h-4 text-teal-500" />
                        <span>Business &amp; Bulk Portal</span>
                      </Link>
                      <Link
                        href="/sell"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <PlusCircle className="w-4 h-4 text-indigo-500" />
                        <span>Post a Free Ad</span>
                      </Link>
                      <Link
                        href="/driver"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Navigation className="w-4 h-4 text-sky-500" />
                        <span>Driver Partner Hub</span>
                      </Link>
                      <Link
                        href="/admin"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Building2 className="w-4 h-4 text-violet-500" />
                        <span>Admin &amp; Business GST</span>
                      </Link>
                      <Link
                        href="/dashboard?tab=profile"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Settings className="w-4 h-4 text-indigo-500" />
                        <span>Edit Profile &amp; Settings</span>
                      </Link>
                      <a
                        href="/api/apk"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Smartphone className="w-4 h-4 text-teal-500" />
                        <span>Download Android App (APK)</span>
                      </a>

                      {/* Theme Switcher inside Profile Menu */}
                      <button
                        onClick={toggleTheme}
                        className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center justify-between transition-colors border-t border-slate-100 dark:border-slate-800 mt-1 pt-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          {theme === 'dark' ? (
                            <Sun className="w-4 h-4 text-sky-300" />
                          ) : (
                            <Moon className="w-4 h-4 text-indigo-600" />
                          )}
                          <span>Theme</span>
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-slate-700">
                          {theme === 'dark' ? 'Switch Light' : 'Switch Dark'}
                        </span>
                      </button>

                      {/* Log Out Button */}
                      <button
                        onClick={() => {
                          logoutUser();
                          setShowProfileDropdown(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 transition-colors cursor-pointer border-t border-slate-100 dark:border-slate-800 mt-1 pt-2"
                      >
                        <X className="w-4 h-4" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Expandable Quick Search Overlay Bar (Desktop & Mobile, only shown when toggled) */}
        {mobileSearchOpen && (
          <div className="px-4 py-3 bg-gradient-to-r from-slate-50 via-indigo-50/50 to-sky-50/50 dark:from-[#0e1017] dark:via-[#121625] dark:to-[#0f1722] border-t border-indigo-100/80 dark:border-zinc-800 animate-in fade-in slide-in-from-top-2">
            <form onSubmit={handleSearchSubmit} className="max-w-3xl mx-auto flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-2.5 text-indigo-500 dark:text-indigo-400" />
                <input
                  type="text"
                  placeholder={getSearchPlaceholder(userRole)}
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-10 py-2 bg-white dark:bg-zinc-900 rounded-full text-xs border border-indigo-200/80 dark:border-zinc-700 text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 shadow-xs"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    setMobileSearchOpen(false);
                    openVoiceSearch();
                  }}
                  className="absolute right-2.5 top-1.5 p-1 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-full cursor-pointer"
                  title="Speak search"
                  aria-label="Voice search"
                >
                  <Mic className="w-4 h-4" />
                </button>
              </div>
              <button
                type="submit"
                className="px-5 py-2 bg-gradient-to-r from-indigo-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white rounded-full text-xs font-bold shadow-sm cursor-pointer"
              >
                Search
              </button>
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                className="p-2 rounded-full text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                aria-label="Close search"
              >
                <X className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Mobile Slide-Over Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200 flex">
          <div className="w-[85%] max-w-sm bg-white dark:bg-[#0f1118] h-full shadow-2xl flex flex-col justify-between animate-in slide-in-from-left duration-300 overflow-y-auto">
            {/* Drawer Header */}
            <div className="p-5 border-b border-indigo-100/80 dark:border-slate-800 flex items-center justify-between">
              <Link href="/" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-teal-500 text-white flex items-center justify-center font-black text-lg">
                  P
                </div>
                <span className="font-black text-xl text-slate-900 dark:text-white">
                  PORT<span className="bg-gradient-to-r from-indigo-600 to-teal-500 dark:from-indigo-400 dark:to-teal-400 bg-clip-text text-transparent">EX</span>
                </span>
              </Link>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="p-5 space-y-5 flex-1">
              {/* Mobile Drawer Auth */}
              {!isLoggedIn ? (
                <div className="space-y-2">
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full py-3 px-4 bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white font-bold text-xs rounded-2xl shadow-md flex items-center justify-center gap-2"
                  >
                    <UserIcon className="w-4 h-4" />
                    <span>Sign In to PORTEX</span>
                  </Link>
                  <Link
                    href="/login?tab=register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full py-2.5 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-2"
                  >
                    <span>Create Free Account</span>
                  </Link>
                </div>
              ) : (
                <div className="space-y-2">
                  <Link
                    href="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-3.5 bg-gradient-to-r from-indigo-50 to-sky-50 dark:from-slate-800 dark:to-indigo-950/60 rounded-2xl border border-indigo-200/80 dark:border-slate-700 flex items-center gap-3.5 hover:shadow-md transition-all"
                  >
                    <div className="relative flex-shrink-0">
                      <img
                        src={currentUser.avatar}
                        alt={currentUser.name}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80';
                        }}
                        className="w-12 h-12 rounded-full object-cover ring-2 ring-indigo-500 shadow-md"
                      />
                      <span
                        className={`w-3 h-3 rounded-full ${roleMeta[userRole].color} absolute bottom-0 right-0 border-2 border-white dark:border-slate-900`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h4 className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                          {currentUser.name}
                        </h4>
                        <ShieldCheck className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" />
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">{currentUser.email}</p>
                      <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                        {roleMeta[userRole].title} Mode
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </Link>

                  <Link
                    href="/dashboard?tab=profile"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full py-2 px-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-xl flex items-center justify-between transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <Settings className="w-4 h-4 text-indigo-500" />
                      <span>Edit Profile &amp; Settings</span>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </Link>

                  <button
                    onClick={() => {
                      logoutUser();
                      setMobileMenuOpen(false);
                    }}
                    className="w-full py-2.5 px-3 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-bold text-xs rounded-xl border border-rose-200 dark:border-rose-900/50 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}

              {/* Wallet & Negotiations */}
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/wallet"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 flex items-center gap-2 text-xs font-bold"
                >
                  <Wallet className="w-4 h-4" /> My Wallet
                </Link>
                <Link
                  href="/negotiations"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-3 rounded-2xl bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-500/25 flex items-center gap-2 text-xs font-bold"
                >
                  <MessageSquare className="w-4 h-4" /> Negotiations
                </Link>
              </div>

              {/* Maps & Theme */}
              <Link
                href="/maps"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full p-3.5 bg-gradient-to-r from-indigo-500/15 via-sky-500/15 to-teal-500/15 text-indigo-700 dark:text-sky-300 font-extrabold text-xs rounded-2xl border border-indigo-400/35 flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-indigo-500 dark:text-sky-400" />
                  <span>Open Ola Maps Explorer &amp; Nearby Discovery</span>
                </span>
                <ChevronRight className="w-4 h-4" />
              </Link>

              <div className="p-3.5 bg-gradient-to-r from-slate-50 to-indigo-50/50 dark:from-slate-800/80 dark:to-indigo-950/40 rounded-2xl flex items-center justify-between border border-indigo-100/80 dark:border-slate-700/60">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-white dark:bg-slate-700 flex items-center justify-center shadow-sm">
                    {theme === 'dark' ? (
                      <Moon className="w-4 h-4 text-indigo-400" />
                    ) : (
                      <Sun className="w-4 h-4 text-indigo-600" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {theme === 'dark' ? 'Dark Theme' : 'Light Theme'}
                    </div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      Tap to switch interface theme
                    </span>
                  </div>
                </div>
                <button
                  onClick={toggleTheme}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs font-bold border border-indigo-200/70 dark:border-slate-700 shadow-sm active:scale-95 transition-all cursor-pointer"
                >
                  {theme === 'dark' ? 'Switch Light' : 'Switch Dark'}
                </button>
              </div>

              {/* Primary Mobile Action Buttons & Navigation Links */}
              {userRole === 'DRIVER' ? (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/driver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-gradient-to-r from-sky-600 to-teal-600 text-white font-extrabold text-xs rounded-2xl shadow-md shadow-sky-500/20 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="w-4 h-4" /> Open Pilot Cockpit
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/dashboard?tab=earnings"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-slate-900 text-white font-extrabold text-xs rounded-2xl border border-slate-800 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Banknote className="w-4 h-4 text-teal-400" /> Pilot Wallet (₹1,840)
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <Link
                      href="/driver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Navigation className="w-4 h-4 text-sky-500" /> Live GPS Radar Map
                    </Link>
                    <Link
                      href="/dashboard?tab=trips"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Package className="w-4 h-4 text-teal-500" /> Assigned Trips &amp; History
                    </Link>
                    <Link
                      href="/dashboard?tab=vehicle"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4 text-indigo-500" /> Fleet Vehicle Specs &amp; RC
                    </Link>
                    <Link
                      href="/chat"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <MessageSquare className="w-4 h-4 text-violet-500" /> Driver SOS &amp; Support
                    </Link>
                  </div>
                </>
              ) : userRole === 'ENTERPRISE' ? (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/deliver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-gradient-to-r from-sky-600 to-teal-600 text-white font-extrabold text-xs rounded-2xl shadow-md shadow-sky-600/20 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="w-4 h-4" /> + Dispatch Fleet Truck
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/dashboard?tab=invoices"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-slate-900 text-white font-extrabold text-xs rounded-2xl border border-slate-800 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-teal-400" /> 18% GST Invoices &amp; ITC
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <Link
                      href="/tracking"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Compass className="w-4 h-4 text-teal-500" /> Active Freight Consignments
                    </Link>
                    <Link
                      href="/dashboard?tab=docks"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Building2 className="w-4 h-4 text-indigo-500" /> Warehouse Docks &amp; Hubs
                    </Link>
                    <Link
                      href="/chat"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <MessageSquare className="w-4 h-4 text-violet-500" /> Key Account Manager
                    </Link>
                  </div>
                </>
              ) : userRole === 'SELLER' ? (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/sell"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-extrabold text-xs rounded-2xl shadow-md shadow-indigo-600/20 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <PlusCircle className="w-4 h-4" /> + Post New Product
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/dashboard?tab=offers"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 font-extrabold text-xs rounded-2xl flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <MessageSquare className="w-4 h-4" /> Buyer Offers (2 Pending)
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <Link
                      href="/dashboard?tab=listings"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <ShoppingBag className="w-4 h-4 text-indigo-500" /> Store Inventory Catalog
                    </Link>
                    <Link
                      href="/deliver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Truck className="w-4 h-4 text-teal-500" /> Book PORTEX Cargo for Sold Goods
                    </Link>
                    <Link
                      href="/dashboard?tab=payouts"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Banknote className="w-4 h-4 text-teal-500" /> Escrow UPI Payouts
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/deliver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-gradient-to-r from-sky-600 to-teal-600 text-white font-extrabold text-xs rounded-2xl shadow-md shadow-sky-600/20 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="w-4 h-4" /> Book PORTEX Cargo
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/sell"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-extrabold text-xs rounded-2xl shadow-md shadow-indigo-600/20 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <PlusCircle className="w-4 h-4" /> Post an Ad / Sell
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <Link
                      href="/marketplace"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Compass className="w-4 h-4 text-indigo-500" /> Browse Marketplace
                    </Link>

                    <Link
                      href="/tracking"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center justify-between transition-colors"
                    >
                      <span className="flex items-center gap-3">
                        <Package className="w-4 h-4 text-teal-500" /> My Deliveries
                      </span>
                      {activeDeliveriesCount > 0 && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-400">
                          {activeDeliveriesCount} Active
                        </span>
                      )}
                    </Link>

                    <Link
                      href="/chat"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center justify-between transition-colors"
                    >
                      <span className="flex items-center gap-3">
                        <MessageSquare className="w-4 h-4 text-indigo-500" /> Messages &amp; Offers
                      </span>
                      {unreadMessagesCount > 0 && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500 text-white">
                          {unreadMessagesCount}
                        </span>
                      )}
                    </Link>
                  </div>
                </>
              )}

              {/* Direct APK Download in Mobile Drawer */}
              <div className="pt-2">
                <a
                  href="/api/apk"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full p-3 rounded-2xl bg-gradient-to-r from-sky-50 to-teal-50 dark:from-sky-950/40 dark:to-teal-950/40 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-teal-300 font-bold text-xs flex items-center justify-center gap-2"
                >
                  <Smartphone className="w-4 h-4 text-sky-600 dark:text-teal-400" />
                  <span>Download Android APK (v1.0.2)</span>
                </a>
              </div>

              {/* Install PWA Prompt inside mobile drawer */}
              <div className="pt-2">
                <button
                  onClick={handleInstallApp}
                  className="w-full p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-300 font-bold text-xs flex items-center justify-center gap-2"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Install PORTEX App</span>
                </button>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-400">
              <p className="font-semibold text-slate-700 dark:text-slate-300">MANGO TECH ENTERPRISES</p>
              <p className="font-mono text-[10px]">GSTIN: 09ABRFM9138P1Z3 &bull; Lucknow</p>
            </div>
          </div>

          {/* Clickable Backdrop to close */}
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}
    </>
  );
}
