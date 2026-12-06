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

  useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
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
    }
    document.addEventListener('mousedown', handleClickOutside);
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
    BUYER: { title: 'Buyer Mode', color: 'bg-blue-600', badge: 'Shopper', desc: 'Browse marketplace & book deliveries' },
    SELLER: { title: 'Seller Mode', color: 'bg-emerald-600', badge: 'Merchant', desc: 'Manage your listings & accept offers' },
    DRIVER: { title: 'Driver Partner', color: 'bg-amber-600', badge: 'Logistics', desc: 'Accept trips, view earnings & GPS route' },
    ADMIN: { title: 'Admin Console', color: 'bg-purple-600', badge: 'Operations', desc: 'Platform GMV, KYC & GST settings' },
    ENTERPRISE: { title: 'Enterprise', color: 'bg-indigo-600', badge: 'Corporate', desc: 'Fleet contracts & recurring invoicing' },
  };

  return (
    <>
      <header className="sticky top-0 z-50 bg-[#09090b]/95 backdrop-blur-2xl border-b border-zinc-800/90 transition-all shadow-lg shadow-black/50 w-full max-w-full overflow-x-clip">
        {/* Tier 1: Primary Executive Header Bar */}
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4 w-full">
          {/* Left: Mobile Trigger, Clean Brand Lockup & City Picker */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-xl text-zinc-300 hover:bg-zinc-800 transition-colors"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5 text-amber-400" />
            </button>

            <Link href="/" className="flex items-center gap-2 group shrink-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-amber-500 via-amber-400 to-yellow-300 text-black flex items-center justify-center font-black text-base sm:text-lg shadow-md shadow-amber-500/20 group-hover:scale-105 transition-transform">
                P
              </div>
              <span className="font-black text-lg sm:text-xl tracking-tight text-white">
                PORT<span className="text-amber-400">EX</span>
              </span>
            </Link>

            {/* Compact City Selector Pill */}
            <div className="relative" ref={cityDropdownRef}>
              <button
                onClick={() => setShowCityDropdown(!showCityDropdown)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 text-xs font-semibold transition-all border border-zinc-800 hover:border-zinc-700 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate max-w-[68px] sm:max-w-[100px]">{selectedCity}</span>
                <ChevronDown className="w-3 h-3 text-zinc-500 shrink-0" />
              </button>

              {showCityDropdown && (
                <div className="absolute left-0 mt-2 w-56 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-2 z-50 animate-in fade-in slide-in-from-top-2">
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
                          ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 font-bold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div>
                        <div>{c.name}</div>
                        <span className="text-[10px] text-slate-400 block">{c.state}</span>
                      </div>
                      {selectedCity === c.name && <Check className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Center: Spacious Unified Search Bar */}
          <div className="hidden md:flex flex-1 max-w-xl mx-2 lg:mx-4">
            <form
              onSubmit={handleSearchSubmit}
              className="w-full h-10 flex items-center bg-zinc-900/90 rounded-xl border border-zinc-800 focus-within:border-amber-400/80 focus-within:ring-2 focus-within:ring-amber-400/15 transition-all pl-3 pr-1.5 gap-2"
            >
              <Search className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                type="text"
                placeholder={getSearchPlaceholder(userRole)}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-transparent text-xs text-white placeholder-zinc-500 focus:outline-none min-w-0"
              />
              <button
                type="button"
                onClick={() => openVoiceSearch()}
                className="p-1.5 text-zinc-400 hover:text-amber-400 rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                title="Voice Search (Speak in English or Hindi)"
                aria-label="Voice search"
              >
                <Mic className="w-3.5 h-3.5" />
              </button>
              <button
                type="submit"
                className="h-7 px-3.5 bg-amber-400 hover:bg-amber-300 text-black text-xs font-extrabold rounded-lg transition-all cursor-pointer shrink-0"
              >
                Search
              </button>
            </form>
          </div>

          {/* Right: Clean Actions + Grouped Icon Capsule + Auth */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Mobile Search Icon Toggle */}
            <button
              onClick={() => setMobileSearchOpen(!mobileSearchOpen)}
              className="md:hidden p-2 rounded-xl text-zinc-300 hover:bg-zinc-800 transition-colors"
              aria-label="Search"
            >
              <Search className="w-5 h-5 text-amber-400" />
            </button>

            {/* Primary Role Action */}
            {userRole === 'DRIVER' ? (
              <Link
                href="/driver"
                className="hidden md:flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 font-bold text-xs border border-amber-500/35 whitespace-nowrap transition"
              >
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                <span>Pilot Cockpit</span>
              </Link>
            ) : userRole === 'ENTERPRISE' ? (
              <Link
                href="/deliver"
                className="hidden md:flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-bold text-xs border border-emerald-500/35 whitespace-nowrap transition"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>+ Dispatch Fleet</span>
              </Link>
            ) : userRole === 'SELLER' ? (
              <Link
                href="/sell"
                className="hidden md:flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 hover:from-amber-300 text-black font-black text-xs whitespace-nowrap transition"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>+ Post Product</span>
              </Link>
            ) : (
              <>
                <Link
                  href="/deliver"
                  className="hidden md:flex items-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 font-bold text-xs border border-emerald-500/30 whitespace-nowrap transition"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Book Cargo</span>
                </Link>
                <Link
                  href="/sell"
                  className="hidden md:flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 hover:from-amber-300 text-black font-black text-xs shadow-sm shadow-amber-500/20 whitespace-nowrap transition"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>+ Sell</span>
                </Link>
              </>
            )}

            {/* Grouped Clean Utility Icons Capsule */}
            <div className="hidden sm:flex items-center gap-0.5 bg-zinc-900/90 border border-zinc-800 rounded-xl p-0.5">
              <Link
                href="/chat"
                className="relative p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                title="Chat & Offers"
              >
                <MessageSquare className="w-4 h-4" />
                {unreadMessagesCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center">
                    {unreadMessagesCount}
                  </span>
                )}
              </Link>
              <Link
                href="/tracking"
                className="relative p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                title="Active Shipments"
              >
                <Package className="w-4 h-4" />
                {activeDeliveriesCount > 0 && (
                  <span className="w-2 h-2 bg-emerald-400 rounded-full absolute top-1 right-1" />
                )}
              </Link>
              <button
                onClick={toggleTheme}
                className="p-1.5 rounded-lg text-zinc-300 hover:text-amber-300 hover:bg-zinc-800 transition-colors cursor-pointer"
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label="Toggle dark and light mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>

            {/* Profile & Auth Menu */}
            {!isLoggedIn ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/login"
                  className="h-9 px-3 rounded-xl text-xs font-semibold text-zinc-200 hover:text-white hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <UserIcon className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </Link>
                <Link
                  href="/login?tab=register"
                  className="hidden sm:flex h-9 px-3.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-extrabold items-center whitespace-nowrap transition-colors"
                >
                  <span>Register</span>
                </Link>
              </div>
            ) : (
              <div className="relative" ref={profileDropdownRef}>
                <button
                  onClick={() => setShowProfileDropdown(!showProfileDropdown)}
                  className="group flex items-center gap-2 p-1 sm:px-2.5 sm:py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700/80 border border-slate-300/80 dark:border-slate-700 shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  title={`Account: ${currentUser.name}`}
                  aria-label="Profile and account menu"
                >
                  <div className="relative flex-shrink-0">
                    <img
                      src={currentUser.avatar}
                      alt={currentUser.name}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80';
                      }}
                      className="w-8 h-8 rounded-full object-cover ring-2 ring-blue-500 ring-offset-1 ring-offset-white dark:ring-offset-slate-900 shadow-sm"
                    />
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${roleMeta[userRole].color} absolute -bottom-0.5 -right-0.5 border-2 border-white dark:border-slate-900`}
                    />
                  </div>

                  <div className="hidden sm:flex flex-col text-left leading-tight">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate max-w-[85px]">
                      {currentUser.name.split(' ')[0]}
                    </span>
                    <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                      {roleMeta[userRole].title}
                    </span>
                  </div>

                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-transform duration-200 hidden sm:block" />
                </button>

                {showProfileDropdown && (
                  <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-2 z-50 animate-in fade-in slide-in-from-top-2">
                    {/* User Profile Header */}
                    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl mb-2 flex items-center gap-3">
                      <img
                        src={currentUser.avatar}
                        alt={currentUser.name}
                        className="w-10 h-10 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {currentUser.name}
                        </h4>
                        <p className="text-[11px] text-slate-500 truncate">{currentUser.email}</p>
                        <span className="inline-block mt-0.5 text-[10px] font-bold px-2 py-0.2 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400">
                          {roleMeta[userRole].title}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Link
                        href="/dashboard"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <UserIcon className="w-4 h-4 text-blue-500" />
                        <span>My Dashboard & Ads</span>
                      </Link>
                      <Link
                        href="/maps"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Compass className="w-4 h-4 text-amber-500" />
                        <span>Ola Maps Explorer</span>
                      </Link>
                      <Link
                        href="/tracking"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Package className="w-4 h-4 text-emerald-500" />
                        <span>Live Shipments ({activeDeliveriesCount})</span>
                      </Link>
                      <Link
                        href="/deliver"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Truck className="w-4 h-4 text-teal-500" />
                        <span>Book PORTEX Cargo Delivery</span>
                      </Link>
                      <Link
                        href="/business"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Building2 className="w-4 h-4 text-emerald-500" />
                        <span>Business &amp; Bulk Portal</span>
                      </Link>
                      <Link
                        href="/sell"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <PlusCircle className="w-4 h-4 text-indigo-500" />
                        <span>Post a Free Ad</span>
                      </Link>
                      <Link
                        href="/driver"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Navigation className="w-4 h-4 text-amber-500" />
                        <span>Driver Partner Hub</span>
                      </Link>
                      <Link
                        href="/admin"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Building2 className="w-4 h-4 text-purple-500" />
                        <span>Admin & Business GST</span>
                      </Link>

                      <Link
                        href="/dashboard?tab=profile"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                      >
                        <Settings className="w-4 h-4 text-purple-500" />
                        <span>Edit Profile &amp; Settings</span>
                      </Link>

                      {/* Theme Switcher inside Profile Menu */}
                      <button
                        onClick={toggleTheme}
                        className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition-colors border-t border-slate-100 dark:border-slate-800 mt-1 pt-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          {theme === 'dark' ? (
                            <Sun className="w-4 h-4 text-amber-400" />
                          ) : (
                            <Moon className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                          )}
                          <span>Theme</span>
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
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

        {/* Tier 2: Clean Portal & Section Navigation Strip (Desktop) */}
        <nav
          aria-label="Primary sections"
          className="hidden lg:block border-t border-zinc-800/80 bg-[#060608]/95"
        >
          <div className="max-w-7xl mx-auto px-6 lg:px-8 h-10 flex items-center justify-between text-xs">
            <div className="flex items-center gap-1">
              {[
                { href: '/', label: 'Home' },
                { href: '/deliver', label: 'PORTEX Cargo' },
                { href: '/marketplace', label: 'TradeSquare' },
                { href: '/maps', label: 'Ola Maps' },
                { href: '/business', label: 'Business Fleet' },
              ].map(item => {
                const isActive = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                      isActive
                        ? 'text-amber-300 bg-amber-500/10'
                        : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/driver"
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                  pathname.startsWith('/driver')
                    ? 'text-amber-300 bg-amber-500/10'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                }`}
              >
                Driver Hub
              </Link>
              <Link
                href="/admin"
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                  pathname.startsWith('/admin')
                    ? 'text-amber-300 bg-amber-500/10'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                }`}
              >
                Admin Console
              </Link>
              <a
                href="/api/apk"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 font-semibold transition-colors whitespace-nowrap"
                title="Download Android App (APK v1.0.2)"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Android App</span>
              </a>
            </div>
          </div>
        </nav>

        {/* Mobile Search Overlay Bar (Toggles when mobile search clicked) */}
        {mobileSearchOpen && (
          <div className="md:hidden px-4 py-3 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 animate-in fade-in slide-in-from-top-2">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  placeholder={getSearchPlaceholder(userRole)}
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-9 py-2 bg-white dark:bg-slate-800 rounded-xl text-xs border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    setMobileSearchOpen(false);
                    openVoiceSearch();
                  }}
                  className="absolute right-2 top-2 p-1 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 rounded-lg"
                  title="Speak search"
                  aria-label="Voice search"
                >
                  <Mic className="w-4 h-4" />
                </button>
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold shadow-sm"
              >
                Search
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Mobile Slide-Over Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200 flex">
          <div className="w-[85%] max-w-sm bg-white dark:bg-slate-900 h-full shadow-2xl flex flex-col justify-between animate-in slide-in-from-left duration-300 overflow-y-auto">
            {/* Drawer Header */}
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <Link href="/" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black text-lg">
                  P
                </div>
                <span className="font-black text-xl text-slate-900 dark:text-white">
                  PORT<span className="text-blue-500">EX</span>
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
              {/* Prominent User Profile Card on Mobile Drawer */}
              {/* Mobile Drawer Auth */}
              {!isLoggedIn ? (
                <div className="space-y-2">
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs rounded-2xl shadow-md flex items-center justify-center gap-2"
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
                    className="p-3.5 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-800 dark:to-slate-800/60 rounded-2xl border border-blue-200/80 dark:border-slate-700 flex items-center gap-3.5 hover:shadow-md transition-all"
                  >
                    <div className="relative flex-shrink-0">
                      <img
                        src={currentUser.avatar}
                        alt={currentUser.name}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80';
                        }}
                        className="w-12 h-12 rounded-full object-cover ring-2 ring-blue-500 shadow-md"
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
                        <ShieldCheck className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">{currentUser.email}</p>
                      <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-600 text-white">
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
                      <Settings className="w-4 h-4 text-purple-500" />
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

              {/* Theme Toggle in Mobile Drawer */}
              <Link
                href="/maps"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full p-3.5 bg-gradient-to-r from-amber-400/20 to-zinc-900 text-amber-300 font-extrabold text-xs rounded-2xl border border-amber-500/40 flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-amber-400" />
                  <span>Open Ola Maps Explorer &amp; Nearby Discovery</span>
                </span>
                <ChevronRight className="w-4 h-4" />
              </Link>

              <div className="p-3.5 bg-slate-100 dark:bg-slate-800 rounded-2xl flex items-center justify-between border border-slate-200/80 dark:border-slate-700/60">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-white dark:bg-slate-700 flex items-center justify-center shadow-sm">
                    {theme === 'dark' ? (
                      <Moon className="w-4 h-4 text-indigo-400" />
                    ) : (
                      <Sun className="w-4 h-4 text-amber-500" />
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
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 shadow-sm active:scale-95 transition-all cursor-pointer"
                >
                  {theme === 'dark' ? '☀️ Switch Light' : '🌙 Switch Dark'}
                </button>
              </div>

              {/* Primary Mobile Action Buttons & Navigation Links (Strictly Role Tailored) */}
              {userRole === 'DRIVER' ? (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/driver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950 font-extrabold text-xs rounded-2xl shadow-md shadow-amber-500/20 flex items-center justify-between"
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
                        <Banknote className="w-4 h-4 text-emerald-400" /> Pilot Wallet (₹1,840)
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
                      <Navigation className="w-4 h-4 text-amber-500" /> Live GPS Radar Map
                    </Link>
                    <Link
                      href="/dashboard?tab=trips"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Package className="w-4 h-4 text-emerald-500" /> Assigned Trips &amp; History
                    </Link>
                    <Link
                      href="/dashboard?tab=vehicle"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4 text-blue-500" /> Fleet Vehicle Specs &amp; RC
                    </Link>
                    <Link
                      href="/chat"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <MessageSquare className="w-4 h-4 text-purple-500" /> Driver SOS &amp; Support
                    </Link>
                  </div>
                </>
              ) : userRole === 'ENTERPRISE' ? (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/deliver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-extrabold text-xs rounded-2xl shadow-md shadow-emerald-600/20 flex items-center justify-between"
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
                        <FileText className="w-4 h-4 text-emerald-400" /> 18% GST Invoices &amp; ITC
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
                      <Compass className="w-4 h-4 text-emerald-500" /> Active Freight Consignments
                    </Link>
                    <Link
                      href="/dashboard?tab=docks"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Building2 className="w-4 h-4 text-blue-500" /> Warehouse Docks &amp; Hubs
                    </Link>
                    <Link
                      href="/chat"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <MessageSquare className="w-4 h-4 text-purple-500" /> Key Account Manager
                    </Link>
                  </div>
                </>
              ) : userRole === 'SELLER' ? (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/sell"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-extrabold text-xs rounded-2xl shadow-md shadow-blue-600/20 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <PlusCircle className="w-4 h-4" /> + Post New Product
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/dashboard?tab=offers"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-extrabold text-xs rounded-2xl flex items-center justify-between"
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
                      <ShoppingBag className="w-4 h-4 text-blue-500" /> Store Inventory Catalog
                    </Link>
                    <Link
                      href="/deliver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Truck className="w-4 h-4 text-emerald-500" /> Book PORTEX Cargo for Sold Goods
                    </Link>
                    <Link
                      href="/dashboard?tab=payouts"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Banknote className="w-4 h-4 text-emerald-500" /> Escrow UPI Payouts
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/deliver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-extrabold text-xs rounded-2xl shadow-md shadow-emerald-600/20 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="w-4 h-4" /> Book PORTEX Cargo
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/sell"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-extrabold text-xs rounded-2xl shadow-md shadow-blue-600/20 flex items-center justify-between"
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
                      <Compass className="w-4 h-4 text-blue-500" /> Browse Marketplace
                    </Link>

                    <Link
                      href="/tracking"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center justify-between transition-colors"
                    >
                      <span className="flex items-center gap-3">
                        <Package className="w-4 h-4 text-emerald-500" /> My Deliveries
                      </span>
                      {activeDeliveriesCount > 0 && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400">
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
                        <MessageSquare className="w-4 h-4 text-blue-500" /> Messages &amp; Offers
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
                  className="w-full p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-center gap-2"
                >
                  <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Download Android APK (v1.0.2)</span>
                </a>
              </div>

              {/* Install PWA Prompt inside mobile drawer */}
              <div className="pt-2">
                <button
                  onClick={handleInstallApp}
                  className="w-full p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-300 font-bold text-xs flex items-center justify-center gap-2"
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
