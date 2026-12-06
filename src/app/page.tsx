'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Truck,
  Package,
  ShieldCheck,
  Star,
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
  Award,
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
  const { listings, showToast, userRole, currentUser } = usePortex();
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

  // Exact 10 Categories matching the user's reference screenshot (2 rows x 5 items)
  const screenshotCategories = [
    {
      id: 'properties',
      name: 'Properties',
      slug: 'commercial',
      icon: Building,
      color: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400',
    },
    {
      id: 'jobs',
      name: 'Jobs',
      slug: 'commercial',
      icon: Briefcase,
      color: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
    },
    {
      id: 'fashion',
      name: 'Fashion',
      slug: 'fashion',
      icon: Shirt,
      color: 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-400',
    },
    {
      id: 'books',
      name: 'Books, Sports & H...',
      slug: 'books',
      icon: Guitar,
      color: 'bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400',
    },
    {
      id: 'see-all-top',
      name: 'See all',
      slug: 'all',
      icon: ArrowRight,
      color: 'bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400',
      isAction: true,
    },
    {
      id: 'commercial',
      name: 'Commercial & ...',
      slug: 'commercial',
      icon: Truck,
      color: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400',
    },
    {
      id: 'furniture',
      name: 'Furniture',
      slug: 'furniture',
      icon: Armchair,
      color: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
    },
    {
      id: 'pets',
      name: 'Pets',
      slug: 'books',
      icon: PawPrint,
      color: 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400',
    },
    {
      id: 'services',
      name: 'Services',
      slug: 'commercial',
      icon: Wrench,
      color: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    },
    {
      id: 'cars',
      name: 'Cars',
      slug: 'vehicles',
      icon: Car,
      color: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400',
    },
  ];

  const handleGetVerified = () => {
    setIsVerifiedUnlocked(true);
    showToast('🎉 You are now a Verified Portex Member! Verified badge is now active on your profile.');
  };

  return (
    <div className="bg-[#f6f7f9] dark:bg-[#0c0d10] text-slate-900 dark:text-slate-100 min-h-screen transition-colors duration-200 w-full max-w-full overflow-x-hidden">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-7 space-y-6 sm:space-y-8 w-full max-w-full overflow-x-hidden">
        {/* 1. DRIVER PARTNER VIEW */}
        {userRole === 'DRIVER' && <DriverHomeView />}

        {/* 2. ENTERPRISE LOGISTICS SHIPPER VIEW */}
        {userRole === 'ENTERPRISE' && <EnterpriseHomeView />}

        {/* 3. MARKETPLACE SELLER VIEW */}
        {userRole === 'SELLER' && <SellerHomeView />}

        {/* ========================================================
            4. EDITORIAL HERO + ARCHED SHOWCASE & TWO BIG FLAGSHIP PILLARS
           ======================================================== */}
        {(!userRole || userRole === 'BUYER') && (
          <>
            {/* Editorial Minimalist Centered Showcase (CHICX-inspired silhouette for PORTEX) */}
            <section className="relative rounded-[2rem] bg-white dark:bg-[#111216] border border-slate-200 dark:border-zinc-800 pt-8 sm:pt-12 px-4 sm:px-8 pb-0 overflow-hidden shadow-xs transition-colors">
              <div className="max-w-3xl mx-auto text-center space-y-4">
                <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900/70 text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                  Dual Logistics &amp; Verified Escrow Platform
                </span>

                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
                  Where cargo moves fast,
                  <br className="hidden sm:inline" /> local trade flourishes
                </h1>

                <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 max-w-xl mx-auto leading-relaxed">
                  Uniting on-demand mini trucks, 2-wheelers &amp; fleet dispatch on{' '}
                  <strong className="text-slate-900 dark:text-white">PORTEX Cargo</strong> with verified escrow shopping on{' '}
                  <strong className="text-slate-900 dark:text-white">PORTEX TradeSquare</strong>.
                </p>

                <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
                  <a
                    href="#pillar-cargomove"
                    className="inline-flex items-center gap-3 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-zinc-200 text-white dark:text-black pl-5 pr-1.5 py-1.5 text-xs font-bold transition-colors"
                  >
                    <span>Book PORTEX Cargo</span>
                    <span className="w-7 h-7 rounded-full bg-white text-black dark:bg-black dark:text-white flex items-center justify-center">
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </a>
                  <a
                    href="#pillar-tradesquare"
                    className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-900 text-slate-800 dark:text-zinc-200 px-5 py-2.5 text-xs font-semibold transition-colors"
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
                  className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 dark:bg-zinc-900/90 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-white items-center justify-center shadow-md hover:scale-105 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next showcase item"
                  onClick={() => setArchShift(s => s + 1)}
                  className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 dark:bg-zinc-900/90 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-white items-center justify-center shadow-md hover:scale-105 cursor-pointer"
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
                        className={`group relative overflow-hidden rounded-t-[160px] border border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900 transition-transform duration-300 hover:-translate-y-1 ${
                          isCenter
                            ? 'h-56 sm:h-64 col-span-2 sm:col-span-1'
                            : idx >= 3
                            ? 'hidden sm:block h-44 sm:h-52'
                            : 'h-44 sm:h-52'
                        }`}
                      >
                        <img
                          src={item.img}
                          alt={item.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                        <div className="absolute inset-x-3 bottom-3 text-center space-y-0.5">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-white/90 dark:bg-black/75 text-slate-900 dark:text-white text-[10px] font-bold">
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
                <div
                  className="group relative rounded-3xl overflow-hidden p-6 sm:p-8 transition-all duration-200 border border-slate-200 dark:border-zinc-800 border-t-4 border-t-emerald-500 dark:border-t-emerald-500 min-h-[260px] flex flex-col justify-between shadow-sm hover:shadow-md bg-white dark:bg-[#111318]"
                >
                  <div className="relative space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-zinc-900 border border-emerald-200 dark:border-zinc-700 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold uppercase tracking-wider">
                        <Truck className="w-3.5 h-3.5" />
                        <span>Goods &amp; Fleet Transportation</span>
                      </span>
                      <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-800">
                        18-Min Arrival
                      </span>
                    </div>

                    <div>
                      <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-900 dark:text-white leading-none">
                        PORTEX <span className="text-emerald-600 dark:text-emerald-400">Cargo</span>
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-2.5 max-w-md leading-relaxed">
                        On-demand 2-wheelers, mini trucks, 8ft pickups, 14ft commercial containers &amp; home packers with live GPS and GST billing.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900/90 border border-slate-200 dark:border-zinc-800">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">9 Services</div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400">Bikes to 3.5T</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900/90 border border-slate-200 dark:border-zinc-800">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">Ola Maps</div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400">Live Routing</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900/90 border border-slate-200 dark:border-zinc-800">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">OTP Lock</div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400">Verified Drop</div>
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
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-colors"
                    >
                      <span>Plan Route &amp; Check Fare</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                    <Link
                      href="/deliver"
                      onClick={e => e.stopPropagation()}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 font-semibold text-xs sm:text-sm transition-colors"
                    >
                      Open Booking Desk
                    </Link>
                  </div>
                </div>

                {/* BIG CARD 2: PORTEX TRADESQUARE */}
                <div
                  className="group relative rounded-3xl overflow-hidden p-6 sm:p-8 transition-all duration-200 border border-slate-200 dark:border-zinc-800 border-t-4 border-t-amber-500 dark:border-t-amber-500 min-h-[260px] flex flex-col justify-between shadow-sm hover:shadow-md bg-white dark:bg-[#111318]"
                >
                  <div className="relative space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 dark:bg-zinc-900 border border-amber-200 dark:border-zinc-700 text-amber-700 dark:text-amber-400 text-[11px] font-bold uppercase tracking-wider">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Verified Classifieds &amp; Escrow</span>
                      </span>
                      <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-800">
                        100% Buyer Shield
                      </span>
                    </div>

                    <div>
                      <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-900 dark:text-white leading-none">
                        PORTEX <span className="text-amber-500 dark:text-amber-400">TradeSquare</span>
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-2.5 max-w-md leading-relaxed">
                        Buy &amp; sell inspected electronics, cars, bikes, furniture &amp; commercial gear locally with escrow safety and instant doorstep pickup.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900/90 border border-slate-200 dark:border-zinc-800">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">Escrow Hold</div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400">72-Hr Safe Pay</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900/90 border border-slate-200 dark:border-zinc-800">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">KYC Sellers</div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400">Zero Scams</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900/90 border border-slate-200 dark:border-zinc-800">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">Free Ads</div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400">Sell in 30 Sec</div>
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
                      className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-colors"
                    >
                      <span>Browse Verified Deals</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                    <Link
                      href="/sell"
                      onClick={e => e.stopPropagation()}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 font-semibold text-xs sm:text-sm transition-colors"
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
                    className="px-5 py-2 rounded-full bg-slate-900 dark:bg-zinc-800 border border-zinc-700 text-white text-xs font-bold cursor-pointer hover:border-amber-400"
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
              <div id="pillar-tradesquare" className="space-y-6 pt-2">
                <section className="relative rounded-3xl overflow-hidden bg-white dark:bg-[#111318] text-slate-900 dark:text-white p-5 sm:p-8 shadow-sm border border-slate-200 dark:border-zinc-800 border-t-4 border-t-amber-500 dark:border-t-amber-500">
                  <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-center">
                    <div className="lg:col-span-7 space-y-2.5 sm:space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 dark:bg-zinc-900 border border-amber-200 dark:border-zinc-700 text-[11px] font-bold text-amber-700 dark:text-amber-400 tracking-wide">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>SECTION 2 &bull; PORTEX TRADESQUARE EXCHANGE</span>
                        </span>
                        <div className="flex items-center text-amber-500">
                          {[...Array(5)].map((_, i) => (
                            <Star key={i} className="w-3.5 h-3.5 fill-current" />
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <h2 className="text-2xl sm:text-4xl font-black tracking-tight leading-[1.12] text-slate-900 dark:text-white">
                          PORTEX <span className="text-amber-500 dark:text-amber-400">TradeSquare</span> &bull; Verified Deals
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 max-w-lg font-normal leading-relaxed">
                          Discover hand-inspected cars, laptops, furniture, and commercial equipment near you with doorstep PORTEX Cargo pickup.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-400 text-zinc-950 font-black text-xs">
                          <Award className="w-4 h-4" />
                          <span>ELITE BUYER CLUB</span>
                        </div>
                        <div className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-amber-600 dark:text-amber-400 font-bold text-xs">
                          <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-zinc-400">Escrow Fee</span>
                          <span className="text-sm">Starts ₹99</span>
                        </div>
                      </div>

                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        <Link
                          href="/marketplace?verified=true"
                          className="px-6 py-2.5 sm:py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black text-xs sm:text-sm transition-colors flex items-center gap-2"
                        >
                          <span>Explore Verified Deals</span>
                          <ArrowRight className="w-4 h-4" />
                        </Link>
                        <Link
                          href="/sell"
                          className="px-4 py-2.5 sm:py-3 rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-200 font-bold text-xs sm:text-sm border border-slate-200 dark:border-zinc-700 transition-colors flex items-center gap-1.5"
                        >
                          <span>+ Post Classified Listing</span>
                        </Link>
                      </div>
                    </div>

                    {/* Right Content (Man pointing at Smartphone Mockup with Top 5 Verified Listings) */}
                    <div className="lg:col-span-5 flex items-center justify-center lg:justify-end gap-3 max-w-full overflow-hidden sm:overflow-visible py-2">
                      {/* Smiling Man Illustration / Photo */}
                      <div className="hidden sm:block relative w-36 h-48 rounded-2xl overflow-hidden shadow-lg border-2 border-white/20 flex-shrink-0">
                        <img
                          src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80"
                          alt="Happy Verified Member"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-blue-900/80 via-transparent to-transparent flex items-end p-2">
                          <span className="text-[10px] font-bold text-white flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            Top Seller
                          </span>
                        </div>
                      </div>

                      {/* Smartphone Mockup */}
                      <div className="relative w-full max-w-[240px] sm:max-w-[260px] rounded-3xl bg-slate-950 p-2.5 border-4 border-slate-700/80 shadow-2xl">
                        {/* Phone Top Notch */}
                        <div className="w-20 h-3.5 bg-slate-900 rounded-full mx-auto mb-2 flex items-center justify-center">
                          <div className="w-2 h-2 rounded-full bg-slate-800 mr-2" />
                          <div className="w-8 h-1 bg-slate-800 rounded-full" />
                        </div>

                        {/* Top 5 Badge on Phone Screen */}
                        <div className="absolute -top-2.5 right-0 sm:-right-3 z-10 w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-amber-400 to-yellow-500 text-slate-950 flex flex-col items-center justify-center font-black shadow-lg shadow-amber-500/40 border-2 border-white rotate-6">
                          <span className="text-[9px] uppercase leading-none">TOP</span>
                          <span className="text-xs sm:text-sm leading-tight">5★</span>
                        </div>

                        {/* Inner Screen Feed */}
                        <div className="rounded-2xl bg-white text-slate-900 p-2 space-y-1.5 text-xs overflow-hidden">
                          <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                            <span className="font-extrabold text-[10px] text-blue-700">
                              PORTEX Verified &bull; Top 5
                            </span>
                            <span className="text-[9px] text-emerald-600 font-bold flex items-center gap-0.5">
                              <CheckCircle2 className="w-2.5 h-2.5" /> Verified
                            </span>
                          </div>

                          {/* Phone Item 1: Royal Enfield */}
                          <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-50 border border-slate-100">
                            <img
                              src="https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=120&q=80"
                              alt="Bike"
                              className="w-8 h-8 rounded-lg object-cover flex-shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-black text-[10px] text-slate-900 truncate">
                                Royal Enfield 350
                              </div>
                              <div className="text-[9px] font-bold text-blue-600">₹1,45,000</div>
                            </div>
                          </div>

                          {/* Phone Item 2: Luxury Apartment */}
                          <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-50 border border-slate-100">
                            <img
                              src="https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=120&q=80"
                              alt="Property"
                              className="w-8 h-8 rounded-lg object-cover flex-shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-black text-[10px] text-slate-900 truncate">
                                2BHK Apartment, Silvassa
                              </div>
                              <div className="text-[9px] font-bold text-blue-600">₹42,00,000</div>
                            </div>
                          </div>

                          {/* Phone Item 3: Honda City */}
                          <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-50 border border-slate-100">
                            <img
                              src="https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=120&q=80"
                              alt="Car"
                              className="w-8 h-8 rounded-lg object-cover flex-shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-black text-[10px] text-slate-900 truncate">
                                Honda City i-VTEC
                              </div>
                              <div className="text-[9px] font-bold text-blue-600">₹8,20,000</div>
                            </div>
                          </div>

                          {/* Phone Bottom CTA */}
                          <div className="pt-0.5 text-center">
                            <span className="inline-block w-full py-1 rounded-lg bg-blue-700 text-white text-[9px] font-bold">
                              View All Verified Sellers
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* ========================================================
            2. CATEGORIES GRID (Exact 2-Row Layout from Reference)
           ======================================================== */}
                <section className="space-y-3 w-full max-w-full overflow-hidden">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                      Explore Categories
                    </h2>
                    <Link
                      href="/marketplace"
                      className="text-xs font-bold text-[#002f34] dark:text-blue-400 hover:underline flex items-center gap-1"
                    >
                      <span>See all categories</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  {/* Clean 5-column grid on desktop and tablet, mobile 5-col */}
                  <div className="grid grid-cols-5 gap-1.5 sm:gap-3.5 w-full max-w-full">
                    {screenshotCategories.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.id}
                          href={item.slug === 'all' ? '/marketplace' : `/marketplace?cat=${item.slug}`}
                          className="group flex flex-col items-center p-1.5 sm:p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-blue-500/50 hover:shadow-md transition-all text-center w-full min-w-0 overflow-hidden"
                        >
                          {/* Category Rounded Icon Box */}
                          <div className={`w-10 h-10 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center mb-1 transition-transform duration-200 group-hover:scale-110 shadow-xs flex-shrink-0 ${item.color}`}>
                            <Icon className="w-4 h-4 sm:w-6 sm:h-6 stroke-[2]" />
                          </div>

                          {/* Category Name */}
                          <span className="text-[9px] sm:text-xs font-bold text-slate-800 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate w-full px-0.5">
                            {item.name}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </section>

                {/* ========================================================
            3. "YOU ARE ELIGIBLE FOR VERIFIED" TRUST BANNER (Exact Replica)
           ======================================================== */}
                <section className="rounded-2xl border border-[#b8e2f2] dark:border-sky-800/60 bg-[#f0f8ff] dark:bg-sky-950/40 p-3.5 sm:p-5 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                    <div className="flex items-center gap-3.5">
                      {/* Blue Shield Icon */}
                      <div className="w-12 h-12 rounded-2xl bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 flex items-center justify-center flex-shrink-0 shadow-sm text-blue-600 dark:text-blue-400">
                        <ShieldCheck className="w-7 h-7 stroke-[2.2]" />
                      </div>

                      <div>
                        <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-tight">
                          You are eligible for Verified
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          Gain instant trust of users and sell 3x faster with escrow security.
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={handleGetVerified}
                      disabled={isVerifiedUnlocked}
                      className={`px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm transition-all flex items-center justify-center gap-2 self-start sm:self-auto cursor-pointer ${isVerifiedUnlocked
                          ? 'bg-emerald-600 text-white cursor-default'
                          : 'bg-[#002f34] dark:bg-blue-600 hover:bg-[#003d44] text-white shadow-sm hover:scale-[1.02]'
                        }`}
                    >
                      {isVerifiedUnlocked ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Verified Active</span>
                        </>
                      ) : (
                        <span>Get Verified</span>
                      )}
                    </button>
                  </div>
                </section>

                {/* ========================================================
            4. "RECOMMENDED FOR YOU" LISTINGS GRID (TradeSquare Curated)
           ======================================================== */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-base sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                        TradeSquare &bull; Recommended for you
                      </span>
                    </div>
                    <Link
                      href="/marketplace"
                      className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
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
                </section>
              </div>
            )}
          </>
        )}

      </div>
    </div>
  );
}
