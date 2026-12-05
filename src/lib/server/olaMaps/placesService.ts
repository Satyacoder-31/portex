import { olaFetch, haversineMeters } from '@/lib/server/olaMapsClient';

export interface OlaPlaceItem {
  placeId: string;
  name: string;
  address: string;
  secondaryText?: string;
  lat?: number;
  lng?: number;
  distanceMeters?: number;
  types: string[];
  primaryCategory: string;
  phone?: string;
  website?: string;
  rating?: number;
  userRatingsTotal?: number;
  openingHours?: {
    openNow?: boolean;
    weekdayText?: string[];
  };
  photos?: string[];
  amenities?: string[];
  priceLevel?: string;
  parkingAvailable?: boolean;
  wheelchairAccessible?: boolean;
  reviews?: Array<{
    authorName: string;
    rating: number;
    text: string;
    relativeTime?: string;
  }>;
  source: 'OLA_MAPS';
}

function cleanStr(val: any): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed === 'NA' || trimmed === 'null' || trimmed === 'undefined') return undefined;
  return trimmed;
}

function formatCategoryLabel(types: string[] = []): string {
  const first = types[0];
  if (!first) return 'Place';
  return first
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

function normalizeReviews(rawReviews: any): OlaPlaceItem['reviews'] {
  if (!Array.isArray(rawReviews)) return undefined;
  const filtered = rawReviews
    .filter(r => cleanStr(r?.text) || (typeof r?.rating === 'number' && r.rating > 0))
    .map(r => ({
      authorName: cleanStr(r.author_name) || 'Visitor',
      rating: Number(r.rating) || 0,
      text: cleanStr(r.text) || '',
      relativeTime: cleanStr(r.relative_time_description),
    }));
  return filtered.length > 0 ? filtered : undefined;
}

function normalizePhotos(rawPhotos: any): string[] | undefined {
  if (!Array.isArray(rawPhotos)) return undefined;
  const urls = rawPhotos
    .map((p: any) => (typeof p === 'string' ? p : cleanStr(p?.photo_url || p?.url)))
    .filter((u): u is string => Boolean(u));
  return urls.length > 0 ? urls : undefined;
}

function normalizePrediction(p: any, originLat?: number, originLng?: number): OlaPlaceItem {
  const name =
    cleanStr(p?.name) ||
    cleanStr(p?.structured_formatting?.main_text) ||
    cleanStr(p?.description?.split(',')[0]) ||
    'Location';
  const address =
    cleanStr(p?.formatted_address) ||
    cleanStr(p?.description) ||
    cleanStr(p?.structured_formatting?.secondary_text) ||
    cleanStr(p?.vicinity) ||
    '';

  const lat = p?.geometry?.location?.lat !== undefined ? Number(p.geometry.location.lat) : undefined;
  const lng = p?.geometry?.location?.lng !== undefined ? Number(p.geometry.location.lng) : undefined;

  let distanceMeters =
    typeof p?.distance_meters === 'number' && p.distance_meters >= 0 ? p.distance_meters : undefined;
  if (
    distanceMeters === undefined &&
    lat !== undefined &&
    lng !== undefined &&
    originLat !== undefined &&
    originLng !== undefined
  ) {
    distanceMeters = haversineMeters(originLng, originLat, lng, lat);
  }

  const rawRating = Number(p?.rating);
  const rawTotal = Number(p?.user_ratings_total);
  const types = Array.isArray(p?.types) ? p.types : [];

  const weekdayText = Array.isArray(p?.opening_hours?.weekday_text)
    ? p.opening_hours.weekday_text.filter((t: any) => cleanStr(t))
    : undefined;

  return {
    placeId: p?.place_id || `ola-${p?.reference || Math.random().toString(36).slice(2)}`,
    name,
    address,
    secondaryText: cleanStr(p?.structured_formatting?.secondary_text),
    lat,
    lng,
    distanceMeters,
    types,
    primaryCategory: formatCategoryLabel(types),
    phone: cleanStr(p?.formatted_phone_number) || cleanStr(p?.international_phone_number),
    website: cleanStr(p?.website),
    rating: !Number.isNaN(rawRating) && rawRating > 0 ? Number(rawRating.toFixed(1)) : undefined,
    userRatingsTotal: !Number.isNaN(rawTotal) && rawTotal > 0 ? rawTotal : undefined,
    openingHours:
      weekdayText?.length || typeof p?.opening_hours?.open_now === 'boolean'
        ? {
            openNow: p?.opening_hours?.open_now,
            weekdayText: weekdayText?.length ? weekdayText : undefined,
          }
        : undefined,
    photos: normalizePhotos(p?.photos),
    amenities:
      Array.isArray(p?.amenities_available) && p.amenities_available.length > 0
        ? p.amenities_available
        : Array.isArray(p?.amenities) && p.amenities.length > 0
        ? p.amenities
        : undefined,
    priceLevel: cleanStr(p?.price_level) && p.price_level !== '-1' ? String(p.price_level) : undefined,
    parkingAvailable: p?.parking_available === true ? true : undefined,
    wheelchairAccessible: p?.wheelchair_accessibility === true ? true : undefined,
    reviews: normalizeReviews(p?.reviews),
    source: 'OLA_MAPS',
  };
}

export async function autocompletePlaces(params: {
  input: string;
  lat?: number;
  lng?: number;
  radius?: number;
}): Promise<{ ok: boolean; predictions: OlaPlaceItem[]; error?: string }> {
  const { input, lat, lng, radius = 25000 } = params;
  if (!input || input.trim().length < 2) {
    return { ok: true, predictions: [] };
  }

  let qs = `/places/v1/autocomplete?input=${encodeURIComponent(input.trim())}`;
  if (lat !== undefined && lng !== undefined && !Number.isNaN(lat) && !Number.isNaN(lng)) {
    qs += `&location=${lat},${lng}&radius=${radius}`;
  }

  const res = await olaFetch<any>(qs, { cacheTtlMs: 60_000 });
  if (!res.ok) {
    return { ok: false, predictions: [], error: res.error };
  }

  const rawList = Array.isArray(res.data?.predictions) ? res.data.predictions : [];
  const predictions = rawList.map((p: any) => normalizePrediction(p, lat, lng));
  return { ok: true, predictions };
}

export async function getPlaceDetails(placeId: string): Promise<{
  ok: boolean;
  place: OlaPlaceItem | null;
  error?: string;
}> {
  if (!placeId) return { ok: false, place: null, error: 'place_id is required' };

  const res = await olaFetch<any>(
    `/places/v1/details/advanced?place_id=${encodeURIComponent(placeId)}`,
    { cacheTtlMs: 300_000 }
  );
  if (!res.ok || !res.data?.result) {
    return { ok: false, place: null, error: res.error || 'Place details not found' };
  }

  const place = normalizePrediction(res.data.result);
  return { ok: true, place };
}

export async function nearbyPlaces(params: {
  lat: number;
  lng: number;
  types?: string;
  radius?: number;
  limit?: number;
}): Promise<{ ok: boolean; places: OlaPlaceItem[]; error?: string }> {
  const { lat, lng, types = '', radius = 5000, limit = 16 } = params;
  let qs = `/places/v1/nearbysearch/advanced?layers=venue&location=${lat},${lng}&radius=${radius}`;
  if (types && types !== 'all' && types !== 'explore') {
    qs += `&types=${encodeURIComponent(types)}`;
  }

  const res = await olaFetch<any>(qs, { cacheTtlMs: 120_000 });
  if (!res.ok) {
    return { ok: false, places: [], error: res.error };
  }

  const rawPredictions = Array.isArray(res.data?.predictions) ? res.data.predictions.slice(0, limit) : [];

  // NearbySearch predictions do not carry geometry coordinates natively, so hydrate lat/lng via cached Details
  const hydrated = await Promise.all(
    rawPredictions.map(async (raw: any) => {
      const base = normalizePrediction(raw, lat, lng);
      if (base.lat !== undefined && base.lng !== undefined) return base;
      if (!base.placeId) return base;

      const det = await getPlaceDetails(base.placeId);
      if (det.ok && det.place) {
        return {
          ...base,
          lat: det.place.lat,
          lng: det.place.lng,
          phone: base.phone || det.place.phone,
          website: base.website || det.place.website,
          openingHours: base.openingHours || det.place.openingHours,
          photos: base.photos || det.place.photos,
          rating: base.rating || det.place.rating,
          reviews: base.reviews || det.place.reviews,
          amenities: base.amenities || det.place.amenities,
          distanceMeters:
            base.distanceMeters ??
            (det.place.lat !== undefined && det.place.lng !== undefined
              ? haversineMeters(lng, lat, det.place.lng, det.place.lat)
              : undefined),
        };
      }
      return base;
    })
  );

  // Only include places with real coordinates or metadata sorted by distance
  const sorted = hydrated
    .filter(p => p.lat !== undefined && p.lng !== undefined)
    .sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));

  return { ok: true, places: sorted };
}

export async function textSearchPlaces(params: {
  input: string;
  lat?: number;
  lng?: number;
  radius?: number;
}): Promise<{ ok: boolean; places: OlaPlaceItem[]; error?: string }> {
  const { input, lat, lng, radius = 15000 } = params;
  if (!input || !input.trim()) return { ok: true, places: [] };

  let qs = `/places/v1/textsearch?input=${encodeURIComponent(input.trim())}`;
  if (lat !== undefined && lng !== undefined && !Number.isNaN(lat) && !Number.isNaN(lng)) {
    qs += `&location=${lat},${lng}&radius=${radius}`;
  }

  const res = await olaFetch<any>(qs, { cacheTtlMs: 120_000 });
  if (!res.ok) {
    return { ok: false, places: [], error: res.error };
  }

  const rawList = Array.isArray(res.data?.predictions)
    ? res.data.predictions
    : Array.isArray(res.data?.results)
    ? res.data.results
    : [];

  const places = rawList
    .map((p: any) => normalizePrediction(p, lat, lng))
    .sort((a: OlaPlaceItem, b: OlaPlaceItem) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));

  return { ok: true, places };
}
