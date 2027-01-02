import { NextResponse } from 'next/server';
import { getAuthContext, requireUser } from '@/lib/server/authService';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { PlatformListingRecord } from '@/lib/server/platformTypes';
import { checkVehicleCompatibility, parseDimensionsCm } from '@/lib/server/pricingEngine';
import type { DeliveryVehicleType } from '@/types';

export const dynamic = 'force-dynamic';

function autoVehicleForCargo(weightKg: number, dimensions: string): DeliveryVehicleType {
  const db = readPlatformDb();
  const dims = parseDimensionsCm(dimensions);
  const candidates = [...db.vehicleCategories]
    .filter(v => v.isAvailable)
    .sort((a, b) => a.maxPayloadKg - b.maxPayloadKg);
  const match = candidates.find(v => checkVehicleCompatibility(v, weightKg, dims).isCompatible);
  return match?.type || 'EICHER_14FT';
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get('status');
  const sellerFilter = searchParams.get('sellerId');
  const includeAll = searchParams.get('includeAll') === 'true';

  const auth = await getAuthContext(request);
  const viewer = auth?.user || null;
  const isAdmin = viewer?.role === 'ADMIN';
  const canSeeAll = includeAll && isAdmin;
  const db = await syncPlatformDbFromCloud(canSeeAll);

  let listings = db.listings;

  if (!canSeeAll) {
    listings = listings.filter(l => {
      const isOwner = Boolean(viewer && l.sellerId === viewer.id);
      if (isOwner) return true;
      return (
        l.verificationStatus === 'APPROVED' &&
        (l.status === 'ACTIVE' || l.status === 'RESERVED')
      );
    });
  }

  if (sellerFilter && (isAdmin || viewer?.id === sellerFilter)) {
    listings = listings.filter(l => l.sellerId === sellerFilter);
  }

  if (statusFilter) {
    listings = listings.filter(l => l.status === statusFilter);
  }

  const visibleListings = listings.map(l => {
    const isPrivileged = isAdmin || Boolean(viewer && l.sellerId === viewer.id);
    if (isPrivileged) return l;
    return {
      ...l,
      sellerPhone: '',
    };
  });

  return NextResponse.json({
    success: true,
    total: visibleListings.length,
    listings: visibleListings,
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const dbSnap = await syncPlatformDbFromCloud();
    const body = await request.json();
    const title = String(body.title || '').trim();
    const price = Number(body.price);
    if (!title || !Number.isFinite(price) || price <= 0) {
      return NextResponse.json(
        { success: false, error: 'Product title and valid asking price are required.' },
        { status: 400 }
      );
    }

    const weightKg = Math.max(0.5, Number(body.weightKg) || 5);
    const nowIso = new Date().toISOString();
    const isAdmin = auth.user.role === 'ADMIN';
    const isDraft = body.status === 'DRAFT';

    const sellerRec = dbSnap.sellers.find(s => s.userId === auth.user.id);
    const isApprovedSeller = Boolean(sellerRec && sellerRec.kycStatus === 'APPROVED');

    if (!isAdmin && !isDraft && !isApprovedSeller) {
      const statusMsg = sellerRec ? sellerRec.kycStatus : 'NOT_SUBMITTED';
      return NextResponse.json(
        {
          success: false,
          error: `Seller verification status is ${statusMsg}. Only Admin-approved sellers can publish listings publicly.`,
        },
        { status: 403 }
      );
    }

    const canGoLiveDirectly = isAdmin || isApprovedSeller;

    const rawId = typeof body.id === 'string' ? body.id.trim() : '';
    const listing: PlatformListingRecord = {
      id: rawId || `lst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      description: String(body.description || '').trim(),
      price,
      originalPrice: body.originalPrice ? Number(body.originalPrice) : undefined,
      condition: body.condition || 'LIKE_NEW',
      category: String(body.category || 'electronics'),
      subCategory: body.subCategory ? String(body.subCategory) : undefined,
      images:
        Array.isArray(body.images) && body.images.length > 0
          ? body.images
          : ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80'],
      sellerId: auth.user.id,
      sellerName: auth.user.fullName,
      sellerAvatar: sellerRec?.profilePhotoUrl || sellerRec?.shopLogoUrl || auth.user.avatarUrl,
      sellerRating: 4.9,
      sellerIsVerified: auth.user.isVerified || isApprovedSeller,
      sellerPhone: sellerRec?.contactPhone || auth.user.phone,
      location: body.location || {
        address: 'Gomti Nagar, Lucknow, UP',
        city: auth.user.city || 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '226010',
        lat: 26.8467,
        lng: 80.9462,
      },
      weightKg,
      dimensions: String(body.dimensions || '40 x 30 x 20 cm'),
      eligibleForDelivery: body.eligibleForDelivery !== false,
      recommendedVehicle:
        body.recommendedVehicle ||
        autoVehicleForCargo(weightKg, String(body.dimensions || '40 x 30 x 20 cm')),
      status: isDraft ? 'DRAFT' : canGoLiveDirectly ? 'ACTIVE' : 'PENDING_APPROVAL',
      verificationStatus: canGoLiveDirectly ? 'APPROVED' : 'PENDING',
      isFeatured: false,
      views: 0,
      likes: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    let persistedListing = listing;
    let isNewListing = false;
    let shouldFlush = true;

    mutatePlatformDb(db => {
      const idx = db.listings.findIndex(x => x.id === listing.id);
      if (idx >= 0) {
        const existing = db.listings[idx];
        if (existing.sellerId === auth.user.id || isAdmin) {
          db.listings[idx] = {
            ...listing,
            createdAt: existing.createdAt || listing.createdAt,
            views: existing.views ?? listing.views,
            likes: existing.likes ?? listing.likes,
          };
          persistedListing = db.listings[idx];
        } else {
          persistedListing = existing;
          shouldFlush = false;
        }
        return;
      }

      // Guard against accidental back-to-back duplicate submissions when no distinct ID was supplied
      if (!rawId) {
        const nowMs = Date.parse(nowIso);
        const imagesSig = JSON.stringify(listing.images);
        const recentDuplicate = db.listings.find(x => {
          if (x.sellerId !== listing.sellerId) return false;
          if (String(x.title || '').trim() !== listing.title) return false;
          if (Number(x.price) !== listing.price) return false;
          if (x.category !== listing.category) return false;
          if (String(x.description || '').trim() !== listing.description) return false;
          if (JSON.stringify(x.images || []) !== imagesSig) return false;
          const createdMs = Date.parse(x.createdAt || '');
          return Number.isFinite(createdMs) && Math.abs(nowMs - createdMs) <= 15_000;
        });
        if (recentDuplicate) {
          persistedListing = recentDuplicate;
          shouldFlush = false;
          return;
        }
      }

      db.listings.unshift(listing);
      isNewListing = true;
    });

    if (isNewListing && !isDraft && !canGoLiveDirectly) {
      sendPlatformNotification({
        userId: auth.user.id,
        title: `Listing Submitted for Admin Approval`,
        message: `"${persistedListing.title}" is pending verification before going live on Marketplace.`,
        type: 'MARKETPLACE',
        actionUrl: '/dashboard?tab=listings',
        channels: ['IN_APP'],
      });
    }

    if (shouldFlush) {
      const flushed = await flushPlatformDbToCloud();
      if (!flushed) {
        return NextResponse.json(
          {
            success: false,
            error: 'Could not persist listing to cloud storage right now. Please try publishing again in a moment.',
          },
          { status: 503 }
        );
      }
    }
    return NextResponse.json(
      { success: true, listing: persistedListing, deduplicated: !isNewListing },
      { status: isNewListing ? 201 : 200 }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    await syncPlatformDbFromCloud(true);
    const body = await request.json();
    const { id, ...partial } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Listing ID is required.' }, { status: 400 });
    }

    const res = mutatePlatformDb<{
      ok: boolean;
      status: number;
      error?: string;
      listing?: PlatformListingRecord;
      previousListing?: PlatformListingRecord;
      statusChangedTo?: 'APPROVED' | 'REJECTED';
    }>(db => {
      const target = db.listings.find(l => l.id === id);
      if (!target) return { ok: false, status: 404, error: `Listing "${id}" was not found.` };

      const isAdmin = auth.user.role === 'ADMIN';
      const isOwner = target.sellerId === auth.user.id;
      if (!isAdmin && !isOwner) {
        return { ok: false, status: 403, error: 'Forbidden.' };
      }

      const previousListing: PlatformListingRecord = JSON.parse(JSON.stringify(target));
      let statusChangedTo: 'APPROVED' | 'REJECTED' | undefined;

      if (partial.verificationStatus || typeof partial.isFeatured === 'boolean') {
        if (!isAdmin) {
          return { ok: false, status: 403, error: 'Only Admin can moderate or feature listings.' };
        }

        const isOnlyApprovalRequest =
          partial.verificationStatus === 'APPROVED' &&
          typeof partial.isFeatured !== 'boolean' &&
          typeof partial.title !== 'string' &&
          typeof partial.description !== 'string' &&
          typeof partial.price !== 'number' &&
          !partial.recommendedVehicle &&
          !partial.status;

        if (partial.verificationStatus === 'APPROVED') {
          if (target.verificationStatus === 'APPROVED' && target.status === 'ACTIVE' && isOnlyApprovalRequest) {
            return {
              ok: false,
              status: 409,
              error: 'This listing is already approved and live on the marketplace.',
            };
          }
          // Verify seller linkage stays intact and reflects real user/seller records
          const sellerUser = db.users.find(u => u.id === target.sellerId);
          const sellerRec = db.sellers.find(s => s.userId === target.sellerId);
          if (!sellerUser && !sellerRec) {
            return {
              ok: false,
              status: 400,
              error: `Cannot approve listing "${target.title}": linked seller (${target.sellerId}) does not exist.`,
            };
          }
          if (target.verificationStatus !== 'APPROVED' || target.status !== 'ACTIVE') {
            statusChangedTo = 'APPROVED';
          }
          target.verificationStatus = 'APPROVED';
          target.status = 'ACTIVE';
          target.moderationReason = undefined;
          target.sellerIsVerified = Boolean(sellerUser?.isVerified || sellerRec?.kycStatus === 'APPROVED');
        } else if (partial.verificationStatus === 'REJECTED') {
          if (target.verificationStatus !== 'REJECTED') {
            statusChangedTo = 'REJECTED';
          }
          target.verificationStatus = 'REJECTED';
          target.status = 'REJECTED';
          target.moderationReason = partial.moderationReason ? String(partial.moderationReason) : 'Did not pass policy review';
        }

        if (typeof partial.isFeatured === 'boolean') target.isFeatured = partial.isFeatured;

        db.adminLogs.unshift({
          id: `alog_${Date.now()}`,
          adminId: auth.user.id,
          adminName: auth.user.fullName,
          action: statusChangedTo
            ? `MODERATE_LISTING_${statusChangedTo}`
            : typeof partial.isFeatured === 'boolean'
            ? (partial.isFeatured ? 'FEATURE_LISTING' : 'UNFEATURE_LISTING')
            : 'MODERATE_LISTING',
          module: 'MARKETPLACE',
          details: `Listing "${target.title}" (${target.id}) • seller=${target.sellerId} -> ${target.verificationStatus}${typeof partial.isFeatured === 'boolean' ? ` • featured=${target.isFeatured}` : ''}`,
          createdAt: new Date().toISOString(),
        });
      }

      if (typeof partial.title === 'string') target.title = partial.title;
      if (typeof partial.description === 'string') target.description = partial.description;
      if (typeof partial.price === 'number') target.price = partial.price;
      if (partial.recommendedVehicle) target.recommendedVehicle = partial.recommendedVehicle;
      if (partial.status && ['ACTIVE', 'PAUSED', 'DRAFT', 'SOLD'].includes(partial.status)) {
        if (partial.status === 'ACTIVE' && target.verificationStatus !== 'APPROVED' && !isAdmin) {
          return { ok: false, status: 400, error: 'Listing requires Admin approval before publishing.' };
        }
        target.status = partial.status;
      }
      target.updatedAt = new Date().toISOString();

      return { ok: true, status: 200, listing: target, previousListing, statusChangedTo };
    });

    if (!res.ok || !res.listing) {
      return NextResponse.json({ success: false, error: res.error }, { status: res.status });
    }

    const flushed = await flushPlatformDbToCloud();
    if (!flushed) {
      if (res.previousListing) {
        mutatePlatformDb(db => {
          const idx = db.listings.findIndex(l => l.id === id);
          if (idx >= 0) db.listings[idx] = res.previousListing!;
        });
      }
      return NextResponse.json(
        {
          success: false,
          error: 'Could not persist listing update to the database right now. Please try again.',
        },
        { status: 503 }
      );
    }

    if (res.statusChangedTo === 'APPROVED' || res.statusChangedTo === 'REJECTED') {
      sendPlatformNotification({
        userId: res.listing.sellerId,
        title: `Listing ${res.statusChangedTo}: ${res.listing.title}`,
        message:
          res.statusChangedTo === 'APPROVED'
            ? 'Your product is now live on the PORTEX Marketplace!'
            : `Moderation reason: ${res.listing.moderationReason || 'Review policy guidelines'}`,
        type: 'MARKETPLACE',
        dedupeKey: `lst_mod_${res.listing.id}_${res.statusChangedTo}`,
        actionUrl: `/listings/${res.listing.id}`,
        channels: ['IN_APP', 'EMAIL'],
      });
    }

    return NextResponse.json({ success: true, listing: res.listing });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ success: false, error: 'Listing ID is required.' }, { status: 400 });
  }

  await syncPlatformDbFromCloud(true);
  const res = mutatePlatformDb<{
    ok: boolean;
    status: number;
    error?: string;
    removed?: PlatformListingRecord;
    removedIndex?: number;
  }>(db => {
    const idx = db.listings.findIndex(l => l.id === id);
    if (idx < 0) return { ok: false, status: 404, error: 'Listing not found.' };
    const target = db.listings[idx];
    if (target.sellerId !== auth.user.id && auth.user.role !== 'ADMIN') {
      return { ok: false, status: 403, error: 'Forbidden.' };
    }
    const removed = JSON.parse(JSON.stringify(target)) as PlatformListingRecord;
    db.listings.splice(idx, 1);
    return { ok: true, status: 200, removed, removedIndex: idx };
  });

  if (!res.ok) {
    return NextResponse.json({ success: false, error: res.error }, { status: res.status });
  }

  const flushed = await flushPlatformDbToCloud();
  if (!flushed) {
    if (res.removed) {
      mutatePlatformDb(db => {
        if (!db.listings.some(l => l.id === res.removed!.id)) {
          db.listings.splice(res.removedIndex ?? 0, 0, res.removed!);
        }
      });
    }
    return NextResponse.json(
      { success: false, error: 'Could not delete listing from the database right now. Please try again.' },
      { status: 503 }
    );
  }
  return NextResponse.json({ success: true });
}
