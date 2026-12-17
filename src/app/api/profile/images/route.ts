import { NextResponse } from 'next/server';
import { requireUser, verifySameOriginRequest } from '@/lib/server/authService';
import { flushPlatformDbToCloud, mutatePlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { ProfileImageKind } from '@/lib/server/platformTypes';
import {
  buildProfileMediaRecord,
  isValidProfileImageKind,
  removeProfileImageFromDisk,
  validateProfileImageUpload,
} from '@/lib/server/profileImageService';

export const dynamic = 'force-dynamic';

/**
 * POST /api/profile/images
 * Independent image upload/replacement for USER_PROFILE, SELLER_PROFILE, or SHOP_LOGO.
 * Product images are never handled here.
 */
export async function POST(request: Request) {
  const csrf = verifySameOriginRequest(request);
  if (!csrf.ok) return csrf.response;

  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();
    const rawKind = formData.get('imageKind');
    const file = formData.get('file');

    if (!isValidProfileImageKind(rawKind)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invalid imageKind. Must be USER_PROFILE, SELLER_PROFILE, or SHOP_LOGO.',
        },
        { status: 400 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: 'Image file is required.' }, { status: 400 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const validation = validateProfileImageUpload({
      filename: file.name,
      declaredMime: file.type,
      bytes,
    });

    if (!validation.ok) {
      return NextResponse.json({ success: false, error: validation.error }, { status: validation.status });
    }

    await syncPlatformDbFromCloud();

    if (rawKind === 'SELLER_PROFILE' || rawKind === 'SHOP_LOGO') {
      const hasSeller = mutatePlatformDb(db =>
        db.sellers.some(s => s.userId === auth.user.id)
      );
      if (!hasSeller) {
        return NextResponse.json(
          { success: false, error: 'Activate your Seller Profile before uploading seller images or shop logos.' },
          { status: 400 }
        );
      }
    }

    const mediaRecord = buildProfileMediaRecord({
      userId: auth.user.id,
      kind: rawKind,
      detected: validation.detected,
      bytes,
    });

    const nowIso = new Date().toISOString();
    const removedOld = mutatePlatformDb<{ oldFolder?: 'profiles' | 'sellers' | 'shop_logos'; oldFilename?: string }>(
      db => {
        const previous = db.profileMedia.find(m => m.userId === auth.user.id && m.kind === rawKind);
        db.profileMedia = db.profileMedia.filter(
          m => !(m.userId === auth.user.id && m.kind === rawKind)
        );
        db.profileMedia.unshift(mediaRecord);

        if (rawKind === 'USER_PROFILE') {
          const usr = db.users.find(u => u.id === auth.user.id);
          if (usr) {
            usr.avatarUrl = mediaRecord.publicUrl;
            usr.updatedAt = nowIso;
          }
        } else {
          const seller = db.sellers.find(s => s.userId === auth.user.id);
          if (seller) {
            if (rawKind === 'SELLER_PROFILE') {
              seller.profilePhotoUrl = mediaRecord.publicUrl;
            } else {
              seller.shopLogoUrl = mediaRecord.publicUrl;
            }
            seller.updatedAt = nowIso;
          }
        }

        return {
          oldFolder: previous?.folder,
          oldFilename: previous?.filename,
        };
      }
    );

    if (removedOld.oldFolder && removedOld.oldFilename) {
      removeProfileImageFromDisk(removedOld.oldFolder, removedOld.oldFilename);
    }

    await flushPlatformDbToCloud();

    return NextResponse.json(
      {
        success: true,
        imageKind: rawKind,
        imageUrl: mediaRecord.publicUrl,
        storagePath: mediaRecord.storagePath,
        mimeType: mediaRecord.mimeType,
        sizeBytes: mediaRecord.sizeBytes,
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to upload image.' },
      { status: 400 }
    );
  }
}

/**
 * DELETE /api/profile/images?imageKind=USER_PROFILE|SELLER_PROFILE|SHOP_LOGO
 * Removes only the specified image without affecting the user account or other images.
 */
export async function DELETE(request: Request) {
  const csrf = verifySameOriginRequest(request);
  if (!csrf.ok) return csrf.response;

  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  let rawKind: unknown = searchParams.get('imageKind');
  if (!rawKind) {
    try {
      const body = await request.json();
      rawKind = body?.imageKind;
    } catch {
      // ignore empty body
    }
  }

  if (!isValidProfileImageKind(rawKind)) {
    return NextResponse.json(
      {
        success: false,
        error: 'Invalid imageKind. Must be USER_PROFILE, SELLER_PROFILE, or SHOP_LOGO.',
      },
      { status: 400 }
    );
  }

  const kind: ProfileImageKind = rawKind;
  await syncPlatformDbFromCloud();
  const nowIso = new Date().toISOString();

  const removed = mutatePlatformDb<{ oldFolder?: 'profiles' | 'sellers' | 'shop_logos'; oldFilename?: string }>(
    db => {
      const previous = db.profileMedia.find(m => m.userId === auth.user.id && m.kind === kind);
      db.profileMedia = db.profileMedia.filter(
        m => !(m.userId === auth.user.id && m.kind === kind)
      );

      if (kind === 'USER_PROFILE') {
        const usr = db.users.find(u => u.id === auth.user.id);
        if (usr) {
          usr.avatarUrl = '';
          usr.updatedAt = nowIso;
        }
      } else {
        const seller = db.sellers.find(s => s.userId === auth.user.id);
        if (seller) {
          if (kind === 'SELLER_PROFILE') {
            seller.profilePhotoUrl = '';
          } else {
            seller.shopLogoUrl = '';
          }
          seller.updatedAt = nowIso;
        }
      }

      return {
        oldFolder: previous?.folder,
        oldFilename: previous?.filename,
      };
    }
  );

  if (removed.oldFolder && removed.oldFilename) {
    removeProfileImageFromDisk(removed.oldFolder, removed.oldFilename);
  }

  await flushPlatformDbToCloud();
  return NextResponse.json({ success: true, imageKind: kind, removed: true });
}
