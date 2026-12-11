'use client';

import React from 'react';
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
  const hasControls =
    onSearchChange !== undefined ||
    children !== undefined ||
    rightSlot !== undefined ||
    onReset !== undefined;

  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden ${className}`}
    >
      {tabs && tabs.length > 0 && onTabChange && (
        <div
          role="tablist"
          className="flex items-center gap-1 px-3 pt-1 border-b border-slate-200 overflow-x-auto custom-scrollbar"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onTabChange(tab.id)}
                className={`relative px-3 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                  isActive
                    ? 'text-blue-600'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                      isActive
                        ? 'bg-blue-50 text-blue-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
                {isActive && (
                  <span
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 rounded-t-full"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {hasControls && (
        <div className="p-3 sm:px-4 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            {onSearchChange !== undefined && (
              <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchValue ?? ''}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-lg pl-9 pr-8 py-1.5 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 outline-none transition-colors"
                />
                {searchValue && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {children}

            {onReset && (
              <button
                type="button"
                onClick={onReset}
                disabled={!hasActiveFilters}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filter
              </button>
            )}
          </div>

          {rightSlot && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {rightSlot}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
