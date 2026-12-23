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
    b2bProfile: businessProfile,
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
    } catch { }
  }, []);

  useEffect(() => {
    if (isLoggedIn) {
      loadNotifications();
      const timer = setInterval(loadNotifications, 12000);
      const activeDisplayName =
        userRole === 'ENTERPRISE'
          ? businessProfile?.companyName || currentUser.name
          : userRole === 'SELLER'
            ? sellerProfile?.storeName || currentUser.name
            : buyerProfile?.displayName || currentUser.name;
      const activeDisplayAvatar =
        userRole === 'ENTERPRISE'
          ? businessProfile?.businessLogoUrl || currentUser.avatar
          : userRole === 'SELLER'
            ? sellerProfile?.profilePhotoUrl || sellerProfile?.shopLogoUrl || currentUser.avatar
            : buyerProfile?.profilePhotoUrl || currentUser.avatar;
      const commerceRoles = (['BUYER', 'SELLER', 'ENTERPRISE'] as const).filter(r =>
        enabledRoles.includes(r)
      );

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
      userRole === 'ENTERPRISE'
        ? businessProfile?.companyName || currentUser.name
        : userRole === 'SELLER'
          ? sellerProfile?.storeName || currentUser.name
          : buyerProfile?.displayName || currentUser.name;
    const activeDisplayAvatar =
      userRole === 'ENTERPRISE'
        ? businessProfile?.businessLogoUrl || currentUser.avatar
        : userRole === 'SELLER'
          ? sellerProfile?.profilePhotoUrl || sellerProfile?.shopLogoUrl || currentUser.avatar
          : buyerProfile?.profilePhotoUrl || currentUser.avatar;
    const commerceRoles = (['BUYER', 'SELLER', 'ENTERPRISE'] as const).filter(r =>
      enabledRoles.includes(r)
    );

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
      userRole === 'ENTERPRISE'
        ? businessProfile?.companyName || currentUser.name
        : userRole === 'SELLER'
          ? sellerProfile?.storeName || currentUser.name
          : buyerProfile?.displayName || currentUser.name;
    const activeDisplayAvatar =
      userRole === 'ENTERPRISE'
        ? businessProfile?.businessLogoUrl || currentUser.avatar
        : userRole === 'SELLER'
          ? sellerProfile?.profilePhotoUrl || sellerProfile?.shopLogoUrl || currentUser.avatar
          : buyerProfile?.profilePhotoUrl || currentUser.avatar;
    const commerceRoles = (['BUYER', 'SELLER', 'ENTERPRISE'] as const).filter(r =>
      enabledRoles.includes(r)
    );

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
    BUYER: { title: 'Buyer Mode', color: 'bg-[#FF6B00]', badge: 'Shopper', desc: 'Browse marketplace & book deliveries' },
    SELLER: { title: 'Seller Mode', color: 'bg-[#FF8A2B]', badge: 'Merchant', desc: 'Manage your listings & accept offers' },
    DRIVER: { title: 'Driver Partner', color: 'bg-[#16A36A]', badge: 'Logistics', desc: 'Accept trips, view earnings & GPS route' },
    ADMIN: { title: 'Admin Console', color: 'bg-[#2878D0]', badge: 'Operations', desc: 'Platform GMV, KYC & GST settings' },
    ENTERPRISE: { title: 'PORTEX Services', color: 'bg-[#1F3152]', badge: 'Business', desc: 'Bulk freight, B2B contracts & GST invoicing' },
  };

  const activeDisplayName =
    userRole === 'ENTERPRISE'
      ? businessProfile?.companyName || currentUser.name
      : userRole === 'SELLER'
        ? sellerProfile?.storeName || currentUser.name
        : buyerProfile?.displayName || currentUser.name;
  const activeDisplayAvatar =
    userRole === 'ENTERPRISE'
      ? businessProfile?.businessLogoUrl || currentUser.avatar
      : userRole === 'SELLER'
        ? sellerProfile?.profilePhotoUrl || sellerProfile?.shopLogoUrl || currentUser.avatar
        : buyerProfile?.profilePhotoUrl || currentUser.avatar;
  const commerceRoles = (['BUYER', 'SELLER', 'ENTERPRISE'] as const).filter(r =>
    enabledRoles.includes(r)
  );

  return (
    <>
      <header className="sticky top-0 z-50 bg-white/95 dark:bg-[#0F1F3D]/95 text-[#0F1F3D] dark:text-white backdrop-blur-2xl border-b border-[#E8E3DC] dark:border-[#1F3152] transition-colors shadow-[0_2px_12px_-4px_rgba(15,31,61,0.06)] w-full max-w-full overflow-x-clip">
        {/* Clean Single-Row Header */}
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4 w-full">
          {/* Left: Mobile Trigger, Brand Lockup & City Picker */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-xl text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] transition-colors cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <Link href="/" className="flex items-center gap-2.5 group shrink-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#FF6B00] to-[#E05A00] text-white flex items-center justify-center font-black text-base shadow-sm shadow-[#FF6B00]/25 transition-transform group-hover:scale-105">
                P
              </div>
              <span className="font-extrabold text-lg sm:text-xl tracking-tight text-[#0F1F3D] dark:text-white">
                PORT<span className="text-[#FF6B00]">EX</span>
              </span>
            </Link>

            {/* Compact City Selector Pill */}
            <div className="relative" ref={cityDropdownRef}>
              <button
                onClick={() => setShowCityDropdown(!showCityDropdown)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F4F1EC] dark:bg-[#162642] hover:bg-[#FFF1E5] dark:hover:bg-[#1F3152] text-[#0F1F3D] dark:text-white text-xs font-semibold transition-all border border-[#E8E3DC] dark:border-[#1F3152] hover:border-[#FF6B00]/50 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-[#FF6B00] shrink-0" />
                <span className="truncate max-w-[68px] sm:max-w-[96px]">{selectedCity}</span>
                <ChevronDown className="w-3 h-3 text-[#5B6472] dark:text-[#B7C2D0] shrink-0" />
              </button>

              {showCityDropdown && (
                <div className="absolute left-0 mt-2 w-56 bg-white dark:bg-[#162642] rounded-2xl shadow-2xl border border-[#E8E3DC] dark:border-[#1F3152] p-2 z-50 animate-in fade-in slide-in-from-top-2">
                  <div className="px-2.5 py-1.5 text-[10px] font-bold text-[#64748B] dark:text-[#B7C2D0] uppercase tracking-wider">
                    Select City Hub
                  </div>
                  {cities.map(c => (
                    <button
                      key={c.name}
                      onClick={() => {
                        setSelectedCity(c.name);
                        setShowCityDropdown(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition-colors ${selectedCity === c.name
                        ? 'bg-[#FF6B00]/15 text-[#E05A00] dark:text-[#FF6B00] font-bold'
                        : 'text-[#0F1F3D] dark:text-[#B7C2D0] hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152]'
                        }`}
                    >
                      <div>
                        <div>{c.name}</div>
                        <span className="text-[10px] text-[#64748B] dark:text-[#B7C2D0]/70 block">{c.state}</span>
                      </div>
                      {selectedCity === c.name && <Check className="w-4 h-4 text-[#FF6B00]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Center: Clean 4-Item Floating Pill Menu (Desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 rounded-full bg-[#F4F1EC] dark:bg-[#162642] border border-[#E8E3DC] dark:border-[#1F3152] p-1"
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
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${isActive
                    ? 'bg-[#FF6B00] text-white font-bold shadow-sm shadow-[#FF6B00]/25'
                    : 'text-[#0F1F3D] dark:text-white/85 hover:text-[#E05A00] dark:hover:text-[#FF8A2B] hover:bg-white/80 dark:hover:bg-[#1F3152]'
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
              className="flex items-center gap-1.5 h-9 px-2.5 lg:px-3.5 rounded-full bg-[#F4F1EC] dark:bg-[#162642] hover:bg-[#FFF1E5] dark:hover:bg-[#1F3152] border border-[#E8E3DC] dark:border-[#1F3152] hover:border-[#FF6B00]/50 text-[#0F1F3D] dark:text-white text-xs font-medium cursor-pointer transition-colors"
              aria-label="Toggle search bar"
              title="Search marketplace, vehicles & places"
            >
              <Search className="w-4 h-4 text-[#FF6B00]" />
              <span className="hidden lg:inline text-[#5B6472] dark:text-[#B7C2D0]">Search</span>
            </button>

            {/* Primary CTA on large desktop */}
            {userRole === 'DRIVER' ? (
              <Link
                href="/driver"
                className="hidden lg:flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[#FF6B00] hover:bg-[#E05A00] text-white font-bold text-xs shadow-sm shadow-[#FF6B00]/25 whitespace-nowrap"
              >
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                <span>Pilot Cockpit</span>
              </Link>
            ) : (
              <Link
                href="/sell"
                className="hidden xl:flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[#FF6B00] hover:bg-[#E05A00] text-white font-bold text-xs shadow-sm shadow-[#FF6B00]/25 whitespace-nowrap transition-all"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Post Ad</span>
              </Link>
            )}

            {/* Grouped Clean Utility Icons Capsule */}
            <div className="hidden sm:flex items-center gap-0.5 bg-[#FAF8F5] dark:bg-[#162642] border border-[#E8E3DC] dark:border-[#1F3152] rounded-full p-0.5">
              {/* Real-Time Notification Bell */}
              <div className="relative" ref={notifDropdownRef}>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifDropdown(!showNotifDropdown);
                    if (!showNotifDropdown && isLoggedIn) loadNotifications();
                  }}
                  className="relative p-1.5 rounded-full text-[#0F1F3D] dark:text-white/85 hover:text-[#FF6B00] hover:bg-[#FFF1E5] dark:hover:bg-[#1F3152] transition-colors cursor-pointer"
                  title="Real-Time Notifications"
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifs > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-3.5 px-1 bg-[#FF6B00] text-white text-[9px] font-black rounded-full flex items-center justify-center">
                      {unreadNotifs > 9 ? '9+' : unreadNotifs}
                    </span>
                  )}
                </button>

                {showNotifDropdown && (
                  <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#162642] rounded-2xl shadow-2xl border border-[#E8E3DC] dark:border-[#1F3152] p-3 z-50 space-y-2 text-xs">
                    <div className="flex items-center justify-between border-b border-[#E8E3DC] dark:border-[#1F3152] pb-2">
                      <span className="font-black text-[#0F1F3D] dark:text-white">Notifications ({unreadNotifs} unread)</span>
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
                        className="text-[11px] font-bold text-[#E05A00] dark:text-[#FF6B00] hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-1.5">
                      {notificationsList.length === 0 ? (
                        <p className="text-[#64748B] dark:text-[#B7C2D0] py-4 text-center">No notifications yet.</p>
                      ) : (
                        notificationsList.slice(0, 8).map(n => (
                          <Link
                            key={n.id}
                            href={n.actionUrl || '/dashboard'}
                            onClick={() => setShowNotifDropdown(false)}
                            className={`block p-2.5 rounded-xl border transition-colors ${n.isRead
                              ? 'bg-[#FAF8F5] dark:bg-[#0F1F3D]/50 border-transparent'
                              : 'bg-[#FF6B00]/10 dark:bg-[#1F3152] border-[#FF6B00]/30'
                              }`}
                          >
                            <div className="font-bold text-[#0F1F3D] dark:text-white">{n.title}</div>
                            <div className="text-[11px] text-[#64748B] dark:text-[#B7C2D0] mt-0.5 line-clamp-2">{n.message}</div>
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <Link
                href="/chat"
                className="relative p-1.5 rounded-full text-[#0F1F3D] dark:text-white/85 hover:text-[#FF6B00] hover:bg-[#FFF1E5] dark:hover:bg-[#1F3152] transition-colors"
                title="Chat & Offers"
              >
                <MessageSquare className="w-4 h-4" />
                {unreadMessagesCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 bg-[#EF4444] text-white text-[9px] font-black rounded-full flex items-center justify-center">
                    {unreadMessagesCount}
                  </span>
                )}
              </Link>
              <Link
                href="/tracking"
                className="relative p-1.5 rounded-full text-[#0F1F3D] dark:text-white/85 hover:text-[#FF6B00] hover:bg-[#FFF1E5] dark:hover:bg-[#1F3152] transition-colors"
                title="Active Shipments"
              >
                <Package className="w-4 h-4" />
                {activeDeliveriesCount > 0 && (
                  <span className="w-2 h-2 bg-emerald-500 rounded-full absolute top-1 right-1" />
                )}
              </Link>
              <button
                onClick={toggleTheme}
                className="p-1.5 rounded-full text-[#0F1F3D] dark:text-white/85 hover:text-[#FF6B00] hover:bg-[#FFF1E5] dark:hover:bg-[#1F3152] transition-colors cursor-pointer"
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label="Toggle dark and light mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-[#FF8A2B]" /> : <Moon className="w-4 h-4 text-[#0F1F3D]" />}
              </button>
            </div>

            {/* Profile & Auth Menu */}
            {!isLoggedIn ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/login"
                  className="h-9 px-3.5 rounded-full border border-[#E8E3DC] dark:border-[#1F3152] bg-white dark:bg-[#162642] text-xs font-semibold text-[#0F1F3D] dark:text-white hover:border-[#FF6B00] hover:text-[#E05A00] flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <span>Login</span>
                </Link>
                <Link
                  href="/login?tab=register"
                  className="hidden sm:flex h-9 px-4 rounded-full bg-[#FF6B00] hover:bg-[#E05A00] text-white text-xs font-bold items-center whitespace-nowrap transition-all shadow-sm shadow-[#FF6B00]/25"
                >
                  <span>Sign up</span>
                </Link>
              </div>
            ) : (
              <div className="relative" ref={profileDropdownRef}>
                <button
                  onClick={() => setShowProfileDropdown(!showProfileDropdown)}
                  className="group flex items-center gap-2 p-1 sm:px-2.5 sm:py-1.5 rounded-full bg-[#FAF8F5] dark:bg-[#162642] hover:bg-[#FFF1E5] dark:hover:bg-[#1F3152] border border-[#E8E3DC] dark:border-[#1F3152] hover:border-[#FF6B00]/60 shadow-xs transition-all focus:outline-none focus:ring-2 focus:ring-[#FF6B00] cursor-pointer"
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
                      className="w-8 h-8 rounded-full object-cover ring-2 ring-[#FF6B00] ring-offset-1 ring-offset-white dark:ring-offset-[#0F1F3D] shadow-sm"
                    />
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${roleMeta[userRole].color} absolute -bottom-0.5 -right-0.5 border-2 border-white dark:border-[#0F1F3D]`}
                    />
                  </div>

                  <div className="hidden sm:flex flex-col text-left leading-tight">
                    <span className="text-xs font-bold text-[#0F1F3D] dark:text-white truncate max-w-[85px]">
                      {activeDisplayName.split(' ')[0]}
                    </span>
                    <span className="text-[10px] font-semibold text-[#E05A00] dark:text-[#FF8A2B]">
                      {roleMeta[userRole].title}
                    </span>
                  </div>

                  <ChevronDown className="w-3.5 h-3.5 text-[#5B6472] dark:text-[#B7C2D0] group-hover:text-[#FF6B00] transition-transform duration-200 hidden sm:block" />
                </button>

                {showProfileDropdown && (
                  <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-[#162642] rounded-2xl shadow-2xl border border-[#E8E3DC] dark:border-[#1F3152] p-2 z-50 animate-in fade-in slide-in-from-top-2">
                    {/* User Profile Header */}
                    <div className="p-3 bg-[#F4F1EC] dark:bg-[#1F3152] rounded-xl mb-2 flex items-center gap-3">
                      <img
                        src={activeDisplayAvatar}
                        alt={activeDisplayName}
                        className="w-10 h-10 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-xs text-[#0F1F3D] dark:text-white truncate">
                          {activeDisplayName}
                        </h4>
                        <p className="text-[11px] text-[#64748B] dark:text-[#B7C2D0] truncate">{currentUser.email}</p>
                        <span className="inline-block mt-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FF6B00]/15 text-[#E05A00] dark:text-[#FF6B00]">
                          {roleMeta[userRole].title}
                        </span>
                      </div>
                    </div>

                    {commerceRoles.length >= 2 && (
                      <div className={`grid gap-1 p-1 mb-2 rounded-xl bg-[#F4F1EC] dark:bg-[#0F1F3D] border border-[#E8E3DC] dark:border-[#1F3152] ${commerceRoles.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                        {commerceRoles.includes('BUYER') && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await switchProfileMode('BUYER');
                              if (ok) {
                                setShowProfileDropdown(false);
                                router.push('/marketplace');
                              }
                            }}
                            className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${userRole === 'BUYER'
                              ? 'bg-[#FF6B00] text-white shadow-xs font-extrabold'
                              : 'text-[#64748B] dark:text-[#B7C2D0] hover:bg-white dark:hover:bg-[#1F3152]'
                              }`}
                          >
                            Buyer
                          </button>
                        )}
                        {commerceRoles.includes('SELLER') && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await switchProfileMode('SELLER');
                              if (ok) {
                                setShowProfileDropdown(false);
                                router.push('/dashboard?tab=listings');
                              }
                            }}
                            className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${userRole === 'SELLER'
                              ? 'bg-[#FF6B00] text-white shadow-xs font-extrabold'
                              : 'text-[#64748B] dark:text-[#B7C2D0] hover:bg-white dark:hover:bg-[#1F3152]'
                              }`}
                          >
                            Seller
                          </button>
                        )}
                        {commerceRoles.includes('ENTERPRISE') && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await switchProfileMode('ENTERPRISE');
                              if (ok) {
                                setShowProfileDropdown(false);
                                router.push('/business');
                              }
                            }}
                            className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${userRole === 'ENTERPRISE'
                              ? 'bg-[#FF6B00] text-white shadow-xs font-extrabold'
                              : 'text-[#64748B] dark:text-[#B7C2D0] hover:bg-white dark:hover:bg-[#1F3152]'
                              }`}
                          >
                            B2B
                          </button>
                        )}
                      </div>
                    )}

                    {(userRole === 'BUYER' || userRole === 'SELLER' || userRole === 'ENTERPRISE') &&
                      (!enabledRoles.includes('BUYER') || !enabledRoles.includes('SELLER') || !enabledRoles.includes('ENTERPRISE')) && (
                        <div className="mb-2 p-2 rounded-xl bg-[#F4F1EC] dark:bg-[#0F1F3D] border border-[#E8E3DC] dark:border-[#1F3152] space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-bold text-[#64748B] dark:text-[#B7C2D0] px-1">
                            <span>Link Profiles to Same Account</span>
                            <span className="text-[#E05A00] dark:text-[#FF6B00]">
                              {commerceRoles.length}/3 Active
                            </span>
                          </div>
                          {!enabledRoles.includes('BUYER') && (
                            <Link
                              href="/dashboard?tab=profile#activate-buyer"
                              onClick={() => setShowProfileDropdown(false)}
                              className="w-full py-1.5 px-2.5 rounded-lg bg-[#0F1F3D] hover:bg-[#1F3152] text-white text-[11px] font-extrabold flex items-center justify-center gap-1 shadow-xs"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              <span>Activate Buyer Profile</span>
                            </Link>
                          )}
                          {!enabledRoles.includes('SELLER') && (
                            <Link
                              href="/dashboard?tab=profile#become-seller"
                              onClick={() => setShowProfileDropdown(false)}
                              className="w-full py-1.5 px-2.5 rounded-lg bg-[#FF6B00] hover:bg-[#E05A00] text-white text-[11px] font-extrabold flex items-center justify-center gap-1 shadow-xs"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              <span>Become a Seller (Post &amp; Earn)</span>
                            </Link>
                          )}
                          {!enabledRoles.includes('ENTERPRISE') && (
                            <Link
                              href="/dashboard?tab=profile#activate-business"
                              onClick={() => setShowProfileDropdown(false)}
                              className="w-full py-1.5 px-2.5 rounded-lg bg-[#1F3152] hover:bg-[#0F1F3D] text-white text-[11px] font-extrabold flex items-center justify-center gap-1 shadow-xs border border-[#FF6B00]/30"
                            >
                              <Building2 className="w-3.5 h-3.5 text-[#FF6B00]" />
                              <span>Activate Business (B2B) Profile</span>
                            </Link>
                          )}
                        </div>
                      )}

                    <div className="space-y-1">
                      <Link
                        href="/dashboard"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <UserIcon className="w-4 h-4 text-[#FF6B00]" />
                        <span>My Dashboard &amp; Ads</span>
                      </Link>
                      <Link
                        href="/wallet"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <Wallet className="w-4 h-4 text-[#16A36A]" />
                        <span>My Wallet</span>
                      </Link>
                      <Link
                        href="/negotiations"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <MessageSquare className="w-4 h-4 text-[#FF6B00]" />
                        <span>Buyer / Seller Negotiations</span>
                      </Link>
                      <Link
                        href="/maps"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#2878D0] dark:text-[#FF8A2B] hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <Compass className="w-4 h-4 text-[#2878D0]" />
                        <span>Ola Maps Explorer</span>
                      </Link>
                      <Link
                        href="/tracking"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <Package className="w-4 h-4 text-[#16A36A]" />
                        <span>Live Shipments ({activeDeliveriesCount})</span>
                      </Link>
                      <Link
                        href="/deliver"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <Truck className="w-4 h-4 text-[#FF6B00]" />
                        <span>Book PORTEX Cargo Delivery</span>
                      </Link>
                      <Link
                        href="/business"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <Building2 className="w-4 h-4 text-[#2878D0]" />
                        <span>Business &amp; Bulk Portal</span>
                      </Link>
                      <Link
                        href="/sell"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <PlusCircle className="w-4 h-4 text-[#FF6B00]" />
                        <span>Post a Free Ad</span>
                      </Link>
                      <Link
                        href="/driver"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <Navigation className="w-4 h-4 text-[#2878D0]" />
                        <span>Driver Partner Hub</span>
                      </Link>
                      <Link
                        href="/admin"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <Building2 className="w-4 h-4 text-[#E05A00]" />
                        <span>Admin &amp; Business GST</span>
                      </Link>
                      <Link
                        href="/dashboard?tab=profile"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <Settings className="w-4 h-4 text-[#64748B] dark:text-[#B7C2D0]" />
                        <span>Edit Profile &amp; Settings</span>
                      </Link>
                      <a
                        href="/api/apk"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center gap-2 transition-colors"
                      >
                        <Smartphone className="w-4 h-4 text-[#16A36A]" />
                        <span>Download Android App (APK)</span>
                      </a>

                      {/* Theme Switcher inside Profile Menu */}
                      <button
                        onClick={toggleTheme}
                        className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-[#0F1F3D] dark:text-white hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] flex items-center justify-between transition-colors border-t border-[#E8E3DC] dark:border-[#1F3152] mt-1 pt-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          {theme === 'dark' ? (
                            <Sun className="w-4 h-4 text-[#FF8A2B]" />
                          ) : (
                            <Moon className="w-4 h-4 text-[#0F1F3D]" />
                          )}
                          <span>Theme</span>
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FF6B00]/15 text-[#E05A00] dark:text-[#FF6B00] border border-[#FF6B00]/30">
                          {theme === 'dark' ? 'Switch Light' : 'Switch Dark'}
                        </span>
                      </button>

                      {/* Log Out Button */}
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileDropdown(false);
                          void logoutUser();
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-[#DC4545] hover:bg-[#DC4545]/10 flex items-center gap-2 transition-colors cursor-pointer border-t border-[#E8E3DC] dark:border-[#1F3152] mt-1 pt-2"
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
          <div className="px-4 py-3 bg-[#FAF8F5] dark:bg-[#162642] border-t border-[#E8E3DC] dark:border-[#1F3152] animate-in fade-in slide-in-from-top-2">
            <form onSubmit={handleSearchSubmit} className="max-w-3xl mx-auto flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-2.5 text-[#FF6B00]" />
                <input
                  type="text"
                  placeholder={getSearchPlaceholder(userRole)}
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-10 py-2 bg-white dark:bg-[#0F1F3D] rounded-full text-xs border border-[#E8E3DC] dark:border-[#1F3152] text-[#0F1F3D] dark:text-white focus:outline-none focus:border-[#FF6B00] shadow-xs"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    setMobileSearchOpen(false);
                    openVoiceSearch();
                  }}
                  className="absolute right-2.5 top-1.5 p-1 text-[#E05A00] hover:bg-[#FFF1E5] rounded-full cursor-pointer"
                  title="Speak search"
                  aria-label="Voice search"
                >
                  <Mic className="w-4 h-4" />
                </button>
              </div>
              <button
                type="submit"
                className="px-5 py-2 bg-[#FF6B00] hover:bg-[#E05A00] text-white rounded-full text-xs font-bold shadow-sm cursor-pointer"
              >
                Search
              </button>
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                className="p-2 rounded-full text-[#5B6472] hover:text-[#0F1F3D] dark:text-[#B7C2D0] dark:hover:text-white cursor-pointer"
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
        <div className="fixed inset-0 z-50 md:hidden bg-[#0F1F3D]/45 backdrop-blur-sm animate-in fade-in duration-200 flex">
          <div className="w-[85%] max-w-sm bg-white dark:bg-[#0F1F3D] h-full shadow-2xl flex flex-col justify-between animate-in slide-in-from-left duration-300 overflow-y-auto">
            {/* Drawer Header */}
            <div className="p-5 bg-[#FAF8F5] dark:bg-[#0F1F3D] border-b border-[#E8E3DC] dark:border-[#1F3152] flex items-center justify-between">
              <Link href="/" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#FF6B00] to-[#E05A00] text-white flex items-center justify-center font-black text-lg">
                  P
                </div>
                <span className="font-extrabold text-xl text-[#0F1F3D] dark:text-white">
                  PORT<span className="text-[#FF6B00]">EX</span>
                </span>
              </Link>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-xl text-[#5B6472] hover:text-[#0F1F3D] dark:text-[#B7C2D0] dark:hover:text-white cursor-pointer"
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
                    className="w-full py-3 px-4 bg-[#FF6B00] hover:bg-[#E05A00] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-center gap-2"
                  >
                    <UserIcon className="w-4 h-4" />
                    <span>Sign In to PORTEX</span>
                  </Link>
                  <Link
                    href="/login?tab=register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full py-2.5 px-4 bg-[#0F1F3D] hover:bg-[#1F3152] text-white font-bold text-xs rounded-2xl border border-[#1F3152] flex items-center justify-center gap-2"
                  >
                    <span>Create Free Account</span>
                  </Link>
                </div>
              ) : (
                <div className="space-y-2">
                  <Link
                    href="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-3.5 bg-[#F4F1EC] dark:bg-[#162642] rounded-2xl border border-[#E8E3DC] dark:border-[#1F3152] flex items-center gap-3.5 hover:shadow-md transition-all"
                  >
                    <div className="relative flex-shrink-0">
                      <img
                        src={currentUser.avatar}
                        alt={currentUser.name}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80';
                        }}
                        className="w-12 h-12 rounded-full object-cover ring-2 ring-[#FF6B00] shadow-md"
                      />
                      <span
                        className={`w-3 h-3 rounded-full ${roleMeta[userRole].color} absolute bottom-0 right-0 border-2 border-white dark:border-[#0F1F3D]`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h4 className="font-extrabold text-sm text-[#0F1F3D] dark:text-white truncate">
                          {currentUser.name}
                        </h4>
                        <ShieldCheck className="w-3.5 h-3.5 text-[#16A36A] flex-shrink-0" />
                      </div>
                      <p className="text-[11px] text-[#64748B] dark:text-[#B7C2D0] truncate">{currentUser.email}</p>
                      <span className="inline-block mt-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#FF6B00] text-white">
                        {roleMeta[userRole].title} Mode
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#64748B]" />
                  </Link>

                  <Link
                    href="/dashboard?tab=profile"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full py-2 px-3 bg-[#F4F1EC] dark:bg-[#162642] text-[#0F1F3D] dark:text-white font-bold text-xs rounded-xl flex items-center justify-between transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <Settings className="w-4 h-4 text-[#FF6B00]" />
                      <span>Edit Profile &amp; Settings</span>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-[#64748B]" />
                  </Link>

                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void logoutUser();
                    }}
                    className="w-full py-2.5 px-3 bg-[#DC4545]/10 text-[#DC4545] font-bold text-xs rounded-xl border border-[#DC4545]/30 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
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
                  className="p-3 rounded-2xl bg-[#16A36A]/10 text-[#16A36A] border border-[#16A36A]/25 flex items-center gap-2 text-xs font-bold"
                >
                  <Wallet className="w-4 h-4" /> My Wallet
                </Link>
                <Link
                  href="/negotiations"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-3 rounded-2xl bg-[#FF6B00]/10 text-[#E05A00] dark:text-[#FF6B00] border border-[#FF6B00]/25 flex items-center gap-2 text-xs font-bold"
                >
                  <MessageSquare className="w-4 h-4" /> Negotiations
                </Link>
              </div>

              {/* Maps & Theme */}
              <Link
                href="/maps"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full p-3.5 bg-[#0F1F3D] text-white font-extrabold text-xs rounded-2xl border border-[#1F3152] flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#FF6B00]" />
                  <span>Open Ola Maps Explorer &amp; Nearby Discovery</span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#FF6B00]" />
              </Link>

              <div className="p-3.5 bg-[#F4F1EC] dark:bg-[#162642] rounded-2xl flex items-center justify-between border border-[#E8E3DC] dark:border-[#1F3152]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-white dark:bg-[#1F3152] flex items-center justify-center shadow-sm">
                    {theme === 'dark' ? (
                      <Moon className="w-4 h-4 text-[#FF8A2B]" />
                    ) : (
                      <Sun className="w-4 h-4 text-[#E05A00]" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#0F1F3D] dark:text-white">
                      {theme === 'dark' ? 'Dark Theme' : 'Light Theme'}
                    </div>
                    <span className="text-[10px] text-[#64748B] dark:text-[#B7C2D0]">
                      Tap to switch interface theme
                    </span>
                  </div>
                </div>
                <button
                  onClick={toggleTheme}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#0F1F3D] text-[#0F1F3D] dark:text-white text-xs font-bold border border-[#E8E3DC] dark:border-[#1F3152] shadow-sm active:scale-95 transition-all cursor-pointer"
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
                      className="w-full p-3.5 bg-[#FF6B00] hover:bg-[#E05A00] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="w-4 h-4" /> Open Pilot Cockpit
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/dashboard?tab=earnings"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#0F1F3D] text-white font-extrabold text-xs rounded-2xl border border-[#1F3152] flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Banknote className="w-4 h-4 text-[#16A36A]" /> Pilot Wallet (₹1,840)
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-[#0F1F3D] dark:text-white">
                    <Link
                      href="/driver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Navigation className="w-4 h-4 text-[#2878D0]" /> Live GPS Radar Map
                    </Link>
                    <Link
                      href="/dashboard?tab=trips"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Package className="w-4 h-4 text-[#16A36A]" /> Assigned Trips &amp; History
                    </Link>
                    <Link
                      href="/dashboard?tab=vehicle"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#FF6B00]" /> Fleet Vehicle Specs &amp; RC
                    </Link>
                    <Link
                      href="/chat"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <MessageSquare className="w-4 h-4 text-[#FF6B00]" /> Driver SOS &amp; Support
                    </Link>
                  </div>
                </>
              ) : userRole === 'ENTERPRISE' ? (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/deliver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#FF6B00] hover:bg-[#E05A00] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="w-4 h-4" /> + Dispatch Fleet Truck
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/dashboard?tab=invoices"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#0F1F3D] text-white font-extrabold text-xs rounded-2xl border border-[#1F3152] flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#16A36A]" /> 18% GST Invoices &amp; ITC
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-[#0F1F3D] dark:text-white">
                    <Link
                      href="/tracking"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Compass className="w-4 h-4 text-[#16A36A]" /> Active Freight Consignments
                    </Link>
                    <Link
                      href="/dashboard?tab=docks"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Building2 className="w-4 h-4 text-[#FF6B00]" /> Warehouse Docks &amp; Hubs
                    </Link>
                    <Link
                      href="/chat"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <MessageSquare className="w-4 h-4 text-[#2878D0]" /> Key Account Manager
                    </Link>
                  </div>
                </>
              ) : userRole === 'SELLER' ? (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/sell"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#FF6B00] hover:bg-[#E05A00] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <PlusCircle className="w-4 h-4" /> + Post New Product
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/dashboard?tab=offers"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#FF6B00]/10 text-[#E05A00] dark:text-[#FF6B00] border border-[#FF6B00]/30 font-extrabold text-xs rounded-2xl flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <MessageSquare className="w-4 h-4" /> Buyer Offers (2 Pending)
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-[#0F1F3D] dark:text-white">
                    <Link
                      href="/dashboard?tab=listings"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <ShoppingBag className="w-4 h-4 text-[#FF6B00]" /> Store Inventory Catalog
                    </Link>
                    <Link
                      href="/deliver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Truck className="w-4 h-4 text-[#16A36A]" /> Book PORTEX Cargo for Sold Goods
                    </Link>
                    <Link
                      href="/dashboard?tab=payouts"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Banknote className="w-4 h-4 text-[#16A36A]" /> Escrow UPI Payouts
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/deliver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#0F1F3D] hover:bg-[#1F3152] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="w-4 h-4 text-[#FF6B00]" /> Book PORTEX Cargo
                      </span>
                      <ArrowRight className="w-4 h-4 text-[#FF6B00]" />
                    </Link>

                    <Link
                      href="/sell"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#FF6B00] hover:bg-[#E05A00] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <PlusCircle className="w-4 h-4" /> Post an Ad / Sell
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-[#0F1F3D] dark:text-white">
                    <Link
                      href="/marketplace"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Compass className="w-4 h-4 text-[#FF6B00]" /> Browse Marketplace
                    </Link>

                    <Link
                      href="/tracking"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center justify-between transition-colors"
                    >
                      <span className="flex items-center gap-3">
                        <Package className="w-4 h-4 text-[#16A36A]" /> My Deliveries
                      </span>
                      {activeDeliveriesCount > 0 && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#16A36A]/20 text-[#16A36A]">
                          {activeDeliveriesCount} Active
                        </span>
                      )}
                    </Link>

                    <Link
                      href="/chat"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#F4F1EC] dark:hover:bg-[#1F3152] rounded-xl flex items-center justify-between transition-colors"
                    >
                      <span className="flex items-center gap-3">
                        <MessageSquare className="w-4 h-4 text-[#FF6B00]" /> Messages &amp; Offers
                      </span>
                      {unreadMessagesCount > 0 && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#DC4545] text-white">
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
                  className="w-full p-3 rounded-2xl bg-[#F4F1EC] dark:bg-[#162642] border border-[#E8E3DC] dark:border-[#1F3152] text-[#0F1F3D] dark:text-white font-bold text-xs flex items-center justify-center gap-2"
                >
                  <Smartphone className="w-4 h-4 text-[#16A36A]" />
                  <span>Download Android APK (v1.0.2)</span>
                </a>
              </div>

              {/* Install PWA Prompt inside mobile drawer */}
              <div className="pt-2">
                <button
                  onClick={handleInstallApp}
                  className="w-full p-3 rounded-2xl bg-[#FF6B00]/15 border border-[#FF6B00]/35 text-[#E05A00] dark:text-[#FF6B00] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Install PORTEX App</span>
                </button>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-[#E8E3DC] dark:border-slate-800 text-[11px] text-slate-400">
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
