import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { ProfileImageKind, ProfileMediaRecord } from './platformTypes';

export type ProfileImageFolder = 'profiles' | 'sellers' | 'shop_logos';

export const PROFILE_IMAGE_FOLDER_BY_KIND: Record<ProfileImageKind, ProfileImageFolder> = {
  USER_PROFILE: 'profiles',
  SELLER_PROFILE: 'sellers',
  SHOP_LOGO: 'shop_logos',
};

const VALID_FOLDERS = new Set<ProfileImageFolder>(['profiles', 'sellers', 'shop_logos']);
const SAFE_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/;

export const DEFAULT_MAX_PROFILE_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export function getMaxProfileImageBytes(): number {
  const configured = Number(process.env.PORTEX_MAX_PROFILE_IMAGE_BYTES);
  if (Number.isFinite(configured) && configured >= 1024 && configured <= 20 * 1024 * 1024) {
    return Math.floor(configured);
  }
  return DEFAULT_MAX_PROFILE_IMAGE_BYTES;
}

export type DetectedImageFormat = {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
};

/**
 * Inspects actual magic bytes so spoofed extensions or non-image payloads are rejected.
 */
export function detectVerifiedImageFormat(bytes: Uint8Array): DetectedImageFormat | null {
  if (!bytes || bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }

  // WEBP: "RIFF".... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }

  return null;
}

export function isValidProfileImageKind(raw: unknown): raw is ProfileImageKind {
  return raw === 'USER_PROFILE' || raw === 'SELLER_PROFILE' || raw === 'SHOP_LOGO';
}

export function isValidProfileFolder(raw: string): raw is ProfileImageFolder {
  return VALID_FOLDERS.has(raw as ProfileImageFolder);
}

export function isSafeImageFilename(filename: string): boolean {
  if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return false;
  }
  return SAFE_FILENAME_RE.test(filename);
}

export function resolveSafeUploadPath(folder: ProfileImageFolder, filename: string): string | null {
  if (!isValidProfileFolder(folder) || !isSafeImageFilename(filename)) {
    return null;
  }
  const folderRoot = path.resolve(process.cwd(), 'uploads', folder);
  const target = path.resolve(folderRoot, filename);
  if (!target.startsWith(folderRoot + path.sep)) {
    return null;
  }
  return target;
}

export function validateProfileImageUpload(params: {
  filename: string;
  declaredMime?: string;
  bytes: Uint8Array;
}): { ok: true; detected: DetectedImageFormat } | { ok: false; error: string; status: number } {
  const { filename, declaredMime, bytes } = params;
  const maxBytes = getMaxProfileImageBytes();

  if (!bytes || bytes.length === 0) {
    return { ok: false, error: 'Uploaded image file is empty.', status: 400 };
  }
  if (bytes.length > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '');
    return {
      ok: false,
      error: `Image exceeds the maximum allowed size of ${maxMb} MB.`,
      status: 413,
    };
  }

  const ext = path.extname(filename || '').toLowerCase();
  if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
    return {
      ok: false,
      error: 'Only JPG, JPEG, PNG, and WEBP image files are allowed.',
      status: 400,
    };
  }

  const mime = (declaredMime || '').toLowerCase().trim();
  if (mime && !['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime)) {
    return {
      ok: false,
      error: 'Unsupported image MIME type. Allowed: image/jpeg, image/png, image/webp.',
      status: 400,
    };
  }

  const detected = detectVerifiedImageFormat(bytes);
  if (!detected) {
    return {
      ok: false,
      error: 'Invalid or corrupted image file. File contents do not match JPG, PNG, or WEBP.',
      status: 400,
    };
  }

  const expectedExtOk =
    (detected.ext === 'jpg' && (ext === '.jpg' || ext === '.jpeg')) ||
    (detected.ext === 'png' && ext === '.png') ||
    (detected.ext === 'webp' && ext === '.webp');

  if (!expectedExtOk) {
    return {
      ok: false,
      error: `File extension "${ext}" does not match actual image format (${detected.mimeType}).`,
      status: 400,
    };
  }

  return { ok: true, detected };
}

export function saveProfileImageToDisk(params: {
  folder: ProfileImageFolder;
  filename: string;
  bytes: Uint8Array;
}): boolean {
  const safePath = resolveSafeUploadPath(params.folder, params.filename);
  if (!safePath) return false;
  try {
    const dir = path.dirname(safePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(safePath, params.bytes);
    return true;
  } catch {
    // Serverless runtimes (e.g. Cloudflare Workers) have read-only disk; cloud store handles persistence.
    return false;
  }
}

export function removeProfileImageFromDisk(folder: ProfileImageFolder, filename: string): void {
  const safePath = resolveSafeUploadPath(folder, filename);
  if (!safePath) return;
  try {
    if (fs.existsSync(safePath)) {
      fs.unlinkSync(safePath);
    }
  } catch {
    // ignore read-only FS
  }
}

export function readProfileImageFromDisk(folder: ProfileImageFolder, filename: string): Uint8Array | null {
  const safePath = resolveSafeUploadPath(folder, filename);
  if (!safePath) return null;
  try {
    if (fs.existsSync(safePath)) {
      return new Uint8Array(fs.readFileSync(safePath));
    }
  } catch {
    // ignore
  }
  return null;
}

export function buildProfileMediaRecord(params: {
  userId: string;
  kind: ProfileImageKind;
  detected: DetectedImageFormat;
  bytes: Uint8Array;
}): ProfileMediaRecord {
  const folder = PROFILE_IMAGE_FOLDER_BY_KIND[params.kind];
  const safeUserFragment = params.userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'user';
  const uniqueToken = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const filename = `${folder}_${safeUserFragment}_${uniqueToken}.${params.detected.ext}`;
  const storagePath = `uploads/${folder}/${filename}`;
  const publicUrl = `/api/profile/images/${folder}/${filename}`;
  const nowIso = new Date().toISOString();

  saveProfileImageToDisk({ folder, filename, bytes: params.bytes });

  return {
    id: `pimg_${Date.now()}_${uniqueToken.slice(0, 6)}`,
    userId: params.userId,
    kind: params.kind,
    folder,
    filename,
    storagePath,
    publicUrl,
    mimeType: params.detected.mimeType,
    sizeBytes: params.bytes.length,
    dataBase64: Buffer.from(params.bytes).toString('base64'),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
