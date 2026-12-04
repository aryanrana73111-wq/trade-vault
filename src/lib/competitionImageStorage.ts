import { ref, getDownloadURL, deleteObject } from 'firebase/storage';
import { auth, storage } from './firebase';
import { uploadTradeMediaToFirebaseStorage } from './mt5ScreenshotStorage';
import { compressImageToDataUrl } from './avatarStorage';
import type { CompetitionImageMeta } from '@/types';

export const ALLOWED_COMPETITION_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'] as const;
export const MAX_COMPETITION_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB exact cap
const FIRESTORE_SAFE_DATA_URL_CHARS = 420_000;

export type CompetitionImageKind = 'poster' | 'prize' | 'prizes';

export interface CompetitionImageUploadResult {
  url: string;
  storagePath?: string;
  meta: CompetitionImageMeta;
}

export interface CompetitionUploadCancelHandle {
  cancel: () => void;
}

export function validateCompetitionImageFile(
  file: File,
  maxBytes: number = MAX_COMPETITION_IMAGE_BYTES
): { valid: boolean; error?: string; normalizedMime: string } {
  if (!file) {
    return { valid: false, error: 'No image file selected.', normalizedMime: '' };
  }

  const lowerType = (file.type || '').toLowerCase();
  const extMatch = (file.name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch?.[1] || '';

  const extToMime: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
  };

  const normalizedMime = ALLOWED_COMPETITION_IMAGE_TYPES.includes(lowerType as any)
    ? (lowerType === 'image/jpg' ? 'image/jpeg' : lowerType)
    : (extToMime[ext] || '');

  if (!normalizedMime) {
    return {
      valid: false,
      error: 'Unsupported image format. Please choose a JPG, JPEG, PNG, or WebP file.',
      normalizedMime: '',
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      error: 'Selected file appears to be empty.',
      normalizedMime,
    };
  }

  if (file.size > maxBytes) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '');
    return {
      valid: false,
      error: `Image is ${sizeMb} MB. Maximum allowed size is ${maxMb} MB.`,
      normalizedMime,
    };
  }

  return { valid: true, normalizedMime };
}

/**
 * Inspects file magic bytes to verify genuine JPEG, PNG, or WebP headers
 * and reject disguised executables, scripts, SVG, or HTML payloads.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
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
    return 'image/png';
  }

  // WebP: RIFF .... WEBP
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
    return 'image/webp';
  }

  return null;
}

export async function verifyBrowserImageDecode(file: Blob): Promise<boolean> {
  if (typeof window === 'undefined') return true;

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const ok = bitmap.width > 0 && bitmap.height > 0;
      bitmap.close?.();
      return ok;
    } catch {
      return false;
    }
  }

  return new Promise<boolean>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(false);
    };
    img.src = objectUrl;
  });
}

export async function asyncValidateCompetitionImageFile(
  file: File,
  maxBytes: number = MAX_COMPETITION_IMAGE_BYTES
): Promise<{ valid: boolean; error?: string; normalizedMime: string }> {
  const basic = validateCompetitionImageFile(file, maxBytes);
  if (!basic.valid) return basic;

  try {
    const headerSlice = file.slice(0, 16);
    const buffer = await headerSlice.arrayBuffer();
    const detected = detectImageMimeFromBytes(new Uint8Array(buffer));
    if (!detected) {
      return {
        valid: false,
        error: 'The selected file is not a valid JPG, PNG, or WebP image (invalid image signature).',
        normalizedMime: '',
      };
    }

    const decodable = await verifyBrowserImageDecode(file);
    if (!decodable) {
      return {
        valid: false,
        error: 'This image file appears corrupted and could not be decoded.',
        normalizedMime: detected,
      };
    }

    return { valid: true, normalizedMime: detected };
  } catch {
    return {
      valid: false,
      error: 'Unable to inspect image file contents. Please select another JPG, PNG, or WebP image.',
      normalizedMime: '',
    };
  }
}

function sanitizeFilename(name: string, fallbackExt: string): string {
  const base = (name || 'image').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'image';
  const uidSegment = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${Date.now()}_${uidSegment}_${base}.${fallbackExt}`;
}

export function buildCompetitionImageStoragePath(
  competitionId: string,
  kind: CompetitionImageKind,
  fileId: string
): string {
  const folder = kind === 'poster' ? 'poster' : 'prize';
  return `competitions/${competitionId}/${folder}/${fileId}`;
}

export function extractImageFileFromClipboardData(data: DataTransfer | null | undefined): File | null {
  if (!data) return null;
  if (data.items) {
    for (let i = 0; i < data.items.length; i++) {
      const item = data.items[i];
      if (item.kind === 'file' && item.type.toLowerCase().startsWith('image/')) {
        const f = item.getAsFile();
        if (f) {
          if (!f.name || f.name === 'image.png') {
            const ext = item.type.includes('webp') ? 'webp' : item.type.includes('jpeg') ? 'jpg' : 'png';
            return new File([f], `pasted_image_${Date.now()}.${ext}`, { type: f.type });
          }
          return f;
        }
      }
    }
  }
  if (data.files && data.files.length > 0) {
    const file = data.files[0];
    if (file.type.toLowerCase().startsWith('image/')) {
      return file;
    }
  }
  return null;
}

export async function readClipboardImageFile(): Promise<File | null> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.read) {
    return null;
  }
  const items = await navigator.clipboard.read();
  for (const item of items) {
    const matchedType = item.types.find((t) =>
      ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(t.toLowerCase())
    );
    if (matchedType) {
      const blob = await item.getType(matchedType);
      const ext = matchedType.includes('webp') ? 'webp' : matchedType.includes('jpeg') || matchedType.includes('jpg') ? 'jpg' : 'png';
      return new File([blob], `clipboard_${Date.now()}.${ext}`, {
        type: matchedType === 'image/jpg' ? 'image/jpeg' : matchedType,
      });
    }
  }
  return null;
}

/**
 * Fetches an HTTPS image URL through the SSRF-hardened backend proxy
 * and converts it into a validated File so it enters the exact same upload pipeline.
 */
export async function fetchCompetitionImageFromUrl(imageUrl: string): Promise<File> {
  const trimmed = String(imageUrl || '').trim();
  if (!trimmed) {
    throw new Error('Please enter an HTTPS image URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Please enter a valid HTTPS image URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only secure HTTPS image links are supported.');
  }

  const token = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
  if (!token) {
    throw new Error('You must be signed in to import an image from a URL.');
  }

  const resp = await fetch('/api/arena/fetch-image', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ url: trimmed }),
  });

  const payload = await resp.json().catch(() => null);
  if (!resp.ok || !payload?.success || !payload?.base64) {
    throw new Error(
      payload?.message || 'This link does not point to a supported image. Upload the image directly instead.'
    );
  }

  const byteCharacters = atob(String(payload.base64));
  const byteNumbers = new Uint8Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const mime = String(payload.contentType || 'image/jpeg');
  const fileName = String(payload.fileName || 'imported_image.jpg');
  return new File([byteNumbers], fileName, { type: mime });
}

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function compressCompetitionFallback(file: File, kind: 'poster' | 'prize'): Promise<string | null> {
  const presets = kind === 'poster'
    ? [
        { maxW: 1280, maxH: 720, q: 0.82 },
        { maxW: 960, maxH: 540, q: 0.72 },
        { maxW: 720, maxH: 405, q: 0.62 },
      ]
    : [
        { maxW: 900, maxH: 900, q: 0.82 },
        { maxW: 640, maxH: 640, q: 0.72 },
        { maxW: 480, maxH: 480, q: 0.62 },
      ];

  for (const preset of presets) {
    const dataUrl = await compressImageToDataUrl(file, preset.maxW, preset.maxH, preset.q);
    if (dataUrl && dataUrl.startsWith('data:image/') && dataUrl.length <= FIRESTORE_SAFE_DATA_URL_CHARS) {
      return dataUrl;
    }
  }
  return null;
}

export interface UploadCompetitionImageOptions {
  competitionId: string;
  kind: CompetitionImageKind;
  file: File;
  userId?: string;
  maxBytes?: number;
  imageVersion?: number;
  onProgress?: (percent: number) => void;
  onTaskCreated?: (handle: CompetitionUploadCancelHandle) => void;
}

/**
 * Reuses the exact working Trade Screenshot single-shot Firebase Storage upload pipeline
 * (`uploadTradeMediaToFirebaseStorage` -> `uploadBytes` + `getDownloadURL` + `compressImageToDataUrl` fallback),
 * with competition-specific storage paths (`competitions/{competitionId}/{poster|prize}/{fileId}`),
 * strict 5 MB & magic-byte validation, and optional server relay fallback.
 * Never returns `blob:` URLs.
 */
export async function uploadCompetitionImage({
  competitionId,
  kind,
  file,
  userId,
  maxBytes = MAX_COMPETITION_IMAGE_BYTES,
  imageVersion = 1,
  onProgress,
  onTaskCreated,
}: UploadCompetitionImageOptions): Promise<CompetitionImageUploadResult> {
  if (!competitionId) {
    throw new Error('Competition ID is required before uploading an image.');
  }

  const normalizedKind: 'poster' | 'prize' = kind === 'poster' ? 'poster' : 'prize';
  const effectiveOwnerUid = auth.currentUser?.uid || userId;
  if (!effectiveOwnerUid) {
    throw new Error('You must be signed in to upload competition images.');
  }

  let canceled = false;
  onTaskCreated?.({
    cancel: () => {
      canceled = true;
    },
  });

  onProgress?.(10);

  const validation = await asyncValidateCompetitionImageFile(file, maxBytes);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid image file.');
  }
  if (canceled) {
    throw new Error('Upload canceled.');
  }

  onProgress?.(30);

  const ext =
    validation.normalizedMime === 'image/png'
      ? 'png'
      : validation.normalizedMime === 'image/webp'
      ? 'webp'
      : 'jpg';

  const fileId = sanitizeFilename(file.name, ext);
  const storagePath = buildCompetitionImageStoragePath(competitionId, normalizedKind, fileId);
  const uploadedAt = Date.now();

  const buildMeta = (resolvedPath?: string): CompetitionImageMeta => ({
    fileName: file.name,
    fileSize: file.size,
    contentType: validation.normalizedMime,
    uploadedAt,
    ownerUid: effectiveOwnerUid,
    uploadedBy: effectiveOwnerUid,
    ...(resolvedPath ? { storagePath: resolvedPath } : {}),
    imageVersion,
    kind: normalizedKind,
  });

  // 1. Primary path: exact Trade Screenshot single-shot Firebase Storage uploadBytes pipeline
  if (typeof navigator === 'undefined' || navigator.onLine) {
    try {
      onProgress?.(55);
      const uploaded = await uploadTradeMediaToFirebaseStorage({
        storagePath,
        blob: file,
        contentType: validation.normalizedMime,
        cacheControl: 'private,max-age=3600',
        timeoutMs: 12000,
        customMetadata: {
          competitionId,
          kind: normalizedKind,
          ownerUid: effectiveOwnerUid,
          uploadedBy: effectiveOwnerUid,
          imageVersion: String(imageVersion),
        },
      });
      if (canceled) throw new Error('Upload canceled.');
      onProgress?.(100);
      return {
        url: uploaded.url,
        storagePath: uploaded.storagePath,
        meta: buildMeta(uploaded.storagePath),
      };
    } catch (storageErr: any) {
      if (canceled || String(storageErr?.message || '').includes('canceled')) {
        throw new Error('Upload canceled.');
      }
      console.warn('Primary Firebase Storage upload notice; trying server relay / fallback:', storageErr);
    }
  }

  if (canceled) throw new Error('Upload canceled.');
  onProgress?.(75);

  // 2. Secondary path: authenticated backend Storage relay (handles browser CORS restrictions)
  try {
    const token = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
    if (token) {
      const base64 = await fileToBase64(file);
      if (canceled) throw new Error('Upload canceled.');
      const relayResp = await fetch('/api/arena/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          competitionId,
          kind: normalizedKind,
          fileName: file.name,
          contentType: validation.normalizedMime,
          base64,
        }),
      });
      if (relayResp.ok) {
        const relayData = await relayResp.json().catch(() => null);
        if (relayData?.success && relayData?.url && !String(relayData.url).startsWith('blob:')) {
          if (canceled) throw new Error('Upload canceled.');
          onProgress?.(100);
          const relayPath = typeof relayData.storagePath === 'string' ? relayData.storagePath : undefined;
          return {
            url: String(relayData.url),
            storagePath: relayPath,
            meta: buildMeta(relayPath),
          };
        }
      }
    }
  } catch (relayErr: any) {
    if (canceled || String(relayErr?.message || '').includes('canceled')) {
      throw new Error('Upload canceled.');
    }
  }

  if (canceled) throw new Error('Upload canceled.');
  onProgress?.(90);

  // 3. Tertiary path: identical Trade Screenshot compressed high-res data URL fallback
  // Ensures uploads succeed reliably in preview environments even when Cloud Storage bucket CORS/rules block PUTs.
  const compressedDataUrl = await compressCompetitionFallback(file, normalizedKind);
  if (canceled) throw new Error('Upload canceled.');
  if (compressedDataUrl) {
    onProgress?.(100);
    return {
      url: compressedDataUrl,
      storagePath: undefined,
      meta: buildMeta(undefined),
    };
  }

  throw new Error('Failed to upload competition image. Please try another JPG, PNG, or WebP image under 5 MB.');
}

/**
 * Resolves an authorized download URL for a private competition image via the backend,
 * falling back cleanly to Firebase Storage client SDK `getDownloadURL` or stored fallback URL.
 */
export async function resolveCompetitionImageAccess(
  competitionId: string,
  storagePath?: string | null,
  fallbackUrl?: string | null
): Promise<string | null> {
  if (!storagePath || !storagePath.startsWith(`competitions/${competitionId}/`)) {
    return fallbackUrl && !fallbackUrl.startsWith('blob:') ? fallbackUrl : null;
  }

  try {
    const token = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
    if (token) {
      const resp = await fetch(`/api/arena/competitions/${encodeURIComponent(competitionId)}/image-access`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ storagePath }),
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => null);
        if (data?.url) return String(data.url);
      } else if (resp.status === 403 || resp.status === 401) {
        return null;
      }
    }
  } catch {
    // Graceful client fallback below
  }

  try {
    return await getDownloadURL(ref(storage, storagePath));
  } catch {
    return fallbackUrl && !fallbackUrl.startsWith('blob:') ? fallbackUrl : null;
  }
}

export async function deleteCompetitionImage(storagePath?: string | null): Promise<void> {
  if (!storagePath || !storagePath.startsWith('competitions/')) return;
  try {
    const fileRef = ref(storage, storagePath);
    await deleteObject(fileRef);
  } catch {
    // Non-fatal if object was already deleted or inaccessible
  }
}
