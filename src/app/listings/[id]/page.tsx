'use client';

import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Heart,
  Share2,
  ShieldCheck,
  MapPin,
  Truck,
  MessageSquare,
  CheckCircle2,
  ChevronRight,
  ArrowLeft,
  Calendar,
  Eye,
  Info,
  Package,
  AlertTriangle,
  RotateCcw,
  Clock,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import RequestDeliveryModal from '@/components/marketplace/RequestDeliveryModal';
import NegotiationChatModal from '@/components/marketplace/NegotiationChatModal';

export default function ListingDetailPage() {
  const params = useParams();
  const router = useRouter();
  const listingId = params?.id as string;

  const { listings, toggleFavorite, isFavorite, showToast, renewListing, userRole, currentUser, verifyListing, syncFromServer } = usePortex();
  const listing = listings.find(l => l.id === listingId) || null;
  const isApproved = (listing?.verificationStatus || 'APPROVED') === 'APPROVED';
  const isPending = listing?.verificationStatus === 'PENDING';
  const isRejected = listing?.verificationStatus === 'REJECTED';

  const [selectedImage, setSelectedImage] = useState(0);
  const [showNegotiation, setShowNegotiation] = useState(false);
  const [deliveryModalMode, setDeliveryModalMode] = useState<'PORTER_DELIVERY' | 'SELF_PICKUP' | null>(null);
  const [negotiatedCheckout, setNegotiatedCheckout] = useState<{ offerPrice: number; codOnly: boolean } | null>(null);

  React.useEffect(() => {
    if (!listings.some(l => l.id === listingId)) {
      void syncFromServer();
    }
  }, [listingId, listings, syncFromServer]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('checkout') === 'cod') {
      const modeParam = sp.get('mode') === 'SELF_PICKUP' ? 'SELF_PICKUP' : 'PORTER_DELIVERY';
      const priceParam = Number(sp.get('offerPrice'));
      setNegotiatedCheckout({
        offerPrice: Number.isFinite(priceParam) && priceParam > 0 ? priceParam : 0,
        codOnly: true,
      });
      setDeliveryModalMode(modeParam);
    }
  }, []);

  if (!listing) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Listing not found or awaiting Admin approval</h2>
        <p className="text-xs text-slate-500">This item may still be under review or has been removed from TradeSquare.</p>
        <Link href="/marketplace" className="inline-block px-4 py-2 rounded-xl bg-[#FF9800] text-[#0B1424] text-xs font-bold">
          Back to TradeSquare
        </Link>
      </div>
    );
  }

  const favorite = isFavorite(listing.id);

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: listing.title,
          text: `Check out ${listing.title} on PORTEX Marketplace for ₹${listing.price.toLocaleString('en-IN')}`,
          url: window.location.href,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      showToast('Listing URL copied to clipboard!');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Breadcrumb & Navigation */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <div className="flex items-center gap-1.5 truncate">
          <Link href="/" className="hover:text-blue-600 transition-colors">Home</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <Link href="/marketplace" className="hover:text-blue-600 transition-colors">Marketplace</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="capitalize">{listing.category}</span>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{listing.title}</span>
        </div>

        <button
          onClick={() => router.back()}
          className="flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-900 dark:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back
        </button>
      </div>

      {/* Admin Action Review Bar (when logged in as Admin and listing is pending) */}
      {userRole === 'ADMIN' && isPending && (
        <div className="p-4 sm:p-5 bg-gradient-to-r from-[#0B1424] via-zinc-900 to-[#0B1424] border-2 border-[#FF9800]/40 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl shadow-[#FF9800]/30 animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-[#FF9800] text-[#0B1424] rounded-2xl flex-shrink-0 shadow-lg">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-[#FF9800] text-[#0B1424] text-[10px] font-black uppercase tracking-wider">
                  Admin Verification Desk
                </span>
                <span className="text-xs text-[#FFB52E] font-bold">
                  Status: PENDING REVIEW
                </span>
              </div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                This item is awaiting your Admin approval to go live to buyers
              </h3>
              <p className="text-xs text-[#FFB52E]/80">
                Verify product authenticity, photos, weight ({listing.weightKg} kg), and approve to make it live in the marketplace.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0 self-stretch sm:self-auto">
            <button
              onClick={() => {
                verifyListing(listing.id, 'APPROVED');
                showToast(`Listing "${listing.title}" approved & published live!`);
              }}
              className="flex-1 sm:flex-none px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl shadow-md flex items-center justify-center gap-1.5 transition-transform hover:scale-105 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Approve &amp; Publish Live</span>
            </button>
            <button
              onClick={() => {
                verifyListing(listing.id, 'REJECTED');
                showToast(`Listing "${listing.title}" rejected.`);
              }}
              className="px-3 py-2.5 bg-rose-600/80 hover:bg-rose-600 text-white font-black text-xs rounded-xl transition-colors cursor-pointer"
            >
              Reject
            </button>
          </div>
        </div>
      )}

      {/* Buyer Pending Approval Warning (Non-Admin View) */}
      {!isApproved && userRole !== 'ADMIN' && (
        <div className="p-4 sm:p-5 bg-[#FF9800]/10 border-2 border-[#FF9800]/40 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg shadow-[#FF9800]/5 animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-[#FF9800] text-[#0B1424] rounded-2xl flex-shrink-0 font-black">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-[#FF9800] text-[#0B1424] text-[10px] font-black uppercase tracking-wider">
                  Pending Admin Verification
                </span>
                <span className="text-xs text-[#F57C00] dark:text-[#FF9800] font-bold">
                  Not Live to Buyers
                </span>
              </div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                {currentUser.id === listing.sellerId
                  ? 'Your listing has been submitted and is currently in the Admin verification queue'
                  : 'This listing is pending Admin review and is not yet open for buyer purchase'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Portex Admin will review and approve this advertisement shortly. Once accepted, courier booking and price offers will be activated.
              </p>
            </div>
          </div>

              {/* Non-admin sellers must wait for Admin KYC/listing review (no client Quick-Approve bypass) */}
        </div>
      )}

      {/* Product Sold & Closed Notice */}
      {listing.status === 'SOLD' && (
        <div className="p-4 sm:p-5 bg-gradient-to-r from-[#0B1424] to-[#17263B] border-2 border-[#FF9800]/40 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl shadow-[#FF9800]/5 animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-[#FF9800] text-[#0B1424] rounded-2xl flex-shrink-0 font-black">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-[#FF9800] text-[#0B1424] text-[10px] font-black uppercase tracking-wider">
                  Item Sold &bull; Closed
                </span>
                <span className="text-xs text-[#F57C00] dark:text-[#FF9800] font-bold">
                  Purchase Completed
                </span>
              </div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                Negotiation Completed &bull; Product Has Been Purchased
              </h3>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                This item has been successfully bought and dispatched via Porter logistics. It is no longer open for buyer checkout.
              </p>
            </div>
          </div>
          <Link
            href="/marketplace"
            className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-slate-900 dark:text-white font-bold text-xs border border-slate-200 dark:border-zinc-700 flex items-center gap-1.5 transition-colors"
          >
            <span>Browse Available Items</span>
          </Link>
        </div>
      )}

      {/* OLX-Style Inactive / Expired Notice Banner */}
      {listing.status === 'EXPIRED' && (
        <div className="p-4 sm:p-5 bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-400 dark:border-rose-800 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-rose-600 text-white rounded-2xl flex-shrink-0 shadow-md">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black uppercase tracking-wider">
                  OLX Ad Inactive
                </span>
                <span className="text-xs text-rose-600 dark:text-rose-400 font-bold">
                  Expired &bull; Chats will auto-delete in 8 days
                </span>
              </div>
              <h3 className="text-sm font-black text-rose-950 dark:text-rose-100 mt-0.5">
                This listing has expired and is hidden from public buyer search
              </h3>
              <p className="text-xs text-rose-700 dark:text-rose-300">
                You can renew this advertisement anytime to reactivate it for another 30 days and keep ongoing buyer conversations open.
              </p>
            </div>
          </div>

          <button
            onClick={() => renewListing(listing.id)}
            className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-2xl shadow-md flex items-center gap-2 flex-shrink-0 transition-transform hover:scale-105 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Renew Ad (30 Days)</span>
          </button>
        </div>
      )}

      {/* Main 2-Column Product Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Photos Gallery (7 Cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative aspect-[4/3] rounded-3xl overflow-hidden bg-white dark:bg-[#101D32] border border-slate-200 dark:border-slate-800 shadow-lg">
            <img
              src={listing.images[selectedImage] || listing.images[0]}
              alt={listing.title}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1589384267710-7a170981ca78?auto=format&fit=crop&w=1000&q=80';
              }}
              className="w-full h-full object-cover"
            />

            {/* Condition pill */}
            <div className="absolute top-4 left-4 bg-slate-950/80 backdrop-blur-md px-3 py-1 rounded-full text-xs font-bold text-blue-400 border border-slate-200 dark:border-slate-700">
              {listing.condition.replace(/_/g, ' ')}
            </div>

            {/* Favorite & Share buttons */}
            <div className="absolute top-4 right-4 flex items-center gap-2">
              <button
                onClick={handleShare}
                className="p-2.5 rounded-full bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:scale-110 transition-all shadow-md"
                title="Share Listing"
              >
                <Share2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => toggleFavorite(listing.id)}
                className={`p-2.5 rounded-full backdrop-blur-md transition-all shadow-md ${
                  favorite
                    ? 'bg-rose-500 text-white'
                    : 'bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:text-rose-500'
                }`}
                title="Save"
              >
                <Heart className={`w-4 h-4 ${favorite ? 'fill-current' : ''}`} />
              </button>
            </div>
          </div>

          {/* Thumbnails list */}
          {listing.images.length > 1 && (
            <div className="flex gap-3 overflow-x-auto pb-2">
              {listing.images.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedImage(idx)}
                  className={`w-20 h-16 rounded-xl overflow-hidden border-2 flex-shrink-0 transition-all ${
                    selectedImage === idx
                      ? 'border-[#FF9800] scale-105 shadow-md'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={img}
                    alt="thumb"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1589384267710-7a170981ca78?auto=format&fit=crop&w=400&q=80';
                    }}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {/* Description Section */}
          <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Seller Description &amp; Condition Details
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {listing.description}
            </p>

            {/* Technical Specs & Logistics Matrix */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase">Package Weight</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">{listing.weightKg} kg</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase">Dimensions</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">{listing.dimensions}</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase">Posted On</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">{listing.createdAt}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Pricing, Delivery & Seller (5 Cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Price & Primary Action Card */}
          <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-md space-y-5">
            <div>
              <span className="text-xs text-slate-500 font-medium">Asking Price</span>
              <div className="flex items-baseline gap-3 mt-1">
                <span className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
                  ₹{listing.price.toLocaleString('en-IN')}
                </span>
                {listing.originalPrice && (
                  <span className="text-sm text-slate-500 dark:text-slate-400 line-through">
                    ₹{listing.originalPrice.toLocaleString('en-IN')}
                  </span>
                )}
              </div>
            </div>

            <h1 className="text-lg font-bold text-slate-900 dark:text-white leading-snug">
              {listing.title}
            </h1>

            {/* Location & Escrow Badge */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                <MapPin className="w-4 h-4 text-blue-500 flex-shrink-0" />
                <span>{listing.location.address}, {listing.location.city}</span>
              </div>

              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>100% Escrow Protection: Funds held securely until delivered</span>
              </div>
            </div>

            {/* Dual CTAs: Request Porter Delivery & Make Offer */}
            <div className="space-y-2.5 pt-2">
              {listing.status === 'SOLD' ? (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-[#FF9800]/30 text-center space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FF9800]/10 text-[#F57C00] dark:text-[#FF9800] font-bold text-xs border border-[#FF9800]/20">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Deal Closed &bull; Product Sold Out
                  </span>
                  <p className="text-[11px] text-slate-600 dark:text-zinc-400">
                    Negotiation finalized and courier dispatched. This listing is no longer available.
                  </p>
                </div>
              ) : isApproved ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      onClick={() => setDeliveryModalMode('SELF_PICKUP')}
                      className="w-full py-3.5 px-4 bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-900 dark:text-white font-bold text-xs rounded-2xl border border-slate-200 dark:border-zinc-700 flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <Package className="w-4 h-4 text-[#F57C00] dark:text-[#FF9800]" />
                      <span>Self Pickup (Collect Myself)</span>
                    </button>

                    <button
                      onClick={() => setDeliveryModalMode('PORTER_DELIVERY')}
                      className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs rounded-2xl shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 transition-all hover:scale-[1.01] cursor-pointer"
                    >
                      <Truck className="w-4 h-4" />
                      <span>Porter Home Delivery</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowNegotiation(true)}
                    className="w-full py-3 px-4 rounded-2xl bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-md shadow-[#FF9800]/20 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Negotiate / Chat Seller</span>
                  </button>
                </>
              ) : (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-[#FF9800]/30 text-center space-y-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FF9800]/10 text-[#F57C00] dark:text-[#FF9800] font-bold text-xs border border-[#FF9800]/20">
                    <Clock className="w-3.5 h-3.5" />
                    Purchases Locked &bull; Awaiting Admin Approval
                  </span>
                  <p className="text-[11px] text-slate-600 dark:text-zinc-400">
                    This item is not yet live. Buyers will be able to make offers and book Porter courier once verified by Admin.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Integrated Porter Shipping Rate Preview */}
          <div className="p-5 bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-3xl border border-slate-200 dark:border-slate-800 shadow-md space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-teal-600 dark:text-emerald-400 flex items-center justify-center">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold">Hyperlocal Delivery Estimation</h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Pickup: {listing.location.address}</p>
                </div>
              </div>
              <span className="text-xs font-bold text-teal-600 dark:text-emerald-400">~24 mins ETA</span>
            </div>

            <div className="p-3 bg-slate-100/60 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/60 text-xs flex items-center justify-between">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Recommended Vehicle</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {listing.weightKg <= 20 ? '2-Wheeler Express' : 'Tata Ace Mini Truck'}
                </span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Estimated Shipping</span>
                <span className="font-black text-teal-600 dark:text-emerald-400 text-sm">₹280 – ₹390</span>
              </div>
            </div>
          </div>

          {/* Seller Trust Profile Card */}
          <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center gap-3">
              <img
                src={listing.sellerAvatar}
                alt={listing.sellerName}
                className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                    {listing.sellerName}
                  </h4>
                  {listing.sellerIsVerified && (
                    <span title="Portex Verified Identity">
                      <ShieldCheck className="w-4 h-4 text-blue-500" />
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  ⭐ {listing.sellerRating} rating &bull; 99% response rate
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 text-center text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Member Since</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">2023</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Avg Response</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">&lt; 15 mins</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modals */}
      {deliveryModalMode && (
        <RequestDeliveryModal
          listing={listing}
          offerPrice={negotiatedCheckout?.offerPrice || undefined}
          codOnly={Boolean(negotiatedCheckout?.codOnly)}
          initialMode={deliveryModalMode}
          onClose={() => {
            setDeliveryModalMode(null);
            setNegotiatedCheckout(null);
          }}
        />
      )}
      <NegotiationChatModal
        open={showNegotiation}
        onClose={() => setShowNegotiation(false)}
        listing={{
          id: listing.id,
          title: listing.title,
          price: listing.price,
          image: listing.images?.[0],
          sellerId: listing.sellerId,
          sellerName: listing.sellerName,
          sellerAvatar: listing.sellerAvatar,
        }}
        onProceedToCheckout={({ acceptedPrice, fulfillmentMode, codOnly }) => {
          setShowNegotiation(false);
          setNegotiatedCheckout({ offerPrice: acceptedPrice, codOnly });
          setDeliveryModalMode(fulfillmentMode);
        }}
      />
    </div>
  );
}
