import { olaFetch } from '@/lib/server/olaMapsClient';

export interface GeocodedResult {
  formattedAddress: string;
  name?: string;
  lat: number;
  lng: number;
  placeId?: string;
  types?: string[];
  city?: string;
  state?: string;
  pincode?: string;
}

export async function forwardGeocode(params: {
  address: string;
  nearLat?: number;
  nearLng?: number;
  maxDeltaDeg?: number;
}): Promise<{ ok: boolean; results: GeocodedResult[]; error?: string }> {
  const { address, nearLat, nearLng, maxDeltaDeg } = params;
  if (!address || !address.trim()) {
    return { ok: false, results: [], error: 'Address is required' };
  }

  const qs = `/places/v1/geocode?address=${encodeURIComponent(address.trim())}`;
  const res = await olaFetch<any>(qs, { cacheTtlMs: 300_000 });
  if (!res.ok) {
    return { ok: false, results: [], error: res.error };
  }

  const raw = Array.isArray(res.data?.geocodingResults) ? res.data.geocodingResults : [];
  let results: GeocodedResult[] = raw
    .filter((r: any) => r?.geometry?.location?.lat !== undefined && r?.geometry?.location?.lng !== undefined)
    .map((r: any) => {
      const comps = Array.isArray(r.address_components) ? r.address_components : [];
      const findComp = (type: string) =>
        comps.find((c: any) => Array.isArray(c.types) && c.types.includes(type))?.long_name;
      return {
        formattedAddress: r.formatted_address || address,
        name: r.name,
        lat: Number(r.geometry.location.lat),
        lng: Number(r.geometry.location.lng),
        placeId: r.place_id,
        types: r.types,
        city: findComp('locality') || findComp('administrative_area_level_2'),
        state: findComp('administrative_area_level_1'),
        pincode: findComp('postal_code'),
      };
    });

  if (
    nearLat !== undefined &&
    nearLng !== undefined &&
    maxDeltaDeg !== undefined &&
    results.length > 0
  ) {
    const filtered = results.filter(
      r => Math.abs(r.lat - nearLat) <= maxDeltaDeg && Math.abs(r.lng - nearLng) <= maxDeltaDeg
    );
    if (filtered.length > 0) results = filtered;
  }

  return { ok: true, results };
}

export async function reverseGeocode(lat: number, lng: number): Promise<{
  ok: boolean;
  result: GeocodedResult | null;
  error?: string;
}> {
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return { ok: false, result: null, error: 'Valid lat and lng are required' };
  }

  const res = await olaFetch<any>(
    `/places/v1/reverse-geocode?latlng=${lat},${lng}`,
    { cacheTtlMs: 300_000 }
  );

  if (!res.ok) {
    return { ok: false, result: null, error: res.error };
  }

  const first = Array.isArray(res.data?.results) ? res.data.results[0] : null;
  if (!first) {
    return { ok: false, result: null, error: 'No address found for coordinates' };
  }

  const comps = Array.isArray(first.address_components) ? first.address_components : [];
  const findComp = (type: string) =>
    comps.find((c: any) => Array.isArray(c.types) && c.types.includes(type))?.long_name;

  return {
    ok: true,
    result: {
      formattedAddress: first.formatted_address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      name: first.name,
      lat,
      lng,
      placeId: first.place_id,
      types: first.types,
      city: findComp('locality') || findComp('administrative_area_level_2'),
      state: findComp('administrative_area_level_1'),
      pincode: findComp('postal_code'),
    },
  };
}
