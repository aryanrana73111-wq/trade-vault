import React, { useState } from 'react';
import { Trade } from '@/types';
import { MT5ScreenshotMetadata } from '@/types/mt5Screenshot';
import { compressImageToDataUrl } from '@/lib/avatarStorage';
import { saveMT5ScreenshotAttachment } from '@/lib/mt5ScreenshotStorage';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { 
  Camera, 
  ZoomIn, 
  ZoomOut, 
  RotateCcw, 
  Download, 
  UploadCloud, 
  Trash2, 
  X, 
  ExternalLink,
  Info,
  CheckCircle2,
  Maximize2
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';

interface MT5ScreenshotDetailCardProps {
  trade: Trade;
  onTradeUpdated?: (updated: Trade) => void;
  className?: string;
  isCompact?: boolean;
}

export function MT5ScreenshotDetailCard({
  trade,
  onTradeUpdated,
  className,
  isCompact = false
}: MT5ScreenshotDetailCardProps) {
  const { user } = useAuth();
  const { updateTrade } = useData();

  const [isZoomOpen, setIsZoomOpen] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [isReplacing, setIsReplacing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  const screenshotUrl = trade.mt5ScreenshotUrl || trade.screenshot;
  const metadata: MT5ScreenshotMetadata | undefined = trade.mt5ScreenshotMetadata;

  if (!screenshotUrl) {
    return null;
  }

  const handleZoomIn = () => setZoomLevel(prev => Math.min(prev + 0.25, 3.5));
  const handleZoomOut = () => setZoomLevel(prev => Math.max(prev - 0.25, 0.5));
  const handleResetZoom = () => setZoomLevel(1);

  const handleDownload = () => {
    if (!screenshotUrl) return;
    const a = document.createElement('a');
    a.href = screenshotUrl;
    a.download = metadata?.fileName || `mt5_trade_${trade.id}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleReplaceFile = async (file: File) => {
    if (!file || !user) return;
    setCardError(null);
    setIsReplacing(true);
    try {
      const compressedDataUrl = await compressImageToDataUrl(file, 1600, 1600, 0.90);
      const saved = await saveMT5ScreenshotAttachment({
        uid: user.uid,
        tradeId: trade.id,
        dataUrl: compressedDataUrl,
        fileName: file.name || 'mt5_screenshot.png',
        mimeType: file.type || 'image/jpeg',
        rawSymbol: trade.rawSymbol,
        ticketId: trade.mt5TicketId || trade.externalTradeId
      });

      const updates = {
        mt5ScreenshotUrl: saved.url,
        mt5ScreenshotMetadata: saved.metadata,
        screenshot: saved.url,
        entryScreenshot: saved.url
      };

      await updateTrade(trade.id, updates);
      if (onTradeUpdated) {
        onTradeUpdated({ ...trade, ...updates });
      }
    } catch (err) {
      console.error('Failed to replace MT5 screenshot:', err);
      setCardError('Could not update screenshot image.');
    } finally {
      setIsReplacing(false);
    }
  };

  const handleDelete = async () => {
    setCardError(null);
    setIsDeleting(true);
    try {
      const updates = {
        mt5ScreenshotUrl: undefined,
        mt5ScreenshotMetadata: undefined
      };
      await updateTrade(trade.id, updates);
      setConfirmRemove(false);
      if (onTradeUpdated) {
        onTradeUpdated({ ...trade, ...updates });
      }
    } catch (err) {
      console.error('Failed to delete screenshot:', err);
      setCardError('Failed to remove screenshot.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className={cn("border border-[var(--accent-border)] rounded-2xl p-4 bg-gradient-to-br from-white via-white to-[var(--accent-soft)] dark:from-[#161c2b] dark:via-[#161c2b] dark:to-[#1a2236] shadow-xs relative overflow-hidden", className)}>
      {/* Decorative accent top line */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[var(--accent)] via-[var(--accent-hover)] to-emerald-500" />

      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] flex items-center justify-center font-bold shrink-0">
            <Camera className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2 flex-wrap">
              <span>MT5 Screenshot</span>
              <span className="text-[10px] uppercase font-mono font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                Verified
              </span>
            </h3>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsZoomOpen(true)}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[var(--accent)] hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            title="Zoom / Full View"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[var(--accent)] hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            title="Download screenshot"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <label className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[var(--accent)] hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer" title="Replace screenshot">
            <UploadCloud className="w-3.5 h-3.5" />
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              disabled={isReplacing}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleReplaceFile(f);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => setConfirmRemove(true)}
            disabled={isDeleting}
            className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
            title="Delete screenshot"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {cardError && (
        <div className="mt-3 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{cardError}</span>
          <button type="button" onClick={() => setCardError(null)} className="text-rose-500 hover:text-rose-700 p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {confirmRemove && (
        <div className="mt-3 p-3 rounded-xl bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span className="font-medium text-rose-800 dark:text-rose-200">
            Remove this MT5 screenshot from the trade?
          </span>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => setConfirmRemove(false)}
              disabled={isDeleting}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#1e263a] text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
            >
              {isDeleting ? 'Removing...' : 'Remove'}
            </button>
          </div>
        </div>
      )}

      {/* Image Preview Container */}
      <div className="mt-3 relative rounded-xl overflow-hidden border border-slate-200/80 dark:border-white/[0.1] bg-slate-100/80 dark:bg-[#111622] group">
        <img
          src={screenshotUrl}
          alt={`MT5 Screenshot for ${trade.market}`}
          className="w-full h-auto object-contain max-h-[320px] mx-auto cursor-pointer transition-transform duration-200 group-hover:scale-[1.01]"
          onClick={() => setIsZoomOpen(true)}
          referrerPolicy="no-referrer"
        />

        {/* Hover Click to Zoom overlay */}
        <div 
          onClick={() => setIsZoomOpen(true)}
          className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer"
        >
          <div className="px-3 py-1.5 rounded-lg bg-black/75 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-xs">
            <ZoomIn className="w-3.5 h-3.5" />
            <span>Click to Zoom</span>
          </div>
        </div>
      </div>

      {/* Metadata strip */}
      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-white/[0.08] grid grid-cols-2 gap-2 text-xs">
        <div>
          <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-medium">Broker Symbol</span>
          <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono">
            {trade.rawSymbol || metadata?.rawSymbol || trade.market}
          </span>
        </div>

        <div>
          <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-medium">MT5 Ticket / ID</span>
          <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono">
            {trade.mt5TicketId || metadata?.ticketId || trade.externalTradeId || 'N/A'}
          </span>
        </div>

        {metadata?.uploadedAt && (
          <div>
            <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-medium">Imported</span>
            <span className="text-slate-600 dark:text-slate-400 text-[11px]">
              {format(new Date(metadata.uploadedAt), 'MMM dd, HH:mm')}
            </span>
          </div>
        )}

        <div>
          <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-medium">Source</span>
          <span className="text-emerald-600 dark:text-emerald-400 text-[11px] font-medium flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" />
            <span>MT5 Vision OCR</span>
          </span>
        </div>
      </div>

      {/* Lightbox / Zoom Modal */}
      {isZoomOpen && (
        <div 
          className="fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-md animate-in fade-in duration-150 p-3 sm:p-4 pb-[max(env(safe-area-inset-bottom,16px),16px)]"
          onClick={() => {
            setIsZoomOpen(false);
            setZoomLevel(1);
          }}
        >
          {/* Top toolbar */}
          <div 
            className="flex flex-wrap items-center justify-between gap-2 text-white pb-3 border-b border-white/10 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Camera className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <span className="font-bold text-sm truncate">
                MT5 Screenshot: {trade.rawSymbol || trade.market} {trade.direction}
              </span>
              {trade.mt5TicketId && (
                <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                  (Ticket #{trade.mt5TicketId})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {/* Zoom Controls */}
              <button
                type="button"
                onClick={handleZoomOut}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono font-bold px-1.5">
                {Math.round(zoomLevel * 100)}%
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleResetZoom}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors text-xs flex items-center gap-1 px-2"
                title="Reset Zoom"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                className="p-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] transition-colors text-xs flex items-center gap-1 px-2.5 sm:px-3"
                title="Download"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Download</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsZoomOpen(false);
                  setZoomLevel(1);
                }}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Interactive Zoomable Viewport */}
          <div 
            className="flex-1 overflow-auto flex items-center justify-center p-4 cursor-grab"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={screenshotUrl}
              alt="Zoomed MT5 Screenshot"
              style={{
                transform: `scale(${zoomLevel})`,
                transition: 'transform 0.15s ease-out'
              }}
              className="max-w-full max-h-[85vh] object-contain origin-center shadow-2xl rounded-lg"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      )}
    </div>
  );
}
