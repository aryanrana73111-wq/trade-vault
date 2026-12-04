import React, { useEffect, useState } from 'react';
import { InvestmentAssetClass } from '@/types/investment';
import {
  ensureLogoRegistryHydrated,
  markLogoFailed,
  resolveLogoMetadata,
  subscribeLogoRegistry,
} from '@/lib/investmentLogo';

interface AssetLogoProps {
  assetId: string;
  symbol: string;
  name: string;
  assetClass: InvestmentAssetClass;
  providerLogoUrl?: string | null;
  providerLogoSource?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}

export const AssetLogo: React.FC<AssetLogoProps> = ({
  assetId,
  symbol,
  name,
  assetClass,
  providerLogoUrl,
  providerLogoSource,
  size = 'md',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [, setVersion] = useState(0);

  useEffect(() => {
    ensureLogoRegistryHydrated();
    return subscribeLogoRegistry(() => setVersion((v) => v + 1));
  }, []);

  useEffect(() => {
    setImgFailed(false);
  }, [assetId, providerLogoUrl]);

  const meta = resolveLogoMetadata({
    assetId,
    symbol,
    name,
    assetClass,
    providerLogoUrl,
    providerLogoSource,
  });

  const dims =
    size === 'xs'
      ? 'w-6 h-6 text-[9px] rounded-md'
      : size === 'sm'
        ? 'w-8 h-8 text-[10px] rounded-lg'
        : size === 'lg'
          ? 'w-12 h-12 text-sm rounded-xl'
          : size === 'xl'
            ? 'w-14 h-14 text-base rounded-2xl'
            : 'w-10 h-10 text-xs rounded-xl';

  if (meta.logoUrl && !imgFailed) {
    return (
      <div
        className={`${dims} shrink-0 overflow-hidden border border-slate-200 dark:border-white/12 bg-white flex items-center justify-center p-1 shadow-xs`}
        title={`${name} · ${meta.logoSource}`}
      >
        <img
          src={meta.logoUrl}
          alt={`${name} logo`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => {
            markLogoFailed(assetId);
            setImgFailed(true);
          }}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims} shrink-0 border flex items-center justify-center font-bold font-mono tracking-tight select-none ${meta.tintClass}`}
      title={`${name} (Company Initials)`}
    >
      {meta.initials}
    </div>
  );
};
