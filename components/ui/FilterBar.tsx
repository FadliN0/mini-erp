'use client';

import React, { useCallback, useRef } from 'react';
import { RotateCcw, Search, X } from 'lucide-react';

export interface FilterTab {
  id: string;
  label: string;
  count?: number;
}

interface FilterBarProps {
  tabs?: FilterTab[];
  activeTab?: string;
  onTabChange?: (id: string) => void;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  hasActiveFilters?: boolean;
  onReset?: () => void;
  children?: React.ReactNode;
  rightSlot?: React.ReactNode;
  className?: string;
}

export default function FilterBar({
  tabs,
  activeTab,
  onTabChange,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Cari data...',
  hasActiveFilters = false,
  onReset,
  children,
  rightSlot,
  className = '',
}: FilterBarProps) {
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
      if (!tabs || tabs.length === 0 || !onTabChange) return;
      let nextIdx = idx;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft')
        nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      else return;

      e.preventDefault();
      const nextTab = tabs[nextIdx];
      onTabChange(nextTab.id);
      const btn = tabRefs.current[nextTab.id];
      if (btn) {
        btn.focus();
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    },
    [tabs, onTabChange],
  );

  const hasControls =
    onSearchChange !== undefined ||
    children !== undefined ||
    rightSlot !== undefined ||
    onReset !== undefined;

  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden ${className}`}
    >
      {tabs && tabs.length > 0 && onTabChange ? (
        <div
          role="tablist"
          aria-label="Filter kategori"
          className="flex items-center gap-1 px-3 pt-1 border-b border-slate-200 overflow-x-auto custom-scrollbar"
        >
          {tabs.map((tab, idx) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                onClick={() => onTabChange(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`relative min-h-[44px] px-3 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                  isActive
                    ? 'text-blue-700'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined ? (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                      isActive
                        ? 'bg-blue-50 text-blue-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                ) : null}
                {isActive ? (
                  <span
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 rounded-t-full"
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {hasControls ? (
        <div className="p-3 sm:px-4 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            {onSearchChange !== undefined ? (
              <div className="relative flex-1 min-w-[min(100%,220px)] sm:max-w-xs">
                <Search
                  className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label={searchPlaceholder}
                  value={searchValue ?? ''}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full min-h-[44px] sm:min-h-[38px] bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-lg pl-9 pr-11 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-500 outline-none transition-colors"
                />
                {searchValue ? (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ) : null}

            {children}

            {onReset ? (
              <button
                type="button"
                onClick={onReset}
                disabled={!hasActiveFilters}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Reset Filter</span>
              </button>
            ) : null}
          </div>

          {rightSlot ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {rightSlot}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
