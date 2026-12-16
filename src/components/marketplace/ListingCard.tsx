'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Heart, MapPin, ShieldCheck, Truck, ArrowRight, Eye, RotateCcw, AlertTriangle } from 'lucide-react';
import { Listing } from '@/types';
import { usePortex } from '@/lib/store/portexStore';
import RequestDeliveryModal from './RequestDeliveryModal';

interface ListingCardProps {
  listing: Listing;
}

function formatListingTimestamp(raw?: string): string {
  if (!raw) return 'Recently';
  const ts = Date.parse(raw);
  if (Number.isNaN(ts)) return raw;
  const diffMs = Date.now() - ts;
  if (diffMs < 60_000) return 'Just now';
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m ago`;
  if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export default function ListingCard({ listing }: ListingCardProps) {
  const { toggleFavorite, isFavorite, renewListing, userRole, verifyListing } = usePortex();
  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const favorite = isFavorite(listing.id);
  const isExpired = listing.status === 'EXPIRED';

  const conditionLabels: Record<string, { text: string; bg: string }> = {
    BRAND_NEW: { text: 'Brand New', bg: 'bg-indigo-600/85 text-white border-indigo-400/50' },
    LIKE_NEW: { text: 'Like New', bg: 'bg-sky-600/85 text-white border-sky-400/50' },
    EXCELLENT: { text: 'Excellent', bg: 'bg-teal-600/85 text-white border-teal-400/50' },
    GOOD: { text: 'Good', bg: 'bg-slate-800/85 text-sky-200 border-slate-600/60' },
    FAIR: { text: 'Fair', bg: 'bg-zinc-900/85 text-zinc-300 border-zinc-700' },
  };

  const cond = conditionLabels[listing.condition] || conditionLabels.GOOD;

  return (
    <>
      <div className="group relative bg-gradient-to-b from-white via-white to-indigo-50/40 dark:from-[#121521] dark:via-[#131726] dark:to-[#101824] rounded-xl sm:rounded-2xl overflow-hidden border border-indigo-100/90 dark:border-indigo-900/40 hover:border-indigo-400/70 shadow-sm hover:shadow-md hover:shadow-indigo-500/10 transition-all duration-200 flex flex-col justify-between">
        {/* Top Image & Overlays */}
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-zinc-950">
          <img
            src={listing.images[0] || 'https://images.unsplash.com/photo-1589384267710-7a170981ca78?auto=format&fit=crop&w=600&q=80'}
            alt={listing.title}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1589384267710-7a170981ca78?auto=format&fit=crop&w=600&q=80';
            }}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />

          {/* Condition & Featured Badges */}
          <div className="absolute top-2 left-2 sm:top-3 sm:left-3 flex flex-wrap items-center gap-1 sm:gap-1.5">
            {listing.verificationStatus === 'PENDING' ? (
              <span className="text-[9px] sm:text-[10px] font-black px-2 py-0.5 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md flex items-center gap-1 animate-pulse">
                Pending Admin Approval
              </span>
            ) : (
              <span className={`text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full border backdrop-blur-md ${cond.bg}`}>
                {cond.text}
              </span>
            )}
            {listing.isFeatured && (
              <span className="text-[9px] sm:text-[10px] font-black px-1.5 sm:px-2 py-0.5 rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-500 text-white shadow-sm">
                FEATURED
              </span>
            )}
            {isExpired ? (
              <span className="text-[9px] sm:text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-600 text-white shadow-md flex items-center gap-1">
                <AlertTriangle className="w-2.5 h-2.5" /> Ad Inactive
              </span>
            ) : listing.expiryDaysRemaining !== undefined ? (
              <span className="text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-900/80 text-sky-300 border border-indigo-400/40 backdrop-blur-md">
                Expires in {listing.expiryDaysRemaining}d
              </span>
            ) : null}
          </div>

          {/* Favorite Button */}
          <button
            onClick={e => {
              e.preventDefault();
              toggleFavorite(listing.id);
            }}
            className={`absolute top-2 right-2 sm:top-3 sm:right-3 p-1.5 sm:p-2 rounded-full backdrop-blur-md transition-all ${
              favorite
                ? 'bg-rose-500 text-white shadow-md'
                : 'bg-black/60 text-zinc-200 hover:text-sky-300 border border-white/15 hover:border-sky-400/50 hover:scale-110'
            }`}
            title="Save to Wishlist"
            aria-label="Save to Wishlist"
          >
            <Heart className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${favorite ? 'fill-current' : ''}`} />
          </button>

          {/* Delivery Ready Ribbon with Auto/Admin Vehicle */}
          <div className="absolute bottom-1.5 left-1.5 sm:bottom-2 sm:left-2 bg-slate-950/85 backdrop-blur-md text-sky-300 text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-md flex items-center gap-1 border border-sky-400/30 max-w-[calc(100%-12px)]">
            <Truck className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-teal-400 flex-shrink-0" />
            <span className="truncate">
              {listing.recommendedVehicle === 'TWO_WHEELER'
                ? 'Bike'
                : listing.recommendedVehicle === 'THREE_WHEELER_AUTO'
                ? 'Auto'
                : 'Truck'}{' '}
              &bull; {listing.weightKg}kg
            </span>
          </div>
        </div>

        {/* Card Body */}
        <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between">
          <div>
            {/* Price & Views */}
            <div className="flex items-baseline justify-between mb-1 sm:mb-1.5 gap-1">
              <div className="flex items-baseline gap-1 sm:gap-2 truncate">
                <span className="text-sm sm:text-lg md:text-xl font-bold text-slate-900 dark:text-white truncate">
                  ₹{listing.price.toLocaleString('en-IN')}
                </span>
                {listing.originalPrice && (
                  <span className="text-[10px] sm:text-xs text-slate-400 dark:text-zinc-500 line-through hidden xs:inline">
                    ₹{listing.originalPrice.toLocaleString('en-IN')}
                  </span>
                )}
              </div>
              <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-zinc-400 flex items-center gap-0.5 sm:gap-1 flex-shrink-0">
                <Eye className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-slate-400 dark:text-zinc-500" /> {listing.views}
              </span>
            </div>

            {/* Title */}
            <Link href={`/listings/${listing.id}`}>
              <h3 className="font-semibold text-slate-900 dark:text-zinc-100 text-xs sm:text-sm line-clamp-2 leading-tight sm:leading-snug hover:text-indigo-600 dark:hover:text-sky-300 transition-colors min-h-[2rem]">
                {listing.title}
              </h3>
            </Link>

            {/* Location & Seller Info */}
            <div className="mt-2 pt-2 sm:mt-3 sm:pt-3 border-t border-slate-100 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center text-[10px] sm:text-xs text-slate-500 dark:text-zinc-400 gap-1 truncate">
                <MapPin className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-indigo-500 dark:text-sky-400 flex-shrink-0" />
                <span className="truncate">{listing.location.city ? `${listing.location.city}, ${listing.location.address.split(',')[0]}` : listing.location.address}</span>
              </div>

              <div className="flex items-center justify-between text-[10px] sm:text-xs text-slate-500 dark:text-zinc-400 gap-1">
                <div className="flex items-center gap-1 truncate">
                  <span className="font-medium text-slate-700 dark:text-zinc-300 truncate">{listing.sellerName.split(' ')[0]}</span>
                  {listing.sellerIsVerified && (
                    <span title="Verified Seller">
                      <ShieldCheck className="w-3 h-3 text-teal-600 dark:text-teal-400 flex-shrink-0" />
                    </span>
                  )}
                </div>
                <span className="text-[9px] sm:text-[11px] text-slate-400 dark:text-zinc-500 flex-shrink-0">
                  {formatListingTimestamp(listing.createdAt)}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Dual Action Buttons */}
          <div className="mt-2 pt-2 sm:mt-3.5 sm:pt-3 border-t border-slate-100 dark:border-zinc-800 grid grid-cols-2 gap-1.5 sm:gap-2">
            {isExpired ? (
              <button
                onClick={() => renewListing(listing.id)}
                className="px-1.5 sm:px-2.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-gradient-to-r from-indigo-600 to-teal-500 hover:from-indigo-500 hover:to-teal-400 text-white text-[10px] sm:text-xs font-black flex items-center justify-center gap-1 shadow-sm transition-all cursor-pointer"
                title="Renew this ad for 30 days"
              >
                <RotateCcw className="w-3 h-3 flex-shrink-0" />
                <span>Renew Ad</span>
              </button>
            ) : listing.verificationStatus === 'PENDING' ? (
              userRole === 'ADMIN' ? (
                <button
                  onClick={() => verifyListing(listing.id, 'APPROVED')}
                  className="px-1.5 sm:px-2.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-gradient-to-r from-indigo-600 to-teal-500 hover:from-indigo-500 hover:to-teal-400 text-white text-[10px] sm:text-xs font-black flex items-center justify-center gap-1 shadow-sm transition-all cursor-pointer"
                  title="Approve item so it goes live for all buyers"
                >
                  <span>Quick Approve</span>
                </button>
              ) : (
                <span className="px-1.5 sm:px-2.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-300 border border-amber-500/30 text-[10px] sm:text-xs font-bold flex items-center justify-center">
                  Pending Review
                </span>
              )
            ) : (
              <button
                onClick={() => setShowDeliveryModal(true)}
                className="px-1.5 sm:px-2.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-gradient-to-r from-sky-600 to-teal-600 hover:from-sky-500 hover:to-teal-500 text-white text-[10px] sm:text-xs font-black flex items-center justify-center gap-1 shadow-md shadow-sky-500/20 transition-all hover:scale-[1.02] cursor-pointer"
              >
                <Truck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white flex-shrink-0" />
                <span>Deliver</span>
              </button>
            )}

            <Link
              href={`/listings/${listing.id}`}
              className="px-1.5 sm:px-2.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-slate-900 dark:bg-zinc-900 hover:bg-slate-800 dark:hover:bg-zinc-800 text-white border border-slate-700/80 dark:border-zinc-700/80 hover:border-indigo-400/60 text-[10px] sm:text-xs font-bold flex items-center justify-center gap-0.5 sm:gap-1 transition-all"
            >
              <span>Details</span>
              <ArrowRight className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-sky-300 flex-shrink-0" />
            </Link>
          </div>
        </div>
      </div>

      {/* Instant Delivery Booking Modal */}
      {showDeliveryModal && (
        <RequestDeliveryModal listing={listing} onClose={() => setShowDeliveryModal(false)} />
      )}
    </>
  );
}
