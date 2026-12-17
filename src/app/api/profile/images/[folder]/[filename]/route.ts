import { NextResponse } from 'next/server';
import { syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import {
  isSafeImageFilename,
  isValidProfileFolder,
  readProfileImageFromDisk,
} from '@/lib/server/profileImageService';

export const dynamic = 'force-dynamic';

/**
 * GET /api/profile/images/[folder]/[filename]
 * Safely serves profile/seller/shop_logo images with path-traversal protection.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ folder: string; filename: string }> }
) {
  const { folder, filename } = await context.params;

  if (!isValidProfileFolder(folder) || !isSafeImageFilename(filename)) {
    return NextResponse.json({ success: false, error: 'Invalid image path.' }, { status: 400 });
  }

  const diskBytes = readProfileImageFromDisk(folder, filename);
  if (diskBytes) {
    const ext = filename.split('.').pop()?.toLowerCase();
    const contentType =
      ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    return new NextResponse(Buffer.from(diskBytes), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const db = await syncPlatformDbFromCloud();
  const media = db.profileMedia.find(m => m.folder === folder && m.filename === filename);
  if (!media || !media.dataBase64) {
    return NextResponse.json({ success: false, error: 'Image not found.' }, { status: 404 });
  }

  const bytes = Buffer.from(media.dataBase64, 'base64');
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      'Content-Type': media.mimeType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
