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
import { getTabSessionToken } from '@/lib/client/tabSession';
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
  const [serverUnreadChats, setServerUnreadChats] = useState<number | null>(null);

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

  const loadUnreadChatCount = React.useCallback(async () => {
    try {
      const res = await fetch('/api/chat', { cache: 'no-store' });
      if (!res.ok) return;
      const d = await res.json();
      if (d?.success && Array.isArray(d.conversations)) {
        const total = d.conversations.reduce((sum: number, c: any) => {
          const unreadMap = c.unreadBy || {};
          const mine = Number(unreadMap[currentUser.id] || 0);
          return sum + (Number.isFinite(mine) ? mine : 0);
        }, 0);
        setServerUnreadChats(total);
      }
    } catch { }
  }, [currentUser.id]);

  const resolveNotificationUrl = (n: any): string => {
    const rawUrl = String(n?.actionUrl || '').trim();
    const convId =
      n?.conversationId ||
      (rawUrl.match(/[?&]conv=([^&#]+)/)?.[1]
        ? decodeURIComponent(rawUrl.match(/[?&]conv=([^&#]+)/)![1])
        : undefined);
    if (convId && (!rawUrl || rawUrl === '/chat' || rawUrl === '/negotiations')) {
      return `/chat?conv=${encodeURIComponent(convId)}`;
    }
    return rawUrl || '/dashboard';
  };

  const handleNotificationClick = async (n: any) => {
    const targetUrl = resolveNotificationUrl(n);
    setShowNotifDropdown(false);
    if (!n.isRead && n.id) {
      setNotificationsList(prev => prev.map(item => (item.id === n.id ? { ...item, isRead: true } : item)));
      setUnreadNotifs(prev => Math.max(0, prev - 1));
      try {
        const res = await fetch('/api/notifications', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: n.id }),
        });
        if (res.ok) {
          const d = await res.json();
          if (d?.success) {
            if (Array.isArray(d.notifications)) setNotificationsList(d.notifications);
            if (typeof d.unreadCount === 'number') setUnreadNotifs(d.unreadCount);
          }
        }
      } catch {
        void loadNotifications();
      }
    }
    router.push(targetUrl);
  };

  useEffect(() => {
    if (!isLoggedIn) {
      setNotificationsList([]);
      setUnreadNotifs(0);
      setServerUnreadChats(0);
      return;
    }

    loadNotifications();
    loadUnreadChatCount();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadNotifications();
      loadUnreadChatCount();
    }, 10000);

    let sse: EventSource | null = null;
    try {
      const token = getTabSessionToken();
      const url = token
        ? `/api/realtime/stream?token=${encodeURIComponent(token)}`
        : '/api/realtime/stream';
      sse = new EventSource(url);
      sse.addEventListener('notification:new', () => {
        void loadNotifications();
        void loadUnreadChatCount();
      });
      sse.addEventListener('chat:message', () => {
        void loadNotifications();
        void loadUnreadChatCount();
      });
    } catch { }

    const onSync = () => {
      void loadNotifications();
      void loadUnreadChatCount();
    };
    window.addEventListener('portex:chat-read', onSync);
    window.addEventListener('portex:notifications-updated', onSync);

    return () => {
      clearInterval(timer);
      sse?.close();
      window.removeEventListener('portex:chat-read', onSync);
      window.removeEventListener('portex:notifications-updated', onSync);
    };
  }, [isLoggedIn, loadNotifications, loadUnreadChatCount]);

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
  const unreadMessagesCount = isLoggedIn
    ? (serverUnreadChats ?? 0)
    : conversations.reduce((acc, c) => acc + c.unreadCount, 0);

  const cities = [
    { name: 'Lucknow', state: 'Uttar Pradesh', hub: 'Central Hub' },
    { name: 'Delhi NCR', state: 'Delhi', hub: 'Express Hub' },
    { name: 'Bangalore', state: 'Karnataka', hub: 'Tech Hub' },
    { name: 'Mumbai', state: 'Maharashtra', hub: 'Metro Hub' },
    { name: 'Hyderabad', state: 'Telangana', hub: 'South Hub' },
  ];

  const roleMeta: Record<UserRole, { title: string; color: string; badge: string; desc: string }> = {
    BUYER: { title: 'Buyer Mode', color: 'bg-[#0755C9]', badge: 'Shopper', desc: 'Browse marketplace & book deliveries' },
    SELLER: { title: 'Seller Mode', color: 'bg-[#4C8DF6]', badge: 'Merchant', desc: 'Manage your listings & accept offers' },
    DRIVER: { title: 'Driver Partner', color: 'bg-[#16A36A]', badge: 'Logistics', desc: 'Accept trips, view earnings & GPS route' },
    ADMIN: { title: 'Admin Console', color: 'bg-[#2878D0]', badge: 'Operations', desc: 'Platform GMV, KYC & GST settings' },
    ENTERPRISE: { title: 'PORTEX Services', color: 'bg-[#1A2D4D]', badge: 'Business', desc: 'Bulk freight, B2B contracts & GST invoicing' },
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
      <header className="sticky top-0 z-50 bg-white/95 dark:bg-[#172033]/95 text-[#172033] dark:text-white backdrop-blur-2xl border-b border-[#E3E8F0] dark:border-[#1A2D4D] transition-colors shadow-[0_2px_12px_-4px_rgba(23,32,51,0.06)] w-full max-w-full overflow-x-clip">
        {/* Clean Single-Row Header */}
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4 w-full">
          {/* Left: Mobile Trigger, Brand Lockup & City Picker */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-xl text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] transition-colors cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <Link href="/" className="flex items-center gap-2.5 group shrink-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#0755C9] to-[#0645A5] text-white flex items-center justify-center font-black text-base shadow-sm shadow-[#0755C9]/25 transition-transform group-hover:scale-105">
                P
              </div>
              <span className="font-extrabold text-lg sm:text-xl tracking-tight text-[#172033] dark:text-white">
                PORT<span className="text-[#0755C9]">EX</span>
              </span>
            </Link>

            {/* Compact City Selector Pill */}
            <div className="relative" ref={cityDropdownRef}>
              <button
                onClick={() => setShowCityDropdown(!showCityDropdown)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#EEF5FF] dark:bg-[#12213A] hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] text-[#172033] dark:text-white text-xs font-semibold transition-all border border-[#E3E8F0] dark:border-[#1A2D4D] hover:border-[#0755C9]/50 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-[#0755C9] shrink-0" />
                <span className="truncate max-w-[68px] sm:max-w-[96px]">{selectedCity}</span>
                <ChevronDown className="w-3 h-3 text-[#526075] dark:text-[#B7C2D0] shrink-0" />
              </button>

              {showCityDropdown && (
                <div className="absolute left-0 mt-2 w-56 bg-white dark:bg-[#12213A] rounded-2xl shadow-2xl border border-[#E3E8F0] dark:border-[#1A2D4D] p-2 z-50 animate-in fade-in slide-in-from-top-2">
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
                        ? 'bg-[#0755C9]/15 text-[#0645A5] dark:text-[#4C8DF6] font-bold'
                        : 'text-[#172033] dark:text-[#B7C2D0] hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D]'
                        }`}
                    >
                      <div>
                        <div>{c.name}</div>
                        <span className="text-[10px] text-[#64748B] dark:text-[#B7C2D0]/70 block">{c.state}</span>
                      </div>
                      {selectedCity === c.name && <Check className="w-4 h-4 text-[#0755C9]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Center: Clean 4-Item Floating Pill Menu (Desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 rounded-full bg-[#EEF5FF] dark:bg-[#12213A] border border-[#E3E8F0] dark:border-[#1A2D4D] p-1"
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
                    ? 'bg-[#0755C9] text-white font-bold shadow-sm shadow-[#0755C9]/25'
                    : 'text-[#172033] dark:text-white/85 hover:text-[#0645A5] dark:hover:text-[#4C8DF6] hover:bg-white/80 dark:hover:bg-[#1A2D4D]'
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
              className="flex items-center gap-1.5 h-9 px-2.5 lg:px-3.5 rounded-full bg-[#EEF5FF] dark:bg-[#12213A] hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] border border-[#E3E8F0] dark:border-[#1A2D4D] hover:border-[#0755C9]/50 text-[#172033] dark:text-white text-xs font-medium cursor-pointer transition-colors"
              aria-label="Toggle search bar"
              title="Search marketplace, vehicles & places"
            >
              <Search className="w-4 h-4 text-[#0755C9]" />
              <span className="hidden lg:inline text-[#526075] dark:text-[#B7C2D0]">Search</span>
            </button>

            {/* Primary CTA on large desktop */}
            {userRole === 'DRIVER' ? (
              <Link
                href="/driver"
                className="hidden lg:flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[#0755C9] hover:bg-[#0645A5] text-white font-bold text-xs shadow-sm shadow-[#0755C9]/25 whitespace-nowrap"
              >
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                <span>Pilot Cockpit</span>
              </Link>
            ) : (
              <Link
                href="/sell"
                className="hidden xl:flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[#0755C9] hover:bg-[#0645A5] text-white font-bold text-xs shadow-sm shadow-[#0755C9]/25 whitespace-nowrap transition-all"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Post Ad</span>
              </Link>
            )}

            {/* Grouped Clean Utility Icons Capsule */}
            <div className="hidden sm:flex items-center gap-0.5 bg-[#F7F9FC] dark:bg-[#12213A] border border-[#E3E8F0] dark:border-[#1A2D4D] rounded-full p-0.5">
              {/* Real-Time Notification Bell */}
              <div className="relative" ref={notifDropdownRef}>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifDropdown(!showNotifDropdown);
                    if (!showNotifDropdown && isLoggedIn) loadNotifications();
                  }}
                  className="relative p-1.5 rounded-full text-[#172033] dark:text-white/85 hover:text-[#0755C9] hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] transition-colors cursor-pointer"
                  title="Real-Time Notifications"
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifs > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-3.5 px-1 bg-[#0755C9] text-white text-[9px] font-black rounded-full flex items-center justify-center">
                      {unreadNotifs > 9 ? '9+' : unreadNotifs}
                    </span>
                  )}
                </button>

                {showNotifDropdown && (
                  <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#12213A] rounded-2xl shadow-2xl border border-[#E3E8F0] dark:border-[#1A2D4D] p-3 z-50 space-y-2 text-xs">
                    <div className="flex items-center justify-between border-b border-[#E3E8F0] dark:border-[#1A2D4D] pb-2">
                      <span className="font-black text-[#172033] dark:text-white">Notifications ({unreadNotifs} unread)</span>
                      <button
                        type="button"
                        onClick={async () => {
                          setNotificationsList(prev => prev.map(item => ({ ...item, isRead: true })));
                          setUnreadNotifs(0);
                          try {
                            const res = await fetch('/api/notifications', {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ markAll: true }),
                            });
                            if (res.ok) {
                              const d = await res.json();
                              if (d?.success && Array.isArray(d.notifications)) {
                                setNotificationsList(d.notifications);
                                setUnreadNotifs(typeof d.unreadCount === 'number' ? d.unreadCount : 0);
                              }
                            } else {
                              void loadNotifications();
                            }
                          } catch {
                            void loadNotifications();
                          }
                          window.dispatchEvent(new CustomEvent('portex:notifications-updated'));
                        }}
                        className="text-[11px] font-bold text-[#0645A5] dark:text-[#4C8DF6] hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-1.5">
                      {notificationsList.length === 0 ? (
                        <p className="text-[#64748B] dark:text-[#B7C2D0] py-4 text-center">No notifications yet.</p>
                      ) : (
                        notificationsList.slice(0, 12).map(n => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleNotificationClick(n)}
                            className={`w-full text-left block p-2.5 rounded-xl border transition-colors cursor-pointer ${n.isRead
                              ? 'bg-[#F7F9FC] dark:bg-[#172033]/50 border-transparent'
                              : 'bg-[#0755C9]/10 dark:bg-[#1A2D4D] border-[#0755C9]/30'
                              }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-bold text-[#172033] dark:text-white">{n.title}</div>
                              {!n.isRead && (
                                <span className="w-2 h-2 rounded-full bg-[#0755C9] shrink-0 mt-1" />
                              )}
                            </div>
                            <div className="text-[11px] text-[#64748B] dark:text-[#B7C2D0] mt-0.5 line-clamp-2">{n.message}</div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <Link
                href="/chat"
                className="relative p-1.5 rounded-full text-[#172033] dark:text-white/85 hover:text-[#0755C9] hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] transition-colors"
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
                className="relative p-1.5 rounded-full text-[#172033] dark:text-white/85 hover:text-[#0755C9] hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] transition-colors"
                title="Active Shipments"
              >
                <Package className="w-4 h-4" />
                {activeDeliveriesCount > 0 && (
                  <span className="w-2 h-2 bg-emerald-500 rounded-full absolute top-1 right-1" />
                )}
              </Link>
              <button
                onClick={toggleTheme}
                className="p-1.5 rounded-full text-[#172033] dark:text-white/85 hover:text-[#0755C9] hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] transition-colors cursor-pointer"
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label="Toggle dark and light mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-[#4C8DF6]" /> : <Moon className="w-4 h-4 text-[#172033]" />}
              </button>
            </div>

            {/* Profile & Auth Menu */}
            {!isLoggedIn ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/login"
                  className="h-9 px-3.5 rounded-full border border-[#E3E8F0] dark:border-[#1A2D4D] bg-white dark:bg-[#12213A] text-xs font-semibold text-[#172033] dark:text-white hover:border-[#0755C9] hover:text-[#0645A5] flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <span>Login</span>
                </Link>
                <Link
                  href="/login?tab=register"
                  className="hidden sm:flex h-9 px-4 rounded-full bg-[#0755C9] hover:bg-[#0645A5] text-white text-xs font-bold items-center whitespace-nowrap transition-all shadow-sm shadow-[#0755C9]/25"
                >
                  <span>Sign up</span>
                </Link>
              </div>
            ) : (
              <div className="relative" ref={profileDropdownRef}>
                <button
                  onClick={() => setShowProfileDropdown(!showProfileDropdown)}
                  className="group flex items-center gap-2 p-1 sm:px-2.5 sm:py-1.5 rounded-full bg-[#F7F9FC] dark:bg-[#12213A] hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] border border-[#E3E8F0] dark:border-[#1A2D4D] hover:border-[#0755C9]/60 shadow-xs transition-all focus:outline-none focus:ring-2 focus:ring-[#0755C9] cursor-pointer"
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
                      className="w-8 h-8 rounded-full object-cover ring-2 ring-[#0755C9] ring-offset-1 ring-offset-white dark:ring-offset-[#172033] shadow-sm"
                    />
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${roleMeta[userRole].color} absolute -bottom-0.5 -right-0.5 border-2 border-white dark:border-[#172033]`}
                    />
                  </div>

                  <div className="hidden sm:flex flex-col text-left leading-tight">
                    <span className="text-xs font-bold text-[#172033] dark:text-white truncate max-w-[85px]">
                      {activeDisplayName.split(' ')[0]}
                    </span>
                    <span className="text-[10px] font-semibold text-[#0645A5] dark:text-[#4C8DF6]">
                      {roleMeta[userRole].title}
                    </span>
                  </div>

                  <ChevronDown className="w-3.5 h-3.5 text-[#526075] dark:text-[#B7C2D0] group-hover:text-[#0755C9] transition-transform duration-200 hidden sm:block" />
                </button>

                {showProfileDropdown && (
                  <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-[#12213A] rounded-2xl shadow-2xl border border-[#E3E8F0] dark:border-[#1A2D4D] p-2 z-50 animate-in fade-in slide-in-from-top-2">
                    {/* User Profile Header */}
                    <div className="p-3 bg-[#EEF5FF] dark:bg-[#1A2D4D] rounded-xl mb-2 flex items-center gap-3">
                      <img
                        src={activeDisplayAvatar}
                        alt={activeDisplayName}
                        className="w-10 h-10 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-xs text-[#172033] dark:text-white truncate">
                          {activeDisplayName}
                        </h4>
                        <p className="text-[11px] text-[#64748B] dark:text-[#B7C2D0] truncate">{currentUser.email}</p>
                        <span className="inline-block mt-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#0755C9]/15 text-[#0645A5] dark:text-[#4C8DF6]">
                          {roleMeta[userRole].title}
                        </span>
                      </div>
                    </div>

                    {commerceRoles.length >= 2 && (
                      <div className={`grid gap-1 p-1 mb-2 rounded-xl bg-[#EEF5FF] dark:bg-[#172033] border border-[#E3E8F0] dark:border-[#1A2D4D] ${commerceRoles.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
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
                              ? 'bg-[#0755C9] text-white shadow-xs font-extrabold'
                              : 'text-[#64748B] dark:text-[#B7C2D0] hover:bg-white dark:hover:bg-[#1A2D4D]'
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
                              ? 'bg-[#0755C9] text-white shadow-xs font-extrabold'
                              : 'text-[#64748B] dark:text-[#B7C2D0] hover:bg-white dark:hover:bg-[#1A2D4D]'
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
                              ? 'bg-[#0755C9] text-white shadow-xs font-extrabold'
                              : 'text-[#64748B] dark:text-[#B7C2D0] hover:bg-white dark:hover:bg-[#1A2D4D]'
                              }`}
                          >
                            B2B
                          </button>
                        )}
                      </div>
                    )}

                    {(userRole === 'BUYER' || userRole === 'SELLER' || userRole === 'ENTERPRISE') &&
                      (!enabledRoles.includes('BUYER') || !enabledRoles.includes('SELLER') || !enabledRoles.includes('ENTERPRISE')) && (
                        <div className="mb-2 p-2 rounded-xl bg-[#EEF5FF] dark:bg-[#172033] border border-[#E3E8F0] dark:border-[#1A2D4D] space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-bold text-[#64748B] dark:text-[#B7C2D0] px-1">
                            <span>Link Profiles to Same Account</span>
                            <span className="text-[#0645A5] dark:text-[#4C8DF6]">
                              {commerceRoles.length}/3 Active
                            </span>
                          </div>
                          {!enabledRoles.includes('BUYER') && (
                            <Link
                              href="/dashboard?tab=profile#activate-buyer"
                              onClick={() => setShowProfileDropdown(false)}
                              className="w-full py-1.5 px-2.5 rounded-lg bg-[#172033] hover:bg-[#1A2D4D] text-white text-[11px] font-extrabold flex items-center justify-center gap-1 shadow-xs"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              <span>Activate Buyer Profile</span>
                            </Link>
                          )}
                          {!enabledRoles.includes('SELLER') && (
                            <Link
                              href="/dashboard?tab=profile#become-seller"
                              onClick={() => setShowProfileDropdown(false)}
                              className="w-full py-1.5 px-2.5 rounded-lg bg-[#0755C9] hover:bg-[#0645A5] text-white text-[11px] font-extrabold flex items-center justify-center gap-1 shadow-xs"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              <span>Become a Seller (Post &amp; Earn)</span>
                            </Link>
                          )}
                          {!enabledRoles.includes('ENTERPRISE') && (
                            <Link
                              href="/dashboard?tab=profile#activate-business"
                              onClick={() => setShowProfileDropdown(false)}
                              className="w-full py-1.5 px-2.5 rounded-lg bg-[#1A2D4D] hover:bg-[#172033] text-white text-[11px] font-extrabold flex items-center justify-center gap-1 shadow-xs border border-[#0755C9]/30"
                            >
                              <Building2 className="w-3.5 h-3.5 text-[#0755C9]" />
                              <span>Activate Business (B2B) Profile</span>
                            </Link>
                          )}
                        </div>
                      )}

                    <div className="space-y-1">
                      <Link
                        href="/dashboard"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <UserIcon className="w-4 h-4 text-[#0755C9]" />
                        <span>My Dashboard &amp; Ads</span>
                      </Link>
                      <Link
                        href="/wallet"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <Wallet className="w-4 h-4 text-[#16A36A]" />
                        <span>My Wallet</span>
                      </Link>
                      <Link
                        href="/negotiations"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <MessageSquare className="w-4 h-4 text-[#0755C9]" />
                        <span>Buyer / Seller Negotiations</span>
                      </Link>
                      <Link
                        href="/maps"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#2878D0] dark:text-[#4C8DF6] hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <Compass className="w-4 h-4 text-[#2878D0]" />
                        <span>Ola Maps Explorer</span>
                      </Link>
                      <Link
                        href="/tracking"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <Package className="w-4 h-4 text-[#16A36A]" />
                        <span>Live Shipments ({activeDeliveriesCount})</span>
                      </Link>
                      <Link
                        href="/deliver"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <Truck className="w-4 h-4 text-[#0755C9]" />
                        <span>Book PORTEX Cargo Delivery</span>
                      </Link>
                      <Link
                        href="/business"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <Building2 className="w-4 h-4 text-[#2878D0]" />
                        <span>Business &amp; Bulk Portal</span>
                      </Link>
                      <Link
                        href="/sell"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <PlusCircle className="w-4 h-4 text-[#0755C9]" />
                        <span>Post a Free Ad</span>
                      </Link>
                      <Link
                        href="/driver"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <Navigation className="w-4 h-4 text-[#2878D0]" />
                        <span>Driver Partner Hub</span>
                      </Link>
                      <Link
                        href="/admin"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <Building2 className="w-4 h-4 text-[#0645A5]" />
                        <span>Admin &amp; Business GST</span>
                      </Link>
                      <Link
                        href="/dashboard?tab=profile"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <Settings className="w-4 h-4 text-[#64748B] dark:text-[#B7C2D0]" />
                        <span>Edit Profile &amp; Settings</span>
                      </Link>
                      <a
                        href="/api/apk"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setShowProfileDropdown(false)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center gap-2 transition-colors"
                      >
                        <Smartphone className="w-4 h-4 text-[#16A36A]" />
                        <span>Download Android App (APK)</span>
                      </a>

                      {/* Theme Switcher inside Profile Menu */}
                      <button
                        onClick={toggleTheme}
                        className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-[#172033] dark:text-white hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] flex items-center justify-between transition-colors border-t border-[#E3E8F0] dark:border-[#1A2D4D] mt-1 pt-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          {theme === 'dark' ? (
                            <Sun className="w-4 h-4 text-[#4C8DF6]" />
                          ) : (
                            <Moon className="w-4 h-4 text-[#172033]" />
                          )}
                          <span>Theme</span>
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#0755C9]/15 text-[#0645A5] dark:text-[#4C8DF6] border border-[#0755C9]/30">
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
                        className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-[#DC4545] hover:bg-[#DC4545]/10 flex items-center gap-2 transition-colors cursor-pointer border-t border-[#E3E8F0] dark:border-[#1A2D4D] mt-1 pt-2"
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
          <div className="px-4 py-3 bg-[#F7F9FC] dark:bg-[#12213A] border-t border-[#E3E8F0] dark:border-[#1A2D4D] animate-in fade-in slide-in-from-top-2">
            <form onSubmit={handleSearchSubmit} className="max-w-3xl mx-auto flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-2.5 text-[#0755C9]" />
                <input
                  type="text"
                  placeholder={getSearchPlaceholder(userRole)}
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-10 py-2 bg-white dark:bg-[#172033] rounded-full text-xs border border-[#E3E8F0] dark:border-[#1A2D4D] text-[#172033] dark:text-white focus:outline-none focus:border-[#0755C9] shadow-xs"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    setMobileSearchOpen(false);
                    openVoiceSearch();
                  }}
                  className="absolute right-2.5 top-1.5 p-1 text-[#0645A5] hover:bg-[#EEF5FF] rounded-full cursor-pointer"
                  title="Speak search"
                  aria-label="Voice search"
                >
                  <Mic className="w-4 h-4" />
                </button>
              </div>
              <button
                type="submit"
                className="px-5 py-2 bg-[#0755C9] hover:bg-[#0645A5] text-white rounded-full text-xs font-bold shadow-sm cursor-pointer"
              >
                Search
              </button>
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                className="p-2 rounded-full text-[#526075] hover:text-[#172033] dark:text-[#B7C2D0] dark:hover:text-white cursor-pointer"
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
        <div className="fixed inset-0 z-50 md:hidden bg-[#172033]/45 backdrop-blur-sm animate-in fade-in duration-200 flex">
          <div className="w-[85%] max-w-sm bg-white dark:bg-[#172033] h-full shadow-2xl flex flex-col justify-between animate-in slide-in-from-left duration-300 overflow-y-auto">
            {/* Drawer Header */}
            <div className="p-5 bg-[#F7F9FC] dark:bg-[#172033] border-b border-[#E3E8F0] dark:border-[#1A2D4D] flex items-center justify-between">
              <Link href="/" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#0755C9] to-[#0645A5] text-white flex items-center justify-center font-black text-lg">
                  P
                </div>
                <span className="font-extrabold text-xl text-[#172033] dark:text-white">
                  PORT<span className="text-[#0755C9]">EX</span>
                </span>
              </Link>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-xl text-[#526075] hover:text-[#172033] dark:text-[#B7C2D0] dark:hover:text-white cursor-pointer"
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
                    className="w-full py-3 px-4 bg-[#0755C9] hover:bg-[#0645A5] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-center gap-2"
                  >
                    <UserIcon className="w-4 h-4" />
                    <span>Sign In to PORTEX</span>
                  </Link>
                  <Link
                    href="/login?tab=register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full py-2.5 px-4 bg-[#172033] hover:bg-[#1A2D4D] text-white font-bold text-xs rounded-2xl border border-[#1A2D4D] flex items-center justify-center gap-2"
                  >
                    <span>Create Free Account</span>
                  </Link>
                </div>
              ) : (
                <div className="space-y-2">
                  <Link
                    href="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-3.5 bg-[#EEF5FF] dark:bg-[#12213A] rounded-2xl border border-[#E3E8F0] dark:border-[#1A2D4D] flex items-center gap-3.5 hover:shadow-md transition-all"
                  >
                    <div className="relative flex-shrink-0">
                      <img
                        src={currentUser.avatar}
                        alt={currentUser.name}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80';
                        }}
                        className="w-12 h-12 rounded-full object-cover ring-2 ring-[#0755C9] shadow-md"
                      />
                      <span
                        className={`w-3 h-3 rounded-full ${roleMeta[userRole].color} absolute bottom-0 right-0 border-2 border-white dark:border-[#172033]`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h4 className="font-extrabold text-sm text-[#172033] dark:text-white truncate">
                          {currentUser.name}
                        </h4>
                        <ShieldCheck className="w-3.5 h-3.5 text-[#16A36A] flex-shrink-0" />
                      </div>
                      <p className="text-[11px] text-[#64748B] dark:text-[#B7C2D0] truncate">{currentUser.email}</p>
                      <span className="inline-block mt-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#0755C9] text-white">
                        {roleMeta[userRole].title} Mode
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#64748B]" />
                  </Link>

                  <Link
                    href="/dashboard?tab=profile"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full py-2 px-3 bg-[#EEF5FF] dark:bg-[#12213A] text-[#172033] dark:text-white font-bold text-xs rounded-xl flex items-center justify-between transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <Settings className="w-4 h-4 text-[#0755C9]" />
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
                  className="p-3 rounded-2xl bg-[#0755C9]/10 text-[#0645A5] dark:text-[#4C8DF6] border border-[#0755C9]/25 flex items-center gap-2 text-xs font-bold"
                >
                  <MessageSquare className="w-4 h-4" /> Negotiations
                </Link>
              </div>

              {/* Maps & Theme */}
              <Link
                href="/maps"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full p-3.5 bg-[#172033] text-white font-extrabold text-xs rounded-2xl border border-[#1A2D4D] flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#0755C9]" />
                  <span>Open Ola Maps Explorer &amp; Nearby Discovery</span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#0755C9]" />
              </Link>

              <div className="p-3.5 bg-[#EEF5FF] dark:bg-[#12213A] rounded-2xl flex items-center justify-between border border-[#E3E8F0] dark:border-[#1A2D4D]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-white dark:bg-[#1A2D4D] flex items-center justify-center shadow-sm">
                    {theme === 'dark' ? (
                      <Moon className="w-4 h-4 text-[#4C8DF6]" />
                    ) : (
                      <Sun className="w-4 h-4 text-[#0645A5]" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#172033] dark:text-white">
                      {theme === 'dark' ? 'Dark Theme' : 'Light Theme'}
                    </div>
                    <span className="text-[10px] text-[#64748B] dark:text-[#B7C2D0]">
                      Tap to switch interface theme
                    </span>
                  </div>
                </div>
                <button
                  onClick={toggleTheme}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#172033] text-[#172033] dark:text-white text-xs font-bold border border-[#E3E8F0] dark:border-[#1A2D4D] shadow-sm active:scale-95 transition-all cursor-pointer"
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
                      className="w-full p-3.5 bg-[#0755C9] hover:bg-[#0645A5] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="w-4 h-4" /> Open Pilot Cockpit
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/dashboard?tab=earnings"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#172033] text-white font-extrabold text-xs rounded-2xl border border-[#1A2D4D] flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Banknote className="w-4 h-4 text-[#16A36A]" /> Pilot Wallet (₹1,840)
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-[#172033] dark:text-white">
                    <Link
                      href="/driver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Navigation className="w-4 h-4 text-[#2878D0]" /> Live GPS Radar Map
                    </Link>
                    <Link
                      href="/dashboard?tab=trips"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Package className="w-4 h-4 text-[#16A36A]" /> Assigned Trips &amp; History
                    </Link>
                    <Link
                      href="/dashboard?tab=vehicle"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#0755C9]" /> Fleet Vehicle Specs &amp; RC
                    </Link>
                    <Link
                      href="/chat"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <MessageSquare className="w-4 h-4 text-[#0755C9]" /> Driver SOS &amp; Support
                    </Link>
                  </div>
                </>
              ) : userRole === 'ENTERPRISE' ? (
                <>
                  <div className="space-y-2">
                    <Link
                      href="/deliver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#0755C9] hover:bg-[#0645A5] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="w-4 h-4" /> + Dispatch Fleet Truck
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/dashboard?tab=invoices"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#172033] text-white font-extrabold text-xs rounded-2xl border border-[#1A2D4D] flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#16A36A]" /> 18% GST Invoices &amp; ITC
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-[#172033] dark:text-white">
                    <Link
                      href="/tracking"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Compass className="w-4 h-4 text-[#16A36A]" /> Active Freight Consignments
                    </Link>
                    <Link
                      href="/dashboard?tab=docks"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Building2 className="w-4 h-4 text-[#0755C9]" /> Warehouse Docks &amp; Hubs
                    </Link>
                    <Link
                      href="/chat"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center gap-3 transition-colors"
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
                      className="w-full p-3.5 bg-[#0755C9] hover:bg-[#0645A5] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <PlusCircle className="w-4 h-4" /> + Post New Product
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/dashboard?tab=offers"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#0755C9]/10 text-[#0645A5] dark:text-[#4C8DF6] border border-[#0755C9]/30 font-extrabold text-xs rounded-2xl flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <MessageSquare className="w-4 h-4" /> Buyer Offers (2 Pending)
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-[#172033] dark:text-white">
                    <Link
                      href="/dashboard?tab=listings"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <ShoppingBag className="w-4 h-4 text-[#0755C9]" /> Store Inventory Catalog
                    </Link>
                    <Link
                      href="/deliver"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Truck className="w-4 h-4 text-[#16A36A]" /> Book PORTEX Cargo for Sold Goods
                    </Link>
                    <Link
                      href="/dashboard?tab=payouts"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center gap-3 transition-colors"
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
                      className="w-full p-3.5 bg-[#172033] hover:bg-[#1A2D4D] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="w-4 h-4 text-[#0755C9]" /> Book PORTEX Cargo
                      </span>
                      <ArrowRight className="w-4 h-4 text-[#0755C9]" />
                    </Link>

                    <Link
                      href="/sell"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full p-3.5 bg-[#0755C9] hover:bg-[#0645A5] text-white font-extrabold text-xs rounded-2xl shadow-md flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <PlusCircle className="w-4 h-4" /> Post an Ad / Sell
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="space-y-1 text-xs font-bold text-[#172033] dark:text-white">
                    <Link
                      href="/marketplace"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center gap-3 transition-colors"
                    >
                      <Compass className="w-4 h-4 text-[#0755C9]" /> Browse Marketplace
                    </Link>

                    <Link
                      href="/tracking"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center justify-between transition-colors"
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
                      className="p-3 hover:bg-[#EEF5FF] dark:hover:bg-[#1A2D4D] rounded-xl flex items-center justify-between transition-colors"
                    >
                      <span className="flex items-center gap-3">
                        <MessageSquare className="w-4 h-4 text-[#0755C9]" /> Messages &amp; Offers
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
                  className="w-full p-3 rounded-2xl bg-[#EEF5FF] dark:bg-[#12213A] border border-[#E3E8F0] dark:border-[#1A2D4D] text-[#172033] dark:text-white font-bold text-xs flex items-center justify-center gap-2"
                >
                  <Smartphone className="w-4 h-4 text-[#16A36A]" />
                  <span>Download Android APK (v1.0.2)</span>
                </a>
              </div>

              {/* Install PWA Prompt inside mobile drawer */}
              <div className="pt-2">
                <button
                  onClick={handleInstallApp}
                  className="w-full p-3 rounded-2xl bg-[#0755C9]/15 border border-[#0755C9]/35 text-[#0645A5] dark:text-[#4C8DF6] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Install PORTEX App</span>
                </button>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-[#E3E8F0] dark:border-slate-800 text-[11px] text-slate-400">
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
