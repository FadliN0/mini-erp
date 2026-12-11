'use client';

import React, { forwardRef } from 'react';

/**
 * Format angka atau string digit menjadi tampilan ribuan Indonesia ("1.500.000").
 * Mengembalikan "" jika kosong (atau jika 0 dan showZero=false).
 */
export function formatRupiahInput(
  value: number | string | null | undefined,
  options?: { showZero?: boolean },
): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return '';
    if (value === 0) return options?.showZero ? '0' : '';
    return Math.round(value).toLocaleString('id-ID');
  }
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  const stripped = digits.replace(/^0+(?=\d)/, '');
  if (stripped === '0') return options?.showZero ? '0' : '';
  return stripped.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Ambil string digit bersih dari input user ("Rp 1.500.000" -> "1500000").
 */
export function extractRupiahDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^0+(?=\d)/, '');
}

export type CurrencyInputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'onChange' | 'inputMode'
> & {
  value: number | string | null | undefined;
  onValueChange: (numericValue: number, rawDigits: string) => void;
  /** Tampilkan angka "0" saat bernilai 0 (berguna bila 0 adalah nilai eksplisit, bukan kosong). */
  showZero?: boolean;
  /** Kelas container pembungkus relative. */
  containerClassName?: string;
  /** Kelas prefix "Rp". */
  prefixClassName?: string;
  /** Sembunyikan prefix "Rp" bila parent sudah menampilkannya. */
  hidePrefix?: boolean;
};

const CurrencyInput = forwardRef<HTMLInputElement, CurrencyInputProps>(
  function CurrencyInput(
    {
      value,
      onValueChange,
      showZero = false,
      containerClassName = '',
      prefixClassName = 'left-3 text-xs font-bold text-slate-400',
      hidePrefix = false,
      className = '',
      placeholder = '0',
      ...rest
    },
    ref,
  ) {
    const displayValue = formatRupiahInput(value, { showZero });

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const digits = extractRupiahDigits(e.target.value);
      const numeric = digits ? parseInt(digits, 10) : 0;
      onValueChange(numeric, digits);
    };

    if (hidePrefix) {
      return (
        <input
          ref={ref}
          type="text"
          inputMode="numeric"
          placeholder={placeholder}
          value={displayValue}
          onChange={handleChange}
          className={`tabular-nums ${className}`}
          {...rest}
        />
      );
    }

    return (
      <div className={`relative ${containerClassName}`}>
        <span
          aria-hidden="true"
          className={`absolute top-1/2 -translate-y-1/2 pointer-events-none select-none ${prefixClassName}`}
        >
          Rp
        </span>
        <input
          ref={ref}
          type="text"
          inputMode="numeric"
          placeholder={placeholder}
          value={displayValue}
          onChange={handleChange}
          className={`tabular-nums ${className}`}
          {...rest}
        />
      </div>
    );
  },
);

export default CurrencyInput;
