'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Search,
  Filter,
  SlidersHorizontal,
  MapPin,
  Truck,
  ShieldCheck,
  PlusCircle,
  X,
  ChevronDown,
  ArrowUpDown,
  Zap,
  Mic,
  Clock,
  Sparkles,
  Trash2,
  Volume2,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import { CATEGORIES, POPULAR_SEARCHES } from '@/lib/data/mockData';
import ListingCard from '@/components/marketplace/ListingCard';
import Link from 'next/link';

function normalizeCategorySlug(rawCategory?: string): string {
  const value = String(rawCategory || '').trim().toLowerCase();
  if (!value || value === 'all' || value === 'all categories') return 'all';
  const matched = CATEGORIES.find(
    c =>
      c.slug !== 'all' &&
      (c.slug === value ||
        c.name.toLowerCase() === value ||
        c.name.toLowerCase().includes(value) ||
        value.includes(c.slug))
  );
  return matched ? matched.slug : value;
}

function MarketplaceContent() {
  const searchParams = useSearchParams();
  const initialCat = normalizeCategorySlug(searchParams.get('cat') || 'all');
  const initialQuery = searchParams.get('q') || '';

  const {
    listings,
    userRole,
    currentUser,
    recentSearches,
    addRecentSearch,
    removeRecentSearch,
    clearRecentSearches,
    openVoiceSearch,
    syncFromServer,
  } = usePortex();

  useEffect(() => {
    void syncFromServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState(initialCat);
  const [selectedCondition, setSelectedCondition] = useState<string>('all');
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc' | 'newest'>('featured');
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  const priceCeiling = useMemo(
    () => Math.max(250000, ...listings.map(l => Number(l.price) || 0)),
    [listings]
  );
  const effectiveMaxPrice = maxPrice ?? priceCeiling;

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedCondition('all');
    setMaxPrice(null);
    setVerifiedOnly(false);
  };

  // Sync search query and category when url params change
  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) {
      setSearchQuery(q);
      if (q) addRecentSearch(q);
    }
    const cat = searchParams.get('cat');
    if (cat !== null) {
      setSelectedCategory(normalizeCategorySlug(cat));
    }
  }, [searchParams]);

  const handleSelectQuery = (term: string) => {
    setSearchQuery(term);
    addRecentSearch(term);
  };

  const baseMatchingListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listings.filter(item => {
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q) &&
        !(item.subCategory || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      if (selectedCondition !== 'all' && item.condition !== selectedCondition) {
        return false;
      }
      if (item.price > effectiveMaxPrice) {
        return false;
      }
      if (verifiedOnly && !item.sellerIsVerified) {
        return false;
      }
      const itemStatus = String(item.status || 'ACTIVE');
      if (
        itemStatus === 'SOLD' ||
        itemStatus === 'EXPIRED' ||
        itemStatus === 'DRAFT' ||
        itemStatus === 'PAUSED' ||
        itemStatus === 'REJECTED' ||
        (itemStatus === 'PENDING_APPROVAL' && userRole !== 'ADMIN' && item.sellerId !== currentUser.id)
      ) {
        return false;
      }

      const isApproved = (item.verificationStatus || 'APPROVED') === 'APPROVED';
      const isMyOwnItem =
        userRole !== 'BUYER' &&
        (item.sellerId === currentUser.id ||
          item.sellerName === currentUser.name ||
          (userRole === 'SELLER' && (item.sellerId === 'usr_seller_02' || item.sellerName === 'Priya Patel')));

      if (!isApproved && userRole !== 'ADMIN' && !isMyOwnItem) {
        return false;
      }
      return true;
    });
  }, [listings, searchQuery, selectedCondition, effectiveMaxPrice, verifiedOnly, userRole, currentUser]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: baseMatchingListings.length };
    for (const c of CATEGORIES) {
      if (c.slug !== 'all') counts[c.slug] = 0;
    }
    for (const item of baseMatchingListings) {
      const slug = normalizeCategorySlug(item.category);
      counts[slug] = (counts[slug] || 0) + 1;
    }
    return counts;
  }, [baseMatchingListings]);

  // Filter listings
  const filteredListings = useMemo(() => {
    return baseMatchingListings
      .filter(item => {
        if (selectedCategory !== 'all' && normalizeCategorySlug(item.category) !== selectedCategory) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'price_asc') return a.price - b.price;
        if (sortBy === 'price_desc') return b.price - a.price;
        if (sortBy === 'newest') {
          const ta = Date.parse(a.createdAt || '') || 0;
          const tb = Date.parse(b.createdAt || '') || 0;
          return tb - ta;
        }
        return Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
      });
  }, [baseMatchingListings, selectedCategory, sortBy]);

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-4 sm:space-y-6">
      {/* Role Alert Banners (Guidance for non-buyer roles) */}
      {userRole === 'DRIVER' && (
        <div className="p-4 bg-indigo-500/10 border border-indigo-500/30 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Zap className="w-5 h-5 text-indigo-500 flex-shrink-0" />
            <div>
              <h4 className="text-xs font-black text-indigo-900 dark:text-sky-300">
                You are currently in Driver Partner (Pilot) Mode
              </h4>
              <p className="text-[11px] text-indigo-700 dark:text-sky-400">
                Driver pilots manage logistical bookings, cargo deliveries and trip earnings, not consumer shopping.
              </p>
            </div>
          </div>
          <Link
            href="/driver"
            className="py-2 px-3.5 bg-indigo-600 hover:bg-gradient-to-r from-indigo-600 to-teal-500 text-white font-black text-xs rounded-xl shadow-sm self-start sm:self-auto flex-shrink-0 transition-colors"
          >
            Go to Pilot Cockpit &rarr;
          </Link>
        </div>
      )}

      {userRole === 'ENTERPRISE' && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Truck className="w-5 h-5 text-emerald-500 flex-shrink-0" />
            <div>
              <h4 className="text-xs font-black text-emerald-900 dark:text-emerald-300">
                You are currently in B2B Enterprise Shipper Mode
              </h4>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                Enterprise accounts manage commercial fleet dispatches, warehouse hubs &amp; 18% GST tax invoices.
              </p>
            </div>
          </div>
          <Link
            href="/deliver"
            className="py-2 px-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl shadow-sm self-start sm:self-auto flex-shrink-0 transition-colors"
          >
            Go to Fleet Dispatcher &rarr;
          </Link>
        </div>
      )}
      {/* Top Banner / Heading */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-indigo-100 dark:border-zinc-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            PORT<span className="bg-gradient-to-r from-indigo-600 to-teal-500 dark:from-indigo-400 dark:to-sky-400 bg-clip-text text-transparent">EX</span> TradeSquare
          </h1>
          <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
            Verified secondhand items with instant PORTEX Cargo on-demand pickup &amp; delivery
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setShowMobileFilters(!showMobileFilters)}
            className="md:hidden flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-zinc-900 border border-indigo-200 dark:border-indigo-500/30 rounded-xl text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            <SlidersHorizontal className="w-4 h-4 text-indigo-600 dark:text-sky-400" />
            <span>Filters</span>
          </button>

          <Link
            href="/sell"
            className="px-4 py-2 bg-gradient-to-r from-indigo-600 via-sky-600 to-teal-600 hover:from-indigo-500 hover:to-teal-400 text-white text-xs font-black rounded-xl shadow-md shadow-indigo-500/25 flex items-center gap-1.5"
          >
            <PlusCircle className="w-4 h-4 text-white" />
            <span>+ Post Ad</span>
          </Link>
        </div>
      </div>

      {/* Clean Portex Search Bar with Voice Input (Permission Protected) */}
      <div className="p-2 sm:p-3 bg-gradient-to-r from-white via-indigo-50/40 to-sky-50/40 dark:from-[#121522] dark:via-[#141728] dark:to-[#101824] rounded-2xl border border-indigo-200/80 dark:border-indigo-500/30 shadow-sm flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-3 text-indigo-500 dark:text-sky-400/80" />
          <input
            type="text"
            placeholder="Search verified products, laptops, furniture, vehicles..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-10 py-2 bg-slate-50 dark:bg-zinc-950 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 border border-indigo-100 dark:border-zinc-800 focus:outline-none focus:border-indigo-500 dark:focus:border-sky-400"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-2.5 text-slate-400 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => openVoiceSearch()}
          className="px-3.5 py-2 bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-600/25 text-indigo-700 dark:text-sky-300 border border-indigo-200 dark:border-indigo-500/30 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer"
          title="Search using microphone voice input"
        >
          <Mic className="w-4 h-4 text-indigo-600 dark:text-sky-400" />
          <span className="hidden sm:inline">Voice Search</span>
        </button>
      </div>

      {/* Main Grid: Left Filters Sidebar + Right Listings Results */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 sm:gap-6 md:gap-8">
        {/* Left Filter Sidebar */}
        <aside
          className={`space-y-6 ${
            showMobileFilters ? 'block' : 'hidden md:block'
          } bg-gradient-to-b from-white via-white to-indigo-50/40 dark:from-[#121522] dark:via-[#141728] dark:to-[#101824] p-5 rounded-2xl border border-indigo-100 dark:border-zinc-800 h-fit sticky top-24 shadow-xs`}
        >
          <div className="flex items-center justify-between pb-3 border-b border-indigo-100 dark:border-zinc-800">
            <span className="font-bold text-xs uppercase tracking-wider text-indigo-700 dark:text-sky-400 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600 dark:text-sky-400" /> Filters
            </span>
            <button
              onClick={resetFilters}
              className="text-[11px] text-indigo-600 dark:text-sky-400 hover:underline font-semibold"
            >
              Reset All
            </button>
          </div>

          {/* Search Keywords */}
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1.5">
              Keywords
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-indigo-500 dark:text-sky-400/80" />
              <input
                type="text"
                placeholder="Search titles..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-8 py-2 bg-slate-50 dark:bg-zinc-950 rounded-xl text-xs text-slate-900 dark:text-white border border-indigo-100 dark:border-zinc-800 focus:outline-none focus:border-indigo-500 dark:focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => openVoiceSearch()}
                className="absolute right-2 top-2 p-1 text-indigo-600 dark:text-sky-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 rounded-lg"
                title="Speak keyword"
              >
                <Mic className="w-3.5 h-3.5 text-indigo-600 dark:text-sky-400" />
              </button>
            </div>
          </div>

          {/* Categories */}
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-2">
              Category
            </label>
            <div className="space-y-1">
              {CATEGORIES.map(c => (
                <button
                  key={c.id}
                  onClick={() => setSelectedCategory(c.slug)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors ${
                    selectedCategory === c.slug
                      ? 'bg-gradient-to-r from-indigo-500/15 to-sky-500/15 text-indigo-700 dark:text-sky-300 border border-indigo-300 dark:border-indigo-500/30 font-bold'
                      : 'text-slate-600 dark:text-zinc-400 hover:bg-indigo-50/70 dark:hover:bg-zinc-900 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <span>{c.name}</span>
                  <span className="text-[10px] text-slate-400 dark:text-zinc-500">{categoryCounts[c.slug] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Price Range Slider */}
          <div>
            <div className="flex justify-between items-center text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
              <span>Max Price</span>
              <span className="font-bold text-indigo-600 dark:text-sky-400 font-mono">
                ₹{effectiveMaxPrice.toLocaleString('en-IN')}
              </span>
            </div>
            <input
              type="range"
              min="500"
              max={priceCeiling}
              step="500"
              value={Math.min(effectiveMaxPrice, priceCeiling)}
              onChange={e => setMaxPrice(Number(e.target.value))}
              className="w-full accent-indigo-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 dark:text-zinc-500 mt-1">
              <span>₹500</span>
              <span>₹1 Lakh</span>
              <span>₹{(priceCeiling / 100000).toFixed(1)} Lakh</span>
            </div>
          </div>

          {/* Condition */}
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1.5">
              Condition
            </label>
            <select
              value={selectedCondition}
              onChange={e => setSelectedCondition(e.target.value)}
              className="w-full p-2 bg-slate-50 dark:bg-zinc-950 border border-indigo-100 dark:border-zinc-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 dark:focus:border-sky-400"
            >
              <option value="all">All Conditions</option>
              <option value="BRAND_NEW">Brand New</option>
              <option value="LIKE_NEW">Like New</option>
              <option value="EXCELLENT">Excellent</option>
              <option value="GOOD">Good</option>
            </select>
          </div>

          {/* Verified Toggle */}
          <div className="pt-2 border-t border-indigo-100 dark:border-zinc-800">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={e => setVerifiedOnly(e.target.checked)}
                className="w-4 h-4 accent-indigo-600 rounded"
              />
              <span className="flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-sky-400" />
                Verified Sellers Only
              </span>
            </label>
          </div>
        </aside>

        {/* Right Product Grid */}
        <main className="md:col-span-3 space-y-4">
          {/* Header Results Bar with Sorting */}
          <div className="flex items-center justify-between bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-400">
              Showing <strong className="text-slate-900 dark:text-white">{filteredListings.length}</strong> items in Lucknow
            </span>

            <div className="flex items-center gap-2">
              <span className="text-slate-400 hidden sm:inline">Sort:</span>
              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value as any)}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
              >
                <option value="featured">Featured First</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="newest">Recently Posted</option>
              </select>
            </div>
          </div>

          {/* Listings Grid: 2 items per line on mobile, 3 on desktop */}
          {filteredListings.length > 0 ? (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4 md:gap-5">
              {filteredListings.map(listing => (
                <ListingCard key={listing.id} listing={listing} />
              ))}
            </div>
          ) : (
            <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 space-y-3">
              <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
                <Search className="w-8 h-8" />
              </div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                No matching listings found
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Try widening your price range or clearing category filters to see more results.
              </p>
              <button
                onClick={resetFilters}
                className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-xl"
              >
                Clear All Filters
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default function MarketplacePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading marketplace...</div>}>
      <MarketplaceContent />
    </Suspense>
  );
}
