'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Truck,
  Package,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  ChevronRight,
  Briefcase,
  Shirt,
  Guitar,
  Armchair,
  Wrench,
  Car,
  PawPrint,
  Building,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import ListingCard from '@/components/marketplace/ListingCard';
import CargoMoveHeroHub from '@/components/home/CargoMoveHeroHub';
import {
  DriverHomeView,
  EnterpriseHomeView,
  SellerHomeView,
} from '@/components/home/PersonaRoleViews';

export default function HomePage() {
  const { listings, showToast, userRole, currentUser, isLoggedIn } = usePortex();
  const [isVerifiedUnlocked, setIsVerifiedUnlocked] = useState(false);
  const [activePillar, setActivePillar] = useState<'BOTH' | 'CARGOMOVE' | 'TRADESQUARE'>('BOTH');
  const [archShift, setArchShift] = useState(0);

  const editorialArches = [
    {
      id: 'arch-bike',
      title: '2-Wheeler Express',
      tag: 'From ₹45',
      sub: '12 min arrival',
      href: '/deliver?vehicle=TWO_WHEELER',
      img: 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=500&q=80',
    },
    {
      id: 'arch-truck',
      title: 'PORTEX Cargo Fleet',
      tag: 'Up to 3.5 Ton',
      sub: 'Live Ola Maps GPS',
      href: '/deliver?vehicle=TATA_ACE_MINI_TRUCK',
      img: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=500&q=80',
    },
    {
      id: 'arch-tech',
      title: 'Verified Tech & Deals',
      tag: 'Escrow Shield',
      sub: 'Starts ₹99 fee',
      href: '/marketplace?verified=true',
      featured: true,
      img: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=500&q=80',
    },
    {
      id: 'arch-home',
      title: 'Packers & Shifting',
      tag: 'Helpers Ready',
      sub: '1BHK–4BHK Moves',
      href: '/deliver?vehicle=PICKUP_8FT&helper=1',
      img: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=500&q=80',
    },
    {
      id: 'arch-auto',
      title: 'TradeSquare Autos',
      tag: 'KYC Verified',
      sub: 'Direct Seller Chat',
      href: '/marketplace?cat=vehicles',
      img: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=500&q=80',
    },
  ];
  const orderedArches = editorialArches.map(
    (_, idx) => editorialArches[(idx + archShift + editorialArches.length) % editorialArches.length]
  );

  // 10 Curated TradeSquare Categories (uniform calm monochrome grid)
  const screenshotCategories = [
    {
      id: 'properties',
      name: 'Properties',
      slug: 'commercial',
      icon: Building,
    },
    {
      id: 'jobs',
      name: 'Jobs',
      slug: 'commercial',
      icon: Briefcase,
    },
    {
      id: 'fashion',
      name: 'Fashion',
      slug: 'fashion',
      icon: Shirt,
    },
    {
      id: 'books',
      name: 'Books & Hobbies',
      slug: 'books',
      icon: Guitar,
    },
    {
      id: 'see-all-top',
      name: 'See all',
      slug: 'all',
      icon: ArrowRight,
      isAction: true,
    },
    {
      id: 'commercial',
      name: 'Commercial',
      slug: 'commercial',
      icon: Truck,
    },
    {
      id: 'furniture',
      name: 'Furniture',
      slug: 'furniture',
      icon: Armchair,
    },
    {
      id: 'pets',
      name: 'Pets',
      slug: 'books',
      icon: PawPrint,
    },
    {
      id: 'services',
      name: 'Services',
      slug: 'commercial',
      icon: Wrench,
    },
    {
      id: 'cars',
      name: 'Cars',
      slug: 'vehicles',
      icon: Car,
    },
  ];

  const handleGetVerified = () => {
    setIsVerifiedUnlocked(true);
    showToast('🎉 You are now a Verified Portex Member! Verified badge is now active on your profile.');
  };

  return (
    <div className="bg-[#FAF8F5] dark:bg-[#0F1F3D] text-slate-900 dark:text-slate-100 min-h-screen transition-colors duration-200 w-full max-w-full overflow-x-hidden">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-7 space-y-6 sm:space-y-8 w-full max-w-full overflow-x-hidden">
        {/* 1. DRIVER PARTNER VIEW */}
        {isLoggedIn && userRole === 'DRIVER' && <DriverHomeView />}

        {/* 2. ENTERPRISE LOGISTICS SHIPPER VIEW */}
        {isLoggedIn && userRole === 'ENTERPRISE' && <EnterpriseHomeView />}

        {/* 3. MARKETPLACE SELLER VIEW */}
        {isLoggedIn && userRole === 'SELLER' && <SellerHomeView />}

        {/* ========================================================
            4. EDITORIAL HERO + ARCHED SHOWCASE & TWO BIG FLAGSHIP PILLARS
           ======================================================== */}
        {(!isLoggedIn || !userRole || userRole === 'BUYER' || userRole === 'ADMIN') && (
          <>
            {/* Editorial Minimalist Centered Showcase (Warm Daylight Reference) */}
            <section className="relative rounded-[2rem] bg-gradient-to-br from-[#FFF5EA] via-[#FFF9F2] to-white dark:from-[#162642] dark:via-[#122038] dark:to-[#0F1F3D] border border-[#E8E3DC] dark:border-[#1F3152] pt-8 sm:pt-12 px-4 sm:px-8 pb-0 overflow-hidden shadow-[0_4px_20px_-6px_rgba(15,31,61,0.06)] transition-colors">
              <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[220px] rounded-full bg-gradient-to-r from-[#FF6B00]/12 via-[#FF8A2B]/10 to-amber-200/15 blur-3xl" />
              <div className="relative max-w-3xl mx-auto text-center space-y-4">
                <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-[#FFD7B5] dark:border-[#FF6B00]/30 bg-[#FFF1E5] dark:bg-[#FF6B00]/15 text-[11px] font-bold text-[#E05A00] dark:text-[#FF8A2B]">
                  Dual Logistics &amp; Verified Escrow Platform
                </span>

                <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#0F1F3D] dark:text-white leading-[1.12]">
                  Where cargo moves fast,
                  <br className="hidden sm:inline" />{' '}
                  <span className="bg-gradient-to-r from-[#FF6B00] to-[#E05A00] bg-clip-text text-transparent">
                    local trade flourishes
                  </span>
                </h1>

                <p className="text-xs sm:text-sm text-[#5B6472] dark:text-zinc-400 max-w-xl mx-auto leading-relaxed">
                  Uniting on-demand mini trucks, 2-wheelers &amp; fleet dispatch on{' '}
                  <strong className="text-[#0F1F3D] dark:text-white">PORTEX Cargo</strong> with verified escrow shopping on{' '}
                  <strong className="text-[#0F1F3D] dark:text-white">PORTEX TradeSquare</strong>.
                </p>

                <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
                  <a
                    href="#pillar-cargomove"
                    className="inline-flex items-center gap-3 rounded-full bg-[#FF6B00] hover:bg-[#E05A00] text-white pl-5 pr-1.5 py-1.5 text-xs font-bold shadow-[0_6px_18px_-4px_rgba(255,107,0,0.38)] transition-all"
                  >
                    <span>Book PORTEX Cargo</span>
                    <span className="w-7 h-7 rounded-full bg-white text-[#FF6B00] flex items-center justify-center">
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </a>
                  <a
                    href="#pillar-tradesquare"
                    className="inline-flex items-center gap-2 rounded-full border border-[#E8E3DC] dark:border-[#1F3152] bg-white dark:bg-[#162642] hover:border-[#FF6B00]/60 hover:bg-[#FFF1E5] text-[#0F1F3D] dark:text-zinc-200 px-5 py-2.5 text-xs font-bold transition-all shadow-xs"
                  >
                    <span>Explore TradeSquare</span>
                  </a>
                </div>
              </div>

              {/* Signature 5-Arch Visual Strip */}
              <div className="relative mt-8 sm:mt-10 pt-2">
                <button
                  type="button"
                  aria-label="Previous showcase item"
                  onClick={() => setArchShift(s => s - 1)}
                  className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 dark:bg-zinc-900/90 border border-slate-300 dark:border-zinc-700 text-[#0F1F3D] dark:text-white items-center justify-center shadow-md hover:scale-105 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next showcase item"
                  onClick={() => setArchShift(s => s + 1)}
                  className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 dark:bg-zinc-900/90 border border-slate-300 dark:border-zinc-700 text-[#0F1F3D] dark:text-white items-center justify-center shadow-md hover:scale-105 cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4 items-end">
                  {orderedArches.map((item, idx) => {
                    const isCenter = idx === 2;
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        className={`group relative overflow-hidden border border-[#E8E3DC] dark:border-zinc-800 bg-[#F4F1EC] dark:bg-zinc-900 transition-transform duration-300 hover:-translate-y-1 ${isCenter
                          ? '-mx-4 sm:mx-0 rounded-t-2xl sm:rounded-t-[160px] border-x-0 sm:border-x h-72 sm:h-64 col-span-2 sm:col-span-1'
                          : idx >= 3
                            ? 'hidden sm:block rounded-t-[160px] h-44 sm:h-52'
                            : 'rounded-t-[160px] h-44 sm:h-52'
                          }`}
                      >
                        <img
                          src={item.img}
                          alt={item.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                        <div className="absolute inset-x-3 bottom-3 text-center space-y-0.5">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-white/90 dark:bg-black/75 text-[#0F1F3D] dark:text-white text-[10px] font-bold">
                            {item.tag}
                          </span>
                          <div className="text-xs font-bold text-white truncate">{item.title}</div>
                          {isCenter && (
                            <div className="text-[10px] text-zinc-300">{item.sub}</div>
                          )}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Grand Side-by-Side Pillar Showcase */}
            <section className="space-y-3">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                {/* BIG CARD 1: PORTEX CARGO */}
                <div className="group relative rounded-3xl overflow-hidden p-6 sm:p-8 transition-all duration-200 border border-[#E8E3DC] dark:border-[#1F3152] hover:border-[#FF6B00]/55 min-h-[260px] flex flex-col justify-between shadow-[0_2px_12px_-2px_rgba(15,31,61,0.05)] bg-gradient-to-br from-white via-white to-[#FFF5EA] dark:from-[#162642] dark:via-[#14233C] dark:to-[#0F1F3D]">
                  <div className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-[#FF6B00]/10 blur-2xl" />
                  <div className="relative space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FFF1E5] dark:bg-[#FF6B00]/15 border border-[#FFD7B5] dark:border-[#FF6B00]/30 text-[#E05A00] dark:text-[#FF8A2B] text-[11px] font-bold uppercase tracking-wider">
                        <Truck className="w-3.5 h-3.5" />
                        <span>Goods &amp; Fleet Transportation</span>
                      </span>
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/40">
                        18-Min Arrival
                      </span>
                    </div>

                    <div>
                      <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#0F1F3D] dark:text-white leading-none">
                        PORTEX{' '}
                        <span className="text-[#FF6B00]">
                          Cargo
                        </span>
                      </h2>
                      <p className="text-xs sm:text-sm text-[#5B6472] dark:text-zinc-400 mt-2.5 max-w-md leading-relaxed">
                        On-demand 2-wheelers, mini trucks, 8ft pickups, 14ft commercial containers &amp; home packers with live GPS and GST billing.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                      <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#0F1F3D]/80 border border-[#E8E3DC] dark:border-[#1F3152]">
                        <div className="text-xs sm:text-sm font-bold text-[#0F1F3D] dark:text-white">9 Services</div>
                        <div className="text-[10px] text-[#5B6472] dark:text-zinc-400">Bikes to 3.5T</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#0F1F3D]/80 border border-[#E8E3DC] dark:border-[#1F3152]">
                        <div className="text-xs sm:text-sm font-bold text-[#0F1F3D] dark:text-white">Ola Maps</div>
                        <div className="text-[10px] text-[#5B6472] dark:text-zinc-400">Live Routing</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#0F1F3D]/80 border border-[#E8E3DC] dark:border-[#1F3152]">
                        <div className="text-xs sm:text-sm font-bold text-[#0F1F3D] dark:text-white">OTP Lock</div>
                        <div className="text-[10px] text-[#5B6472] dark:text-zinc-400">Verified Drop</div>
                      </div>
                    </div>
                  </div>

                  <div className="relative pt-5 flex flex-wrap items-center gap-2.5">
                    <a
                      href="#pillar-cargomove"
                      onClick={e => {
                        e.stopPropagation();
                        setActivePillar('BOTH');
                      }}
                      className="px-5 py-2.5 rounded-full bg-[#FF6B00] hover:bg-[#E05A00] text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-[0_6px_18px_-4px_rgba(255,107,0,0.34)] transition-all"
                    >
                      <span>Plan Route &amp; Check Fare</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                    <Link
                      href="/deliver"
                      onClick={e => e.stopPropagation()}
                      className="px-4 py-2.5 rounded-full bg-white dark:bg-[#0F1F3D] hover:bg-[#FFF1E5] dark:hover:bg-[#1F3152] border border-[#E8E3DC] dark:border-[#1F3152] text-[#0F1F3D] dark:text-zinc-200 font-bold text-xs sm:text-sm transition-colors"
                    >
                      Open Booking Desk
                    </Link>
                  </div>
                </div>

                {/* BIG CARD 2: PORTEX TRADESQUARE */}
                <div className="group relative rounded-3xl overflow-hidden p-6 sm:p-8 transition-all duration-200 border border-[#E8E3DC] dark:border-[#1F3152] hover:border-[#FF6B00]/55 min-h-[260px] flex flex-col justify-between shadow-[0_2px_12px_-2px_rgba(15,31,61,0.05)] bg-gradient-to-br from-white via-white to-[#FFF5EA] dark:from-[#162642] dark:via-[#14233C] dark:to-[#0F1F3D]">
                  <div className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-[#FF8A2B]/12 blur-2xl" />
                  <div className="relative space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FFF1E5] dark:bg-[#FF6B00]/15 border border-[#FFD7B5] dark:border-[#FF6B00]/30 text-[#E05A00] dark:text-[#FF8A2B] text-[11px] font-bold uppercase tracking-wider">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Verified Classifieds &amp; Escrow</span>
                      </span>
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#FAF8F5] dark:bg-[#0F1F3D] text-[#0F1F3D] dark:text-[#FF8A2B] border border-[#E8E3DC] dark:border-[#1F3152]">
                        100% Buyer Shield
                      </span>
                    </div>

                    <div>
                      <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#0F1F3D] dark:text-white leading-none">
                        PORTEX{' '}
                        <span className="text-[#FF6B00]">
                          TradeSquare
                        </span>
                      </h2>
                      <p className="text-xs sm:text-sm text-[#5B6472] dark:text-zinc-400 mt-2.5 max-w-md leading-relaxed">
                        Buy &amp; sell inspected electronics, cars, bikes, furniture &amp; commercial gear locally with escrow safety and instant doorstep pickup.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                      <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#0F1F3D]/80 border border-[#E8E3DC] dark:border-[#1F3152]">
                        <div className="text-xs sm:text-sm font-bold text-[#0F1F3D] dark:text-white">Escrow Hold</div>
                        <div className="text-[10px] text-[#5B6472] dark:text-zinc-400">72-Hr Safe Pay</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#0F1F3D]/80 border border-[#E8E3DC] dark:border-[#1F3152]">
                        <div className="text-xs sm:text-sm font-bold text-[#0F1F3D] dark:text-white">KYC Sellers</div>
                        <div className="text-[10px] text-[#5B6472] dark:text-zinc-400">Zero Scams</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#0F1F3D]/80 border border-[#E8E3DC] dark:border-[#1F3152]">
                        <div className="text-xs sm:text-sm font-bold text-[#0F1F3D] dark:text-white">Free Ads</div>
                        <div className="text-[10px] text-[#5B6472] dark:text-zinc-400">Sell in 30 Sec</div>
                      </div>
                    </div>
                  </div>

                  <div className="relative pt-5 flex flex-wrap items-center gap-2.5">
                    <a
                      href="#pillar-tradesquare"
                      onClick={e => {
                        e.stopPropagation();
                        setActivePillar('BOTH');
                      }}
                      className="px-5 py-2.5 rounded-full bg-[#FF6B00] hover:bg-[#E05A00] text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-[0_6px_18px_-4px_rgba(255,107,0,0.34)] transition-all"
                    >
                      <span>Browse Verified Deals</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                    <Link
                      href="/sell"
                      onClick={e => e.stopPropagation()}
                      className="px-4 py-2.5 rounded-full bg-white dark:bg-[#0F1F3D] hover:bg-[#FFF1E5] dark:hover:bg-[#1F3152] border border-[#E8E3DC] dark:border-[#1F3152] text-[#0F1F3D] dark:text-zinc-200 font-bold text-xs sm:text-sm transition-colors"
                    >
                      + Post Free Listing
                    </Link>
                  </div>
                </div>
              </div>

              {activePillar !== 'BOTH' && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setActivePillar('BOTH')}
                    className="px-5 py-2 rounded-full bg-gradient-to-r from-slate-900 to-[#162642] border border-[#FF6B00]/40 text-white text-xs font-semibold cursor-pointer hover:from-[#FF6B00] hover:to-teal-700 transition-all"
                  >
                    Showing {activePillar === 'CARGOMOVE' ? 'PORTEX Cargo' : 'PORTEX TradeSquare'} Only &bull; Click to Show Both Sections
                  </button>
                </div>
              )}
            </section>

            {/* PILLAR 1: PORTEX Cargo (Logistics Engine) */}
            {(activePillar === 'BOTH' || activePillar === 'CARGOMOVE') && <CargoMoveHeroHub />}

            {/* PILLAR 2: PORTEX TradeSquare (Verified Pre-Owned Exchange & Classifieds) */}
            {(activePillar === 'BOTH' || activePillar === 'TRADESQUARE') && (
              <section
                id="pillar-tradesquare"
                className="relative overflow-hidden rounded-3xl bg-white dark:bg-[#162642] border border-[#E8E3DC] dark:border-[#1F3152] p-5 sm:p-8 space-y-6 shadow-[0_2px_12px_-2px_rgba(15,31,61,0.05)]"
              >
                <div className="pointer-events-none absolute -top-16 -right-16 w-72 h-72 rounded-full bg-[#FF6B00]/8 blur-3xl" />
                {/* Cohesive TradeSquare Editorial Header */}
                <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#E8E3DC] dark:border-[#1F3152]">
                  <div className="space-y-2 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF1E5] dark:bg-[#FF6B00]/15 border border-[#FFD7B5] dark:border-[#FF6B00]/25 text-[11px] font-bold text-[#E05A00] dark:text-[#FF8A2B] tracking-wide">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>SECTION 2 &bull; PORTEX TRADESQUARE EXCHANGE</span>
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-700/40 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Escrow Hold &bull; Starts ₹99
                      </span>
                    </div>

                    <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight text-[#0F1F3D] dark:text-white">
                      PORTEX{' '}
                      <span className="text-[#FF6B00]">
                        TradeSquare
                      </span>{' '}
                      &bull; Verified Deals
                    </h2>
                    <p className="text-xs sm:text-sm text-[#5B6472] dark:text-zinc-400 leading-relaxed">
                      Discover hand-inspected cars, laptops, furniture, and commercial equipment near you with 72-hour escrow protection and doorstep PORTEX Cargo pickup.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleGetVerified}
                      disabled={isVerifiedUnlocked}
                      className={`px-4 py-2.5 rounded-full font-semibold text-xs sm:text-sm transition-all flex items-center gap-1.5 cursor-pointer border ${isVerifiedUnlocked
                        ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white border-transparent shadow-sm cursor-default'
                        : 'bg-gradient-to-r from-white to-[#F4F1EC] dark:from-slate-900 dark:to-[#0F1F3D] hover:from-[#F4F1EC] hover:to-[#F4F1EC] text-[#E05A00] dark:text-[#FF8A2B] border-[#E8E3DC] dark:border-[#1F3152]/60'
                        }`}
                    >
                      {isVerifiedUnlocked ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Verified Active</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>Get Verified Badge</span>
                        </>
                      )}
                    </button>

                    <Link
                      href="/marketplace?verified=true"
                      className="px-5 py-2.5 rounded-full bg-gradient-to-r from-[#FF6B00] to-[#E05A00] hover:from-[#E05A00] hover:to-[#C94F00] text-white font-semibold text-xs sm:text-sm shadow-md shadow-[#FF6B00]/20 transition-all flex items-center gap-1.5"
                    >
                      <span>Explore Verified Deals</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/sell"
                      className="px-4 py-2.5 rounded-full bg-gradient-to-r from-slate-100 to-[#F4F1EC] dark:from-zinc-900 dark:to-[#0F1F3D] hover:from-[#FF8A2B]/20 hover:to-[#FF8A2B]/20 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-200 font-semibold text-xs sm:text-sm border border-[#E8E3DC] dark:border-zinc-800 transition-all"
                    >
                      + Post Free Listing
                    </Link>
                  </div>
                </div>

                {/* Gradient Categories Grid */}
                <div className="relative space-y-3 w-full max-w-full overflow-hidden">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm sm:text-base font-bold text-[#0F1F3D] dark:text-white tracking-tight">
                      Explore Categories
                    </h3>
                    <Link
                      href="/marketplace"
                      className="text-xs font-semibold text-[#E05A00] dark:text-[#FF8A2B] hover:text-[#0F1F3D] dark:hover:text-white flex items-center gap-1 transition-colors"
                    >
                      <span>See all categories</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-5 gap-2 sm:gap-3 w-full max-w-full">
                    {screenshotCategories.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.id}
                          href={item.slug === 'all' ? '/marketplace' : `/marketplace?cat=${item.slug}`}
                          className="group flex flex-col items-center p-2 sm:p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#0F1F3D] border border-[#E8E3DC] dark:border-[#1F3152] hover:bg-[#FFF1E5] hover:border-[#FF6B00]/55 hover:shadow-sm transition-all text-center w-full min-w-0 overflow-hidden"
                        >
                          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center mb-1.5 bg-white dark:bg-[#162642] border border-[#E8E3DC] dark:border-[#1F3152] text-[#0F1F3D] dark:text-[#FF8A2B] group-hover:bg-[#FF6B00] group-hover:text-white group-hover:border-[#FF6B00] transition-all flex-shrink-0">
                            <Icon className="w-4 h-4 sm:w-5 sm:h-5 stroke-[1.9]" />
                          </div>
                          <span className="text-[10px] sm:text-xs font-semibold text-[#0F1F3D] dark:text-zinc-300 group-hover:text-[#E05A00] dark:group-hover:text-white transition-colors truncate w-full px-0.5">
                            {item.name}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>

                {/* Recommended for you Listings Grid */}
                <div className="relative space-y-4 pt-2 border-t border-[#E8E3DC] dark:border-[#1F3152]">
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-base sm:text-xl font-bold text-[#0F1F3D] dark:text-white tracking-tight">
                      TradeSquare &bull; Recommended for you
                    </span>
                    <Link
                      href="/marketplace"
                      className="text-xs font-semibold text-[#E05A00] dark:text-[#FF8A2B] hover:text-[#0F1F3D] dark:hover:text-white transition-colors"
                    >
                      View all
                    </Link>
                  </div>

                  {/* Grid of Listings: Admin-APPROVED products go live to all buyers, pending items visible to author */}
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4 md:gap-5">
                    {listings
                      .filter(listing => {
                        if (listing.status === 'SOLD' || listing.status === 'EXPIRED') return false;
                        const isApproved = (listing.verificationStatus || 'APPROVED') === 'APPROVED';
                        const isMyOwn =
                          listing.sellerId === currentUser?.id ||
                          listing.sellerName === currentUser?.name;
                        return (isApproved || isMyOwn) && listing.status === 'ACTIVE';
                      })
                      .map((listing) => (
                        <ListingCard key={listing.id} listing={listing} />
                      ))}
                  </div>
                </div>
              </section>
            )}
          </>
        )}

      </div>
    </div>
  );
}
