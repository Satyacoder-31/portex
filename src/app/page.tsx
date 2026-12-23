'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Truck,
  ShieldCheck,
  ArrowRight,
  ChevronRight,
  Briefcase,
  Shirt,
  Armchair,
  Car,
  Laptop,
  LayoutGrid,
  Tag,
  MapPin,
  Heart,
  Layers,
  BookOpen,
  ShoppingBag,
  Home as HomeIcon,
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
  const router = useRouter();
  const {
    listings,
    deliveries,
    userRole,
    currentUser,
    isLoggedIn,
    toggleFavorite,
    isFavorite,
  } = usePortex();
  const [trackingInput, setTrackingInput] = useState('');
  const categoryScrollRef = useRef<HTMLDivElement>(null);

  const cityLabel = currentUser?.city || 'Lucknow';

  const horizontalCategories = [
    { id: 'all', name: 'All Categories', href: '/marketplace', icon: LayoutGrid, active: true },
    { id: 'vehicles', name: 'Vehicles', href: '/marketplace?cat=vehicles', icon: Car },
    { id: 'electronics', name: 'Electronics', href: '/marketplace?cat=electronics', icon: Laptop },
    { id: 'furniture', name: 'Furniture', href: '/marketplace?cat=furniture', icon: Armchair },
    { id: 'fashion', name: 'Fashion', href: '/marketplace?cat=fashion', icon: Shirt },
    { id: 'appliances', name: 'Home Appliances', href: '/marketplace?cat=appliances', icon: HomeIcon },
    { id: 'commercial', name: 'Commercial', href: '/marketplace?cat=commercial', icon: Briefcase },
    { id: 'books', name: 'Books & Hobbies', href: '/marketplace?cat=books', icon: BookOpen },
  ];

  const liveMarketplaceListings = listings.filter(listing => {
    if (listing.status === 'SOLD' || listing.status === 'EXPIRED') return false;
    const isApproved = (listing.verificationStatus || 'APPROVED') === 'APPROVED';
    const isMyOwn =
      listing.sellerId === currentUser?.id ||
      listing.sellerName === currentUser?.name;
    return (isApproved || isMyOwn) && listing.status === 'ACTIVE';
  });

  const trendingListings = liveMarketplaceListings.slice(0, 4);
  const moreListings = liveMarketplaceListings.slice(4);

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = trackingInput.trim();
    if (!q) {
      router.push('/tracking');
      return;
    }
    const matched = deliveries.find(
      d =>
        d.id.toLowerCase() === q.toLowerCase() ||
        (d.trackingNumber || '').toLowerCase() === q.toLowerCase()
    );
    router.push(`/tracking/${encodeURIComponent(matched ? matched.id : q)}`);
  };

  const scrollCategoriesRight = () => {
    if (categoryScrollRef.current) {
      categoryScrollRef.current.scrollBy({ left: 260, behavior: 'smooth' });
    }
  };

  return (
    <div className="bg-[#FAF8F5] dark:bg-[#0F1F3D] text-[#0F1F3D] dark:text-slate-100 min-h-screen transition-colors duration-200 w-full max-w-full overflow-x-hidden">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5 sm:space-y-6 w-full max-w-full overflow-x-hidden">
        {/* 1. DRIVER PARTNER VIEW */}
        {isLoggedIn && userRole === 'DRIVER' && <DriverHomeView />}

        {/* 2. ENTERPRISE LOGISTICS SHIPPER VIEW */}
        {isLoggedIn && userRole === 'ENTERPRISE' && <EnterpriseHomeView />}

        {/* 3. MARKETPLACE SELLER VIEW */}
        {isLoggedIn && userRole === 'SELLER' && <SellerHomeView />}

        {/* 4. REFERENCE BUYER / PUBLIC HOMEPAGE */}
        {(!isLoggedIn || !userRole || userRole === 'BUYER' || userRole === 'ADMIN') && (
          <>
            {/* ROW 1: Wide Landmark Hero Banner (Left) + Track / Post / Book Stack (Right) */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Left: Landmark Hero Banner */}
              <div className="lg:col-span-9 relative rounded-3xl overflow-hidden border border-[#E8E3DC] dark:border-[#1F3152] bg-[#FFF6EC] dark:bg-[#162642] shadow-[0_4px_20px_-6px_rgba(15,31,61,0.06)] min-h-[300px] sm:min-h-[330px] flex items-center">
                <img
                  src="/hero/lucknow-heritage-banner.jpg"
                  alt="Lucknow heritage architecture"
                  className="absolute inset-0 w-full h-full object-cover object-right select-none pointer-events-none"
                />
                {/* Soft cream left fade for crisp dark-navy headline readability */}
                <div className="absolute inset-0 bg-gradient-to-r from-[#FFF5EA] via-[#FFF8F0]/92 sm:via-[#FFF8F0]/75 to-transparent dark:from-[#0F1F3D] dark:via-[#0F1F3D]/85 dark:to-[#0F1F3D]/25" />

                <div className="relative z-10 p-6 sm:p-9 max-w-[540px] space-y-4">
                  <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#FBEBD7] dark:bg-[#FF6B00]/20 border border-[#F0D4B2] dark:border-[#FF6B00]/35 text-[11px] font-bold text-[#0F1F3D] dark:text-[#FF8A2B] tracking-wide">
                    Buy &bull; Sell &bull; Ship
                  </span>

                  <h1 className="text-3xl sm:text-[40px] font-extrabold tracking-tight text-[#0F1F3D] dark:text-white leading-[1.12]">
                    India&apos;s Local Marketplace with Built-in Logistics
                  </h1>

                  <p className="text-xs sm:text-[15px] text-[#475569] dark:text-[#B7C2D0] leading-relaxed max-w-md">
                    Buy &amp; sell anything, move goods anywhere, and get trusted delivery &mdash; all on PORTEX.
                  </p>

                  <div className="pt-1 flex flex-wrap items-center gap-3">
                    <Link
                      href="/marketplace"
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#FF6B00] hover:bg-[#E05A00] text-white font-bold text-xs sm:text-sm shadow-[0_6px_18px_-4px_rgba(255,107,0,0.38)] transition-all"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>Explore Marketplace</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/deliver"
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white dark:bg-[#162642] hover:bg-[#FFF1E5] dark:hover:bg-[#1F3152] border border-[#E8E3DC] dark:border-[#1F3152] hover:border-[#FF6B00]/60 text-[#0F1F3D] dark:text-white font-bold text-xs sm:text-sm shadow-xs transition-all"
                    >
                      <Truck className="w-4 h-4 text-[#0F1F3D] dark:text-[#FF8A2B]" />
                      <span>Book Cargo</span>
                    </Link>
                  </div>

                  <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] sm:text-xs font-semibold text-[#475569] dark:text-[#B7C2D0]">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#FF6B00]" />
                      Verified Users
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-[#FF6B00]" />
                      Reliable Delivery
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-[#FF6B00]" />
                      Secure &amp; Simple
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: Stacked Action Cards (Track Shipment, Post Ad, Book Cargo) */}
              <div className="lg:col-span-3 flex flex-col gap-3 justify-between">
                {/* Card 1: Track Your Shipment */}
                <form
                  onSubmit={handleTrackSubmit}
                  className="bg-white dark:bg-[#162642] rounded-2xl border border-[#E8E3DC] dark:border-[#1F3152] shadow-[0_2px_10px_-2px_rgba(15,31,61,0.05)] p-4 flex flex-col gap-3 flex-1 justify-center"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#FFF1E5] dark:bg-[#FF6B00]/15 text-[#FF6B00] flex items-center justify-center shrink-0">
                      <Truck className="w-4 h-4" />
                    </div>
                    <h2 className="font-extrabold text-sm text-[#0F1F3D] dark:text-white tracking-tight">
                      Track Your Shipment
                    </h2>
                  </div>

                  <div className="flex items-stretch rounded-xl border border-[#E8E3DC] dark:border-[#1F3152] bg-[#FAF8F5] dark:bg-[#0F1F3D] overflow-hidden focus-within:border-[#FF6B00] transition-colors">
                    <input
                      type="text"
                      value={trackingInput}
                      onChange={e => setTrackingInput(e.target.value)}
                      placeholder="Enter Tracking ID"
                      aria-label="Enter Tracking ID"
                      className="flex-1 min-w-0 px-3 py-2.5 bg-transparent text-xs font-medium text-[#0F1F3D] dark:text-white placeholder:text-[#7C8494] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Track shipment"
                      className="px-3.5 bg-[#FFF1E5] hover:bg-[#FF6B00] text-[#FF6B00] hover:text-white transition-colors flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </form>

                {/* Card 2: Post a Product Ad */}
                <Link
                  href="/sell"
                  className="group bg-white dark:bg-[#162642] rounded-2xl border border-[#E8E3DC] dark:border-[#1F3152] hover:border-[#FF6B00]/55 shadow-[0_2px_10px_-2px_rgba(15,31,61,0.05)] hover:shadow-[0_10px_22px_-8px_rgba(15,31,61,0.10)] p-4 flex items-center gap-3 transition-all flex-1"
                >
                  <div className="w-10 h-10 rounded-full bg-[#FFF1E5] dark:bg-[#FF6B00]/15 text-[#FF6B00] flex items-center justify-center shrink-0">
                    <Tag className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-[#0F1F3D] dark:text-white leading-tight group-hover:text-[#E05A00] transition-colors">
                      Post a Product Ad
                    </div>
                    <div className="text-[11px] text-[#5B6472] dark:text-[#B7C2D0] mt-0.5 truncate">
                      Sell to local buyers
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#0F1F3D] dark:text-[#B7C2D0] group-hover:text-[#FF6B00] group-hover:translate-x-0.5 transition-all shrink-0" />
                </Link>

                {/* Card 3: Book Cargo Service */}
                <Link
                  href="/deliver"
                  className="group bg-white dark:bg-[#162642] rounded-2xl border border-[#E8E3DC] dark:border-[#1F3152] hover:border-[#FF6B00]/55 shadow-[0_2px_10px_-2px_rgba(15,31,61,0.05)] hover:shadow-[0_10px_22px_-8px_rgba(15,31,61,0.10)] p-4 flex items-center gap-3 transition-all flex-1"
                >
                  <div className="w-10 h-10 rounded-full bg-[#FFF1E5] dark:bg-[#FF6B00]/15 text-[#FF6B00] flex items-center justify-center shrink-0">
                    <Truck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-[#0F1F3D] dark:text-white leading-tight group-hover:text-[#E05A00] transition-colors">
                      Book Cargo Service
                    </div>
                    <div className="text-[11px] text-[#5B6472] dark:text-[#B7C2D0] mt-0.5 truncate">
                      Move goods, vehicles &amp; more
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#0F1F3D] dark:text-[#B7C2D0] group-hover:text-[#FF6B00] group-hover:translate-x-0.5 transition-all shrink-0" />
                </Link>
              </div>
            </section>

            {/* ROW 2: Horizontal Product Category Navigation Bar */}
            <section
              aria-label="Product categories"
              className="relative bg-white dark:bg-[#162642] rounded-2xl border border-[#E8E3DC] dark:border-[#1F3152] shadow-[0_2px_10px_-2px_rgba(15,31,61,0.04)] p-2 flex items-center gap-2"
            >
              <div
                ref={categoryScrollRef}
                className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth"
              >
                {horizontalCategories.map(cat => {
                  const Icon = cat.icon;
                  return (
                    <Link
                      key={cat.id}
                      href={cat.href}
                      className={`group flex flex-col items-center justify-center min-w-[104px] sm:min-w-[116px] flex-1 px-3 py-3 rounded-xl border text-center transition-all shrink-0 ${
                        cat.active
                          ? 'bg-[#FFF1E5] dark:bg-[#FF6B00]/20 border-[#FFD7B5] dark:border-[#FF6B00]/40 text-[#0F1F3D] dark:text-white'
                          : 'bg-transparent border-transparent hover:bg-[#FAF8F5] dark:hover:bg-[#1F3152] hover:border-[#E8E3DC] dark:hover:border-[#1F3152] text-[#0F1F3D] dark:text-slate-200'
                      }`}
                    >
                      <Icon
                        className={`w-6 h-6 mb-1.5 stroke-[1.7] transition-colors ${
                          cat.active
                            ? 'text-[#FF6B00]'
                            : 'text-[#0F1F3D] dark:text-slate-300 group-hover:text-[#FF6B00]'
                        }`}
                      />
                      <span className="text-[11px] sm:text-xs font-bold leading-tight whitespace-nowrap">
                        {cat.name}
                      </span>
                    </Link>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={scrollCategoriesRight}
                aria-label="Scroll categories right"
                className="w-8 h-8 rounded-full bg-[#FAF8F5] dark:bg-[#0F1F3D] border border-[#E8E3DC] dark:border-[#1F3152] text-[#0F1F3D] dark:text-white hover:border-[#FF6B00] hover:text-[#FF6B00] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </section>

            {/* ROW 3: Trending Near You — 4 Real PORTEX Product Cards */}
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-lg sm:text-xl font-extrabold text-[#0F1F3D] dark:text-white tracking-tight">
                    Trending Near You
                  </h2>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#E05A00] dark:text-[#FF8A2B]">
                    <MapPin className="w-3.5 h-3.5" />
                    {cityLabel}
                  </span>
                </div>

                <Link
                  href="/marketplace"
                  className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#FF6B00] hover:text-[#E05A00] transition-colors shrink-0"
                >
                  <span>View All Deals</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {trendingListings.map(listing => {
                  const fav = isFavorite(listing.id);
                  return (
                    <div
                      key={listing.id}
                      className="group relative bg-white dark:bg-[#162642] rounded-2xl border border-[#E8E3DC] dark:border-[#1F3152] hover:border-[#FF6B00]/55 shadow-[0_2px_10px_-2px_rgba(15,31,61,0.05)] hover:shadow-[0_12px_28px_-8px_rgba(15,31,61,0.10)] overflow-hidden transition-all duration-200 flex flex-col"
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F4F1EC] dark:bg-[#0F1F3D]">
                        <Link href={`/listings/${listing.id}`} className="block w-full h-full">
                          <img
                            src={
                              listing.images[0] ||
                              'https://images.unsplash.com/photo-1589384267710-7a170981ca78?auto=format&fit=crop&w=600&q=80'
                            }
                            alt={listing.title}
                            onError={e => {
                              (e.currentTarget as HTMLImageElement).src =
                                'https://images.unsplash.com/photo-1589384267710-7a170981ca78?auto=format&fit=crop&w=600&q=80';
                            }}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        </Link>

                        <button
                          type="button"
                          onClick={e => {
                            e.preventDefault();
                            toggleFavorite(listing.id);
                          }}
                          aria-label="Save to Wishlist"
                          className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center shadow-sm transition-all cursor-pointer ${
                            fav
                              ? 'bg-rose-500 text-white'
                              : 'bg-white/95 text-[#0F1F3D] hover:text-[#FF6B00] border border-[#E8E3DC]'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} />
                        </button>

                        <div className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-between gap-2 pointer-events-none">
                          {listing.sellerIsVerified ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 text-[#0F1F3D] text-[10px] font-bold shadow-sm border border-[#E8E3DC]">
                              <ShieldCheck className="w-3 h-3 text-emerald-500 shrink-0" />
                              Verified Seller
                            </span>
                          ) : (
                            <span />
                          )}
                          {listing.recommendedVehicle && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 text-[#0F1F3D] text-[10px] font-bold shadow-sm border border-[#E8E3DC]">
                              <Truck className="w-3 h-3 text-[#FF6B00] shrink-0" />
                              Home Delivery
                            </span>
                          )}
                        </div>
                      </div>

                      <Link href={`/listings/${listing.id}`} className="p-3.5 space-y-1 flex-1 flex flex-col justify-between">
                        <h3 className="text-sm font-bold text-[#0F1F3D] dark:text-white truncate group-hover:text-[#E05A00] transition-colors">
                          {listing.title}
                        </h3>
                        <div className="text-lg font-extrabold text-[#0F1F3D] dark:text-white tracking-tight">
                          ₹{listing.price.toLocaleString('en-IN')}
                        </div>
                      </Link>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Existing Live Logistics Estimator & Services Hub (preserved below the fold) */}
            <CargoMoveHeroHub />

            {/* Additional Live Marketplace Listings (beyond the top 4 Trending cards) */}
            {moreListings.length > 0 && (
              <section
                id="pillar-tradesquare"
                className="bg-white dark:bg-[#162642] rounded-3xl border border-[#E8E3DC] dark:border-[#1F3152] p-5 sm:p-7 space-y-5 shadow-[0_2px_12px_-2px_rgba(15,31,61,0.05)]"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E8E3DC] dark:border-[#1F3152]">
                  <div>
                    <h2 className="text-lg sm:text-xl font-extrabold text-[#0F1F3D] dark:text-white tracking-tight">
                      More on TradeSquare
                    </h2>
                    <p className="text-xs text-[#5B6472] dark:text-[#B7C2D0] mt-0.5">
                      Explore more verified listings ready for self-pickup or doorstep PORTEX delivery.
                    </p>
                  </div>
                  <Link
                    href="/marketplace"
                    className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#FF6B00] hover:text-[#E05A00] shrink-0"
                  >
                    <span>Browse All</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4 md:gap-5">
                  {moreListings.map(listing => (
                    <ListingCard key={listing.id} listing={listing} />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
