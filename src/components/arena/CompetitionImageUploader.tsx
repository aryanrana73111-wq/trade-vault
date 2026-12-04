import React, { useEffect, useRef, useState } from 'react';
import {
  UploadCloud,
  RefreshCw,
  Trash2,
  X,
  Image as ImageIcon,
  Loader2,
  AlertCircle,
  ClipboardPaste,
  Link2,
} from 'lucide-react';
import type { CompetitionImageMeta } from '@/types';
import {
  uploadCompetitionImage,
  asyncValidateCompetitionImageFile,
  extractImageFileFromClipboardData,
  readClipboardImageFile,
  fetchCompetitionImageFromUrl,
  MAX_COMPETITION_IMAGE_BYTES,
  type CompetitionImageKind,
  type CompetitionUploadCancelHandle,
} from '@/lib/competitionImageStorage';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export interface UploadedCompetitionImageValue {
  url: string;
  storagePath?: string;
  meta?: CompetitionImageMeta;
}

interface CompetitionImageUploaderProps {
  competitionId: string;
  kind: CompetitionImageKind;
  userId?: string;
  label: string;
  helperText?: string;
  maxBytes?: number;
  value?: UploadedCompetitionImageValue | null;
  onChange: (next: UploadedCompetitionImageValue | null) => void;
  onPendingUploadChange?: (uploading: boolean) => void;
  aspect?: 'banner' | 'square';
  imageVersion?: number;
}

export const CompetitionImageUploader: React.FC<CompetitionImageUploaderProps> = ({
  competitionId,
  kind,
  userId,
  label,
  helperText = 'JPG, JPEG, PNG, or WebP up to 5 MB.',
  maxBytes = MAX_COMPETITION_IMAGE_BYTES,
  value,
  onChange,
  onPendingUploadChange,
  aspect = 'banner',
  imageVersion = 1,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelHandleRef = useRef<CompetitionUploadCancelHandle | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string>(value?.url || '');
  const [uploading, setUploading] = useState(false);
  const [importingUrl, setImportingUrl] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [imageBroken, setImageBroken] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');

  useEffect(() => {
    if (!uploading) {
      setPreviewUrl(value?.url || '');
      setImageBroken(false);
    }
  }, [value?.url, uploading]);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
      if (cancelHandleRef.current) {
        try {
          cancelHandleRef.current.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const clearBlobUrl = () => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  };

  const handleFileSelect = async (file: File) => {
    setError(null);
    const validation = await asyncValidateCompetitionImageFile(file, maxBytes);
    if (!validation.valid) {
      setError(validation.error || 'Invalid image file.');
      if (inputRef.current) {
        inputRef.current.value = '';
      }
      return;
    }

    clearBlobUrl();
    const localPreview = URL.createObjectURL(file);
    blobUrlRef.current = localPreview;
    setPreviewUrl(localPreview);
    setImageBroken(false);
    setUploading(true);
    setProgress(10);
    onPendingUploadChange?.(true);

    try {
      const uploaded = await uploadCompetitionImage({
        competitionId,
        kind,
        file,
        userId,
        maxBytes,
        imageVersion,
        onProgress: (pct) => setProgress(pct),
        onTaskCreated: (handle) => {
          cancelHandleRef.current = handle;
        },
      });

      cancelHandleRef.current = null;
      clearBlobUrl();
      setPreviewUrl(uploaded.url);
      setShowUrlInput(false);
      setUrlDraft('');
      onChange({
        url: uploaded.url,
        storagePath: uploaded.storagePath,
        meta: uploaded.meta,
      });
    } catch (err: any) {
      cancelHandleRef.current = null;
      clearBlobUrl();
      setPreviewUrl(value?.url || '');
      setError(err?.message || 'Image upload failed. Please try again.');
    } finally {
      setUploading(false);
      setProgress(0);
      onPendingUploadChange?.(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const handleCancelUpload = () => {
    if (cancelHandleRef.current) {
      try {
        cancelHandleRef.current.cancel();
      } catch {
        // ignore
      }
      cancelHandleRef.current = null;
    }
    clearBlobUrl();
    setUploading(false);
    setProgress(0);
    setPreviewUrl(value?.url || '');
    onPendingUploadChange?.(false);
  };

  const handleRemove = () => {
    if (uploading) {
      handleCancelUpload();
      return;
    }
    clearBlobUrl();
    setPreviewUrl('');
    setImageBroken(false);
    setError(null);
    onChange(null);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (uploading || importingUrl) return;
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      handleFileSelect(droppedFile);
    }
  };

  const handleContainerPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (uploading || importingUrl) return;
    // Allow normal URL text pasting inside the URL input
    if ((e.target as HTMLElement)?.tagName === 'INPUT') {
      const pastedImage = extractImageFileFromClipboardData(e.clipboardData);
      if (!pastedImage) return;
    }
    const imageFile = extractImageFileFromClipboardData(e.clipboardData);
    if (imageFile) {
      e.preventDefault();
      handleFileSelect(imageFile);
    }
  };

  const handleClipboardButtonClick = async () => {
    if (uploading || importingUrl) return;
    setError(null);
    try {
      const pastedFile = await readClipboardImageFile();
      if (pastedFile) {
        await handleFileSelect(pastedFile);
      } else {
        setError('No image found on your clipboard. Copy an image or press Ctrl+V (Cmd+V on Mac) inside this upload box.');
      }
    } catch {
      setError('Click this upload box and press Ctrl+V (or Cmd+V on Mac) to paste a copied image.');
    }
  };

  const handleUrlImport = async () => {
    if (uploading || importingUrl) return;
    setError(null);
    setImportingUrl(true);
    try {
      const file = await fetchCompetitionImageFromUrl(urlDraft);
      await handleFileSelect(file);
    } catch (err: any) {
      setError(err?.message || 'This link does not point to a supported image. Upload the image directly instead.');
    } finally {
      setImportingUrl(false);
    }
  };

  const activeImageSrc = previewUrl;
  const hasDisplayImage = Boolean(activeImageSrc && !imageBroken);

  return (
    <div className="space-y-2.5" onPaste={handleContainerPaste}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
          {label}
        </span>
        {value?.meta?.fileName && !uploading && (
          <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
            {value.meta.fileName}
            {typeof value.meta.fileSize === 'number' && value.meta.fileSize > 0
              ? ` (${value.meta.fileSize >= 1024 * 1024
                  ? `${(value.meta.fileSize / (1024 * 1024)).toFixed(2)} MB`
                  : `${Math.max(1, Math.round(value.meta.fileSize / 1024))} KB`})`
              : ''}
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileSelect(file);
        }}
      />

      {hasDisplayImage ? (
        <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900">
          <div className={aspect === 'square' ? 'h-44 sm:h-48 w-full' : 'aspect-[16/9] max-h-56 w-full'}>
            <img
              src={activeImageSrc}
              alt={label}
              onError={() => setImageBroken(true)}
              className="w-full h-full object-cover"
            />
          </div>

          {uploading && (
            <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-[1px] flex flex-col items-center justify-center p-4 gap-3 text-white">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                <span>Uploading image... {progress}%</span>
              </div>
              <div className="w-full max-w-xs h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-150"
                  style={{ width: `${Math.max(8, progress)}%` }}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCancelUpload}
                className="h-8 text-xs border-white/25 bg-black/40 text-white hover:bg-white/15"
              >
                <X className="w-3.5 h-3.5 mr-1" />
                Cancel Upload
              </Button>
            </div>
          )}

          {!uploading && (
            <div className="p-2.5 bg-white/95 dark:bg-[#1e1e1e]/95 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5 truncate">
                <ImageIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                Uploaded &amp; ready
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Replace
                </button>
                <button
                  type="button"
                  onClick={handleRemove}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => !uploading && !importingUrl && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !uploading && !importingUrl) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className="rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[var(--accent)] dark:hover:border-[var(--accent)] bg-slate-50/70 dark:bg-white/[0.02] p-5 text-center cursor-pointer transition-colors"
        >
          <UploadCloud className="w-7 h-7 text-[var(--accent)] mx-auto mb-2" />
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            {imageBroken
              ? 'Stored image unavailable or expired — click to upload a replacement'
              : 'Click to upload, drag & drop, or press Ctrl+V to paste'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {helperText}
          </p>
        </div>
      )}

      {/* Action bar for Clipboard Paste & HTTPS Image URL import */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => !uploading && !importingUrl && inputRef.current?.click()}
          disabled={uploading || importingUrl}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--accent)] cursor-pointer disabled:opacity-50"
        >
          <UploadCloud className="w-3.5 h-3.5 text-[var(--accent)]" />
          Choose File
        </button>

        <button
          type="button"
          onClick={handleClipboardButtonClick}
          disabled={uploading || importingUrl}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--accent)] cursor-pointer disabled:opacity-50"
        >
          <ClipboardPaste className="w-3.5 h-3.5 text-[var(--accent)]" />
          Paste from Clipboard
        </button>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setShowUrlInput((prev) => !prev);
          }}
          disabled={uploading || importingUrl}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer disabled:opacity-50 transition-colors ${
            showUrlInput
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:border-[var(--accent)]'
          }`}
        >
          <Link2 className="w-3.5 h-3.5" />
          Paste Image URL
        </button>
      </div>

      {showUrlInput && (
        <div className="flex flex-col sm:flex-row gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60">
          <Input
            type="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="https://example.com/image.png"
            disabled={importingUrl || uploading}
            className="h-9 text-xs flex-1"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleUrlImport();
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            onClick={handleUrlImport}
            disabled={importingUrl || uploading || !urlDraft.trim()}
            className="h-9 px-3 text-xs font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] shrink-0"
          >
            {importingUrl ? (
              <>
                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                Importing...
              </>
            ) : (
              'Import & Upload'
            )}
          </Button>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
