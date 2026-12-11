'use client';

import { useState } from 'react';
import Image from 'next/image';
import {
  getCompanyAvatarTone,
  getCompanyInitials,
  getCustomerLogoUrl,
} from '@/lib/customer-logo';

export type CustomerAvatarSize = 'list' | 'detail';

type CustomerAvatarProps = {
  companyName: string;
  logoPath?: string | null;
  /** Preview URL lokal (mis. dari URL.createObjectURL) — diprioritaskan di form upload */
  previewUrl?: string | null;
  size?: CustomerAvatarSize;
  className?: string;
};

/**
 * Tile logo perusahaan pelanggan untuk UI internal (bukan print sheet).
 * - list   : 40×40 (w-10 h-10), padding seragam p-1
 * - detail : 56×56 (w-14 h-14), padding seragam p-1.5
 * Jika logo belum diunggah atau gagal dimuat, fallback ke avatar inisial
 * perusahaan dengan warna latar deterministik dari nama perusahaan.
 */
export default function CustomerAvatar({
  companyName,
  logoPath,
  previewUrl,
  size = 'list',
  className = '',
}: CustomerAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const src = previewUrl || getCustomerLogoUrl(logoPath);
  const showImage = Boolean(src) && failedSrc !== src;

  const boxClass =
    size === 'detail'
      ? 'w-14 h-14 rounded-xl text-base'
      : 'w-10 h-10 rounded-lg text-xs';

  const padClass = size === 'detail' ? 'p-1.5' : 'p-1';
  const imgSize = size === 'detail' ? 56 : 40;

  if (showImage && src) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden bg-white border border-slate-200 flex items-center justify-center ${boxClass} ${padClass} ${className}`}
        title={companyName}
      >
        <div className="relative w-full h-full">
          <Image
            src={src}
            alt={`Logo ${companyName}`}
            fill
            sizes={`${imgSize}px`}
            unoptimized
            className="object-contain"
            onError={() => setFailedSrc(src)}
          />
        </div>
      </div>
    );
  }

  const initials = getCompanyInitials(companyName);
  const toneClass = getCompanyAvatarTone(companyName);

  return (
    <div
      className={`shrink-0 border flex items-center justify-center font-bold tracking-tight select-none ${boxClass} ${toneClass} ${className}`}
      title={companyName}
      aria-label={companyName}
    >
      {initials}
    </div>
  );
}
