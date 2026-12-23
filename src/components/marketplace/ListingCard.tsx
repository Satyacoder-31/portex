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

export default function ListingCard({ listing }: ListingCardProps) {
  const { toggleFavorite, isFavorite, renewListing, currentUser, userRole, showToast, verifyListing } = usePortex();
  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const favorite = isFavorite(listing.id);
  const isExpired = listing.status === 'EXPIRED';

  const conditionLabels: Record<string, { text: string; bg: string }> = {
    BRAND_NEW: { text: 'Brand New', bg: 'bg-[#FF6B00] text-white border-[#FF6B00]' },
    LIKE_NEW: { text: 'Like New', bg: 'bg-white/95 text-[#0F1F3D] border-[#E8E3DC]' },
    EXCELLENT: { text: 'Excellent', bg: 'bg-emerald-600 text-white border-emerald-500' },
    GOOD: { text: 'Good', bg: 'bg-white/95 text-[#0F1F3D] border-[#E8E3DC]' },
    FAIR: { text: 'Fair', bg: 'bg-[#F4F1EC]/95 text-[#475569] border-[#E8E3DC]' },
  };

  const cond = conditionLabels[listing.condition] || conditionLabels.GOOD;

  return (
    <>
      <div className="group relative bg-white dark:bg-[#162642] rounded-2xl overflow-hidden border border-[#E8E3DC] dark:border-[#1F3152] hover:border-[#FF6B00]/55 shadow-[0_2px_10px_-2px_rgba(15,31,61,0.05)] hover:shadow-[0_12px_28px_-8px_rgba(15,31,61,0.10)] transition-all duration-200 flex flex-col justify-between">
        {/* Top Image & Overlays */}
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F4F1EC] dark:bg-[#0F1F3D]">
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
              <span className="text-[9px] sm:text-[10px] font-black px-2 py-0.5 rounded-full bg-gradient-to-r from-[#FF6B00] to-[#E05A00] text-white shadow-md flex items-center gap-1 animate-pulse">
                Pending Admin Approval
              </span>
            ) : (
              <span className={`text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full border backdrop-blur-md ${cond.bg}`}>
                {cond.text}
              </span>
            )}
            {listing.isFeatured && (
              <span className="text-[9px] sm:text-[10px] font-black px-1.5 sm:px-2 py-0.5 rounded-full bg-gradient-to-r from-[#FF6B00] to-[#E05A00] text-white shadow-sm">
                FEATURED
              </span>
            )}
            {isExpired ? (
              <span className="text-[9px] sm:text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-600 text-white shadow-md flex items-center gap-1">
                <AlertTriangle className="w-2.5 h-2.5" /> Ad Inactive
              </span>
            ) : listing.expiryDaysRemaining !== undefined ? (
              <span className="text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#0F1F3D]/85 text-[#FF8A2B] border border-[#FF6B00]/40 backdrop-blur-md">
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
            className={`absolute top-2 right-2 sm:top-3 sm:right-3 p-1.5 sm:p-2 rounded-full backdrop-blur-md transition-all shadow-sm cursor-pointer ${
              favorite
                ? 'bg-rose-500 text-white shadow-md'
                : 'bg-white/95 text-[#0F1F3D] hover:text-[#FF6B00] border border-[#E8E3DC] hover:scale-105'
            }`}
            title="Save to Wishlist"
            aria-label="Save to Wishlist"
          >
            <Heart className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${favorite ? 'fill-current' : ''}`} />
          </button>

          {/* Delivery Ready Ribbon with Auto/Admin Vehicle */}
          <div className="absolute bottom-2 right-2 bg-white/95 dark:bg-[#0F1F3D]/90 backdrop-blur-md text-[#0F1F3D] dark:text-white text-[9px] sm:text-[10px] font-bold px-2 py-1 rounded-full flex items-center gap-1 border border-[#E8E3DC] dark:border-[#1F3152] shadow-sm max-w-[calc(100%-16px)]">
            <Truck className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#FF6B00] flex-shrink-0" />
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
                <span className="text-sm sm:text-lg md:text-xl font-bold text-[#0F1F3D] dark:text-white truncate">
                  ₹{listing.price.toLocaleString('en-IN')}
                </span>
                {listing.originalPrice && (
                  <span className="text-[10px] sm:text-xs text-slate-400 dark:text-zinc-500 line-through hidden xs:inline">
                    ₹{listing.originalPrice.toLocaleString('en-IN')}
                  </span>
                )}
              </div>
              <span className="text-[10px] sm:text-[11px] text-[#5B6472] dark:text-zinc-400 flex items-center gap-0.5 sm:gap-1 flex-shrink-0">
                <Eye className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-slate-400 dark:text-zinc-500" /> {listing.views}
              </span>
            </div>

            {/* Title */}
            <Link href={`/listings/${listing.id}`}>
              <h3 className="font-semibold text-slate-900 dark:text-zinc-100 text-xs sm:text-sm line-clamp-2 leading-tight sm:leading-snug hover:text-[#E05A00] dark:hover:text-sky-300 transition-colors min-h-[2rem]">
                {listing.title}
              </h3>
            </Link>

            {/* Location & Seller Info */}
            <div className="mt-2 pt-2 sm:mt-3 sm:pt-3 border-t border-slate-100 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center text-[10px] sm:text-xs text-[#5B6472] dark:text-zinc-400 gap-1 truncate">
                <MapPin className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#FF6B00] dark:text-sky-400 flex-shrink-0" />
                <span className="truncate">{listing.location.city ? `${listing.location.city}, ${listing.location.address.split(',')[0]}` : listing.location.address}</span>
              </div>

              <div className="flex items-center justify-between text-[10px] sm:text-xs text-[#5B6472] dark:text-zinc-400 gap-1">
                <div className="flex items-center gap-1 truncate">
                  <span className="font-medium text-slate-700 dark:text-zinc-300 truncate">{listing.sellerName.split(' ')[0]}</span>
                  {listing.sellerIsVerified && (
                    <span title="Verified Seller">
                      <ShieldCheck className="w-3 h-3 text-teal-600 dark:text-teal-400 flex-shrink-0" />
                    </span>
                  )}
                </div>
                <span className="text-[9px] sm:text-[11px] text-slate-400 dark:text-zinc-500 flex-shrink-0">{listing.createdAt}</span>
              </div>
            </div>
          </div>

          {/* Quick Dual Action Buttons */}
          <div className="mt-2 pt-2 sm:mt-3.5 sm:pt-3 border-t border-slate-100 dark:border-zinc-800 grid grid-cols-2 gap-1.5 sm:gap-2">
            {isExpired ? (
              <button
                onClick={() => renewListing(listing.id)}
                className="px-1.5 sm:px-2.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-gradient-to-r from-[#FF6B00] to-[#E05A00] hover:from-[#E05A00] hover:to-[#C94F00] text-white text-[10px] sm:text-xs font-black flex items-center justify-center gap-1 shadow-sm transition-all cursor-pointer"
                title="Renew this ad for 30 days"
              >
                <RotateCcw className="w-3 h-3 flex-shrink-0" />
                <span>Renew Ad</span>
              </button>
            ) : listing.verificationStatus === 'PENDING' ? (
              userRole === 'ADMIN' ? (
                <button
                  onClick={() => verifyListing(listing.id, 'APPROVED')}
                  className="px-1.5 sm:px-2.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-gradient-to-r from-[#FF6B00] to-[#E05A00] hover:from-[#E05A00] hover:to-[#C94F00] text-white text-[10px] sm:text-xs font-black flex items-center justify-center gap-1 shadow-sm transition-all cursor-pointer"
                  title="Approve item so it goes live for all buyers"
                >
                  <span>Quick Approve</span>
                </button>
              ) : (
                <span className="px-1.5 sm:px-2.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] sm:text-xs font-bold flex items-center justify-center">
                  Under Review
                </span>
              )
            ) : (
              <button
                onClick={() => setShowDeliveryModal(true)}
                className="px-1.5 sm:px-2.5 py-2 rounded-xl bg-[#FF6B00] hover:bg-[#E05A00] text-white text-[10px] sm:text-xs font-bold flex items-center justify-center gap-1 shadow-sm shadow-[#FF6B00]/25 transition-all hover:scale-[1.01] cursor-pointer"
              >
                <Truck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white flex-shrink-0" />
                <span>Deliver</span>
              </button>
            )}

            <Link
              href={`/listings/${listing.id}`}
              className="px-1.5 sm:px-2.5 py-2 rounded-xl bg-[#FAF8F5] dark:bg-[#0F1F3D] hover:bg-[#FFF1E5] dark:hover:bg-[#1F3152] text-[#0F1F3D] dark:text-white border border-[#E8E3DC] dark:border-[#1F3152] hover:border-[#FF6B00]/60 text-[10px] sm:text-xs font-bold flex items-center justify-center gap-0.5 sm:gap-1 transition-all"
            >
              <span>Details</span>
              <ArrowRight className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#FF6B00] flex-shrink-0" />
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
