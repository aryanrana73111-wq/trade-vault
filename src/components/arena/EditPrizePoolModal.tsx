import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Gift, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CompetitionImageUploader } from '@/components/arena/CompetitionImageUploader';
import { resolveCompetitionImageAccess } from '@/lib/competitionImageStorage';
import { useAuth } from '@/contexts/AuthContext';
import type { Arena, CompetitionImageMeta, PrizePoolConfig, PrizeRankAllocation, PrizeType } from '@/types';

interface EditPrizePoolModalProps {
  isOpen: boolean;
  arena: Arena;
  onClose: () => void;
  onSave: (prizePool: PrizePoolConfig) => Promise<void>;
}

export function EditPrizePoolModal({
  isOpen,
  arena,
  onClose,
  onSave,
}: EditPrizePoolModalProps) {
  const { user } = useAuth();
  const existing = arena.prizePool;

  const [enabled, setEnabled] = useState<boolean>(existing?.enabled ?? true);
  const [prizeType, setPrizeType] = useState<PrizeType>(existing?.prizeType || 'cash');
  const [title, setTitle] = useState<string>(existing?.title || '');
  const [description, setDescription] = useState<string>(existing?.description || '');
  const [amount, setAmount] = useState<string>(existing?.amount !== undefined ? String(existing.amount) : '');
  const [currency, setCurrency] = useState<string>(existing?.currency || arena.currency || 'USD');
  const [winnerCount, setWinnerCount] = useState<string>(String(existing?.winnerCount || 1));
  const [imageUrl, setImageUrl] = useState<string>(existing?.imageUrl || '');
  const [imageStoragePath, setImageStoragePath] = useState<string | undefined>(existing?.imageStoragePath);
  const [imageMeta, setImageMeta] = useState<CompetitionImageMeta | undefined>(existing?.imageMeta);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [rankAllocation, setRankAllocation] = useState<PrizeRankAllocation[]>(
    existing?.rankAllocation || []
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const p = arena.prizePool;
    setEnabled(p?.enabled ?? true);
    setPrizeType(p?.prizeType || 'cash');
    setTitle(p?.title || '');
    setDescription(p?.description || '');
    setAmount(p?.amount !== undefined ? String(p.amount) : '');
    setCurrency(p?.currency || arena.currency || 'USD');
    setWinnerCount(String(p?.winnerCount || 1));
    setImageUrl(p?.imageUrl || '');
    setImageStoragePath(p?.imageStoragePath);
    setImageMeta(p?.imageMeta);
    setUploadingImage(false);
    setRankAllocation(p?.rankAllocation || []);
    setError(null);
    setConfirmOpen(false);

    if (p?.imageStoragePath && arena.id) {
      let cancelled = false;
      resolveCompetitionImageAccess(arena.id, p.imageStoragePath, p.imageUrl)
        .then((resolved) => {
          if (!cancelled && resolved) {
            setImageUrl(resolved);
          }
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }
  }, [isOpen, arena]);

  if (!isOpen) return null;

  const hasStarted = arena.status === 'active' && Date.now() >= (arena.startDate || 0);

  const handleAddRankRow = () => {
    const nextRank = rankAllocation.length + 1;
    const suffix = nextRank === 1 ? '1st Place' : nextRank === 2 ? '2nd Place' : nextRank === 3 ? '3rd Place' : `#${nextRank} Place`;
    setRankAllocation([...rankAllocation, { rank: nextRank, label: suffix, reward: '' }]);
  };

  const handleRequestSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (enabled && !title.trim()) {
      setError('Please enter a Prize Title (e.g. "$500 Cash Pool", "Funded Account", or "Winner Dinner").');
      return;
    }
    const parsedAmount = amount.trim() ? parseFloat(amount) : undefined;
    if (parsedAmount !== undefined && (Number.isNaN(parsedAmount) || parsedAmount < 0)) {
      setError('Optional prize amount must be 0 or greater.');
      return;
    }
    const parsedWinners = Math.max(1, parseInt(winnerCount, 10) || 1);
    if (parsedWinners > 50) {
      setError('Number of winners cannot exceed 50.');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const parsedAmount = amount.trim() ? parseFloat(amount) : undefined;
      const parsedWinners = Math.max(1, parseInt(winnerCount, 10) || 1);
      const cleanedAllocations = rankAllocation
        .filter((r) => r.reward.trim())
        .map((r, idx) => ({
          rank: idx + 1,
          label: r.label.trim() || `#${idx + 1}`,
          reward: r.reward.trim(),
        }));

      if (uploadingImage) {
        setError('Please wait for the prize image upload to finish.');
        setConfirmOpen(false);
        return;
      }

      const safeUrl = imageUrl.trim() && !imageUrl.trim().startsWith('blob:') ? imageUrl.trim() : undefined;
      const nextImageVersion = safeUrl
        ? imageStoragePath && imageStoragePath !== existing?.imageStoragePath
          ? (existing?.imageVersion || 0) + 1
          : (imageMeta?.imageVersion || existing?.imageVersion || 1)
        : undefined;

      const nextPrize: PrizePoolConfig = {
        enabled,
        title: title.trim(),
        description: description.trim() || undefined,
        prizeType,
        amount: parsedAmount,
        currency: parsedAmount !== undefined ? currency : undefined,
        winnerCount: parsedWinners,
        rankAllocation: cleanedAllocations.length > 0 ? cleanedAllocations : undefined,
        imageUrl: safeUrl,
        imageStoragePath: safeUrl ? imageStoragePath : undefined,
        imageMeta: safeUrl ? imageMeta : undefined,
        imageContentType: safeUrl ? (imageMeta?.contentType || existing?.imageContentType) : undefined,
        imageFileSize: safeUrl ? (imageMeta?.fileSize ?? existing?.imageFileSize) : undefined,
        imageUploadedBy: safeUrl ? (imageMeta?.uploadedBy || imageMeta?.ownerUid || existing?.imageUploadedBy || user?.uid) : undefined,
        imageUploadedAt: safeUrl ? (imageMeta?.uploadedAt ?? existing?.imageUploadedAt) : undefined,
        imageVersion: nextImageVersion,
        fulfillmentStatus: existing?.fulfillmentStatus || 'pending',
        version: (existing?.version || 0) + 1,
        updatedAt: Date.now(),
      };

      await onSave(nextPrize);
      setConfirmOpen(false);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to update prize pool.');
      setConfirmOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const modal = (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto"
      onClick={() => !saving && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1e1e1e] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Configure Competition Prize Pool
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {arena.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleRequestSave} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-white/[0.03] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Enable Competition Prize Pool
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Display prize details prominently to all competition participants.
              </p>
            </div>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent)]"
            />
          </label>

          {enabled && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Prize Type</Label>
                  <select
                    value={prizeType}
                    onChange={(e) => setPrizeType(e.target.value as PrizeType)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#242424] text-xs font-semibold text-slate-900 dark:text-slate-100"
                  >
                    <option value="cash">Cash</option>
                    <option value="physical_item">Physical Item</option>
                    <option value="food_gift">Food / Gift</option>
                    <option value="recognition">Recognition</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Number of Winners</Label>
                  <Input
                    type="number"
                    min="1"
                    max="50"
                    value={winnerCount}
                    onChange={(e) => setWinnerCount(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Prize Title *</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. $500 Cash Pool, 50K Funded Challenge, Team Dinner"
                  maxLength={100}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Prize Description</Label>
                <Textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe payout timing, gift terms, or recognition details..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Optional Monetary Value</Label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Optional (e.g. 500)"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Currency</Label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#242424] text-xs font-semibold text-slate-900 dark:text-slate-100"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="INR">INR (₹)</option>
                    <option value="JPY">JPY (¥)</option>
                    <option value="AUD">AUD (A$)</option>
                    <option value="CAD">CAD (C$)</option>
                  </select>
                </div>
              </div>

              <CompetitionImageUploader
                competitionId={arena.id}
                kind="prize"
                userId={user?.uid}
                label="Prize Image (Optional)"
                helperText="Upload, paste from clipboard, or import an HTTPS image URL. JPG, JPEG, PNG, or WebP up to 5 MB."
                imageVersion={(existing?.imageVersion || 0) + 1}
                value={imageUrl ? { url: imageUrl, storagePath: imageStoragePath, meta: imageMeta } : null}
                onPendingUploadChange={setUploadingImage}
                onChange={(next) => {
                  setImageUrl(next?.url || '');
                  setImageStoragePath(next?.storagePath);
                  setImageMeta(next?.meta);
                }}
              />

              {/* Rank Allocation Breakdown */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Optional Rank Allocation</Label>
                  <button
                    type="button"
                    onClick={handleAddRankRow}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Rank
                  </button>
                </div>
                {rankAllocation.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <Input
                      className="col-span-4 text-xs h-9"
                      value={row.label}
                      onChange={(e) => {
                        const copy = [...rankAllocation];
                        copy[idx] = { ...copy[idx], label: e.target.value };
                        setRankAllocation(copy);
                      }}
                      placeholder={`#${idx + 1} Place`}
                    />
                    <Input
                      className="col-span-7 text-xs h-9"
                      value={row.reward}
                      onChange={(e) => {
                        const copy = [...rankAllocation];
                        copy[idx] = { ...copy[idx], reward: e.target.value };
                        setRankAllocation(copy);
                      }}
                      placeholder="e.g. $300 + Champion Badge"
                    />
                    <button
                      type="button"
                      onClick={() => setRankAllocation(rankAllocation.filter((_, i) => i !== idx))}
                      className="col-span-1 p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      aria-label="Remove rank row"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={saving || uploadingImage}>
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving || uploadingImage}
              className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] font-bold"
            >
              {uploadingImage ? 'Uploading Image...' : 'Review & Save Prize'}
            </Button>
          </div>
        </form>
      </div>

      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleConfirmSave}
        isLoading={saving}
        title="Save Prize Pool Changes?"
        message={
          enabled ? (
            <>
              Update the competition prize pool to <strong>{title.trim()}</strong>?
            </>
          ) : (
            'Disable and hide the prize pool for this competition?'
          )
        }
        note={
          hasStarted
            ? 'This competition is already active. All opted-in participants will be notified of this prize pool update and the revision will be recorded in the audit log.'
            : 'Changes will be recorded in the competition audit trail.'
        }
        confirmLabel="Save Prize Pool"
        variant={hasStarted ? 'warning' : 'default'}
      />
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modal, document.body);
  }
  return modal;
}
