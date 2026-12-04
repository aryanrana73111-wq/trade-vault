import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from './firebase';
import { MT5ScreenshotMetadata } from '../types/mt5Screenshot';

export interface SaveScreenshotParams {
  uid: string;
  tradeId: string;
  dataUrl: string;
  fileName?: string;
  mimeType?: string;
  rawSymbol?: string;
  ticketId?: string;
  analysisId?: string;
  currentImageId?: string;
}

export interface SaveScreenshotResult {
  url: string;
  metadata: MT5ScreenshotMetadata;
}

export interface SharedStorageUploadParams {
  storagePath: string;
  blob: Blob;
  contentType: string;
  cacheControl?: string;
  customMetadata?: Record<string, string>;
  timeoutMs?: number;
}

/**
 * Shared single-shot Firebase Storage upload primitive used by Trade Screenshots
 * and Competition Arena images (poster & prize pool), ensuring one unified
 * Firebase instance, auth context, and uploadBytes -> getDownloadURL pipeline.
 */
export async function uploadTradeMediaToFirebaseStorage(
  params: SharedStorageUploadParams
): Promise<{ url: string; storagePath: string }> {
  const {
    storagePath,
    blob,
    contentType,
    cacheControl,
    customMetadata,
    timeoutMs = 8000,
  } = params;

  if (!storage || !storage.app?.options?.storageBucket) {
    throw new Error('Firebase Storage bucket is not configured in this environment.');
  }

  const storageRef = ref(storage, storagePath);
  const uploadPromise = uploadBytes(storageRef, blob, {
    contentType,
    ...(cacheControl ? { cacheControl } : {}),
    ...(customMetadata ? { customMetadata } : {}),
  }).then((snapshot) => getDownloadURL(snapshot.ref));

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Cloud storage upload timed out')), timeoutMs)
  );

  const cloudUrl = await Promise.race([uploadPromise, timeoutPromise]);
  if (!cloudUrl) {
    throw new Error('Failed to retrieve Storage download URL.');
  }
  return { url: cloudUrl, storagePath };
}

/**
 * Saves original MT5 screenshot as a trade attachment
 * Tries Firebase Storage first; falls back to compressed high-res data URL.
 */
export async function saveMT5ScreenshotAttachment(
  params: SaveScreenshotParams
): Promise<SaveScreenshotResult> {
  const { uid, tradeId, dataUrl, fileName = 'mt5_screenshot.jpg', mimeType = 'image/jpeg', rawSymbol, ticketId, analysisId, currentImageId } = params;
  const now = Date.now();
  const screenshotId = `mt5_ss_${now}_${Math.random().toString(36).slice(2, 8)}`;

  let finalUrl = dataUrl;
  let storagePath: string | undefined = undefined;

  // 1. Try Firebase Storage via shared single-shot upload helper
  if (typeof navigator !== 'undefined' && navigator.onLine && storage && dataUrl.startsWith('data:')) {
    try {
      const ext = fileName.split('.').pop() || 'jpg';
      const cleanFileName = `screenshot_${screenshotId}.${ext}`;
      const path = `users/${uid}/trades/${tradeId || 'pending'}/screenshots/${cleanFileName}`;

      const base64Part = dataUrl.split(',')[1];
      if (base64Part) {
        const byteCharacters = atob(base64Part);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const blob = new Blob([new Uint8Array(byteNumbers)], { type: mimeType });

        const uploaded = await uploadTradeMediaToFirebaseStorage({
          storagePath: path,
          blob,
          contentType: mimeType,
          timeoutMs: 4000,
          customMetadata: {
            ownerUid: uid,
            uploadedAt: now.toString(),
            source: 'mt5_screenshot',
            analysisId: analysisId || '',
            currentImageId: currentImageId || '',
            rawSymbol: rawSymbol || '',
            ticketId: ticketId || '',
          },
        });
        finalUrl = uploaded.url;
        storagePath = uploaded.storagePath;
      }
    } catch (storageErr) {
      console.warn('Firebase Storage notice (persisting via optimized data URL fallback):', storageErr);
    }
  }

  const metadata: MT5ScreenshotMetadata = {
    screenshotId,
    analysisId,
    currentImageId,
    storagePath,
    fileName,
    mimeType,
    uploadedAt: now,
    source: 'mt5_screenshot',
    analysisVersion: 'mt5-screenshot-v2',
    fileSize: Math.round(dataUrl.length * 0.75),
    rawSymbol,
    ticketId
  };

  return {
    url: finalUrl,
    metadata
  };
}
