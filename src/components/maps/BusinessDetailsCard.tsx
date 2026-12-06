'use client';

import React, { useState } from 'react';
import {
  MapPin,
  Navigation,
  Bookmark,
  Share2,
  Phone,
  Globe,
  Clock,
  Star,
  X,
  Check,
  Mountain,
  ChevronRight,
  Car,
  Accessibility,
} from 'lucide-react';
import type { OlaPlaceItem } from '@/lib/server/olaMaps/placesService';

interface BusinessDetailsCardProps {
  place: OlaPlaceItem;
  elevationMeters?: number | null;
  alternatives?: OlaPlaceItem[];
  isSaved?: boolean;
  onClose: () => void;
  onGetDirections: (place: OlaPlaceItem) => void;
  onSavePlace: (place: OlaPlaceItem, label: 'Home' | 'Work' | 'Favourite' | 'Custom') => void;
  onSelectAlternative: (place: OlaPlaceItem) => void;
}

function formatDistance(meters?: number): string | null {
  if (meters === undefined || Number.isNaN(meters)) return null;
  if (meters < 1000) return `${Math.round(meters)} m away`;
  return `${(meters / 1000).toFixed(1)} km away`;
}

function formatApproxDriveEta(meters?: number): string | null {
  if (meters === undefined || Number.isNaN(meters)) return null;
  const mins = Math.max(1, Math.round((meters / 1000 / 28) * 60));
  return `~${mins} min drive`;
}

export default function BusinessDetailsCard({
  place,
  elevationMeters,
  alternatives = [],
  isSaved = false,
  onClose,
  onGetDirections,
  onSavePlace,
  onSelectAlternative,
}: BusinessDetailsCardProps) {
  const [showSaveOptions, setShowSaveOptions] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const distLabel = formatDistance(place.distanceMeters);
  const etaLabel = formatApproxDriveEta(place.distanceMeters);

  const handleShare = async () => {
    const shareText = `${place.name}${place.address ? ` — ${place.address}` : ''}`;
    const url =
      typeof window !== 'undefined' && place.lat !== undefined && place.lng !== undefined
        ? `${window.location.origin}/maps?lat=${place.lat}&lng=${place.lng}&name=${encodeURIComponent(place.name)}`
        : '';

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: place.name, text: shareText, url });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(`${shareText} ${url}`.trim());
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2500);
      } catch {}
    }
  };

  return (
    <div className="bg-[#0e0e14]/95 backdrop-blur-2xl border border-indigo-500/35 rounded-3xl shadow-2xl overflow-hidden text-white flex flex-col max-h-[68vh] sm:max-h-[75vh]">
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-zinc-800/80 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-sky-300 border border-indigo-500/30">
              {place.primaryCategory}
            </span>
            {place.openingHours?.openNow !== undefined && (
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  place.openingHours.openNow
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {place.openingHours.openNow ? 'Open Now' : 'Closed'}
              </span>
            )}
            {place.rating !== undefined && (
              <span className="text-[11px] font-bold text-sky-400 flex items-center gap-0.5">
                <Star className="w-3.5 h-3.5 fill-sky-400" />
                {place.rating}
                {place.userRatingsTotal !== undefined ? (
                  <span className="text-zinc-400 font-normal ml-0.5">({place.userRatingsTotal})</span>
                ) : null}
              </span>
            )}
          </div>

          <h3 className="text-base sm:text-lg font-black text-white mt-1.5 leading-snug">
            {place.name}
          </h3>

          {(distLabel || etaLabel) && (
            <p className="text-xs text-emerald-400 font-bold mt-0.5 flex items-center gap-2">
              {distLabel && <span>{distLabel}</span>}
              {distLabel && etaLabel && <span className="text-zinc-600">&bull;</span>}
              {etaLabel && <span className="text-sky-300">{etaLabel}</span>}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white shrink-0 cursor-pointer"
          aria-label="Close place details"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
        {/* Photos gallery (only rendered if API provides real photos) */}
        {place.photos && place.photos.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {place.photos.map((photoUrl, idx) => (
              <img
                key={idx}
                src={photoUrl}
                alt={`${place.name} photo ${idx + 1}`}
                className="w-40 h-28 object-cover rounded-2xl border border-zinc-800 shrink-0"
              />
            ))}
          </div>
        )}

        {/* Prominent Actions Row */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onGetDirections(place)}
            className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 via-sky-600 to-teal-600 hover:from-indigo-500 hover:to-teal-400 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/20 cursor-pointer"
          >
            <Navigation className="w-4 h-4" />
            <span>Get Directions</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSaveOptions(!showSaveOptions)}
            className={`py-2.5 px-3.5 rounded-xl font-bold text-xs flex items-center gap-1.5 border cursor-pointer transition-colors ${
              isSaved
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-emerald-400' : ''}`} />
            <span>{isSaved ? 'Saved' : 'Save Place'}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="py-2.5 px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            {copiedShare ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
            <span>{copiedShare ? 'Copied' : 'Share'}</span>
          </button>
        </div>

        {/* Save As Category Selector */}
        {showSaveOptions && (
          <div className="p-3 rounded-2xl bg-zinc-900/90 border border-indigo-500/30 space-y-2">
            <span className="text-[11px] font-bold text-sky-300 block">Save location as:</span>
            <div className="grid grid-cols-4 gap-1.5">
              {(['Home', 'Work', 'Favourite', 'Custom'] as const).map(lbl => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => {
                    onSavePlace(place, lbl);
                    setShowSaveOptions(false);
                  }}
                  className="py-1.5 px-2 rounded-xl bg-zinc-800 hover:bg-indigo-600 hover:text-white text-[11px] font-bold transition-colors cursor-pointer"
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* API-Provided Details List (Missing fields are intentionally hidden) */}
        <div className="space-y-2.5 text-xs">
          {place.address && (
            <div className="flex items-start gap-2.5 text-zinc-300">
              <MapPin className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{place.address}</span>
            </div>
          )}

          {place.phone && (
            <div className="flex items-center gap-2.5">
              <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
              <a href={`tel:${place.phone}`} className="text-emerald-300 hover:underline font-bold">
                {place.phone}
              </a>
            </div>
          )}

          {place.website && (
            <div className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 text-blue-400 shrink-0" />
              <a
                href={place.website.startsWith('http') ? place.website : `https://${place.website}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-300 hover:underline truncate"
              >
                {place.website}
              </a>
            </div>
          )}

          {place.openingHours?.weekdayText && place.openingHours.weekdayText.length > 0 && (
            <div className="flex items-start gap-2.5 text-zinc-300">
              <Clock className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-[11px]">
                {place.openingHours.weekdayText.slice(0, 7).map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            </div>
          )}

          {elevationMeters !== undefined && elevationMeters !== null && (
            <div className="flex items-center gap-2.5 text-zinc-300">
              <Mountain className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Elevation: <strong className="text-white">{elevationMeters} m</strong> above sea level</span>
            </div>
          )}

          {(place.parkingAvailable || place.wheelchairAccessible) && (
            <div className="flex items-center gap-2 flex-wrap pt-1">
              {place.parkingAvailable && (
                <span className="text-[10px] px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-200 flex items-center gap-1">
                  <Car className="w-3 h-3 text-emerald-400" /> Parking Available
                </span>
              )}
              {place.wheelchairAccessible && (
                <span className="text-[10px] px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-200 flex items-center gap-1">
                  <Accessibility className="w-3 h-3 text-blue-400" /> Wheelchair Accessible
                </span>
              )}
            </div>
          )}
        </div>

        {/* Reviews (only rendered if API provides real reviews) */}
        {place.reviews && place.reviews.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-zinc-800">
            <h4 className="text-xs font-black text-zinc-300 uppercase tracking-wider">Reviews</h4>
            <div className="space-y-2">
              {place.reviews.slice(0, 3).map((rev, idx) => (
                <div key={idx} className="p-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800 text-[11px] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{rev.authorName}</span>
                    {rev.rating > 0 && (
                      <span className="text-sky-400 font-bold">{rev.rating} ★</span>
                    )}
                  </div>
                  {rev.text && <p className="text-zinc-300">{rev.text}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Nearby Alternatives */}
        {alternatives.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-zinc-800">
            <h4 className="text-xs font-black text-zinc-400 uppercase tracking-wider">
              Nearby Alternatives
            </h4>
            <div className="space-y-1.5">
              {alternatives.slice(0, 3).map(alt => (
                <button
                  key={alt.placeId}
                  type="button"
                  onClick={() => onSelectAlternative(alt)}
                  className="w-full p-2.5 rounded-xl bg-zinc-900/70 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{alt.name}</p>
                    <span className="text-[10px] text-zinc-400 truncate block">
                      {alt.primaryCategory}
                      {alt.distanceMeters !== undefined ? ` • ${(alt.distanceMeters / 1000).toFixed(1)} km` : ''}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
