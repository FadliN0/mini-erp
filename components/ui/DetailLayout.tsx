'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import PageHeader, { type BreadcrumbItem } from './PageHeader';

export interface DetailSummaryCard {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: 'default' | 'accent' | 'success' | 'warning' | 'danger';
}

export interface DetailTabItem {
  id: string;
  label: string;
  count?: number;
  content: React.ReactNode;
}

interface DetailLayoutProps {
  breadcrumbs?: BreadcrumbItem[];
  backHref?: string;
  backLabel?: string;
  title: string;
  subtitle?: string;
  statusBadge?: React.ReactNode;
  leadingVisual?: React.ReactNode;
  actions?: React.ReactNode;
  summaryCards?: DetailSummaryCard[];
  tabs?: DetailTabItem[];
  activeTab?: string;
  onTabChange?: (id: string) => void;
  defaultTab?: string;
  children?: React.ReactNode;
}

const VALUE_TONE_CLASS: Record<
  NonNullable<DetailSummaryCard['tone']>,
  string
> = {
  default: 'text-slate-900',
  accent: 'text-blue-600',
  success: 'text-emerald-700',
  warning: 'text-amber-700',
  danger: 'text-rose-700',
};

export default function DetailLayout({
  breadcrumbs,
  backHref,
  backLabel = 'Kembali',
  title,
  subtitle,
  statusBadge,
  leadingVisual,
  actions,
  summaryCards,
  tabs,
  activeTab: controlledTab,
  onTabChange,
  defaultTab,
  children,
}: DetailLayoutProps) {
  const [internalTab, setInternalTab] = useState<string>(
    defaultTab ?? tabs?.[0]?.id ?? '',
  );
  const currentTab = controlledTab ?? internalTab;

  const handleSelectTab = (id: string) => {
    if (onTabChange) onTabChange(id);
    else setInternalTab(id);
  };

  const currentTabObj = tabs?.find((t) => t.id === currentTab) ?? tabs?.[0];

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      <div className="space-y-3">
        {backHref && (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {backLabel}
          </Link>
        )}

        <PageHeader
          breadcrumbs={breadcrumbs}
          title={title}
          subtitle={subtitle}
          badge={statusBadge}
          leadingVisual={leadingVisual}
          actions={actions}
        />
      </div>

      {summaryCards && summaryCards.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {summaryCards.map((card, idx) => (
            <div
              key={`${card.label}-${idx}`}
              className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-3.5"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {card.label}
              </p>
              <div
                className={`text-lg sm:text-xl font-bold mt-1 tabular-nums ${
                  VALUE_TONE_CLASS[card.tone ?? 'default']
                }`}
              >
                {card.value}
              </div>
              {card.hint && (
                <p className="text-[11px] text-slate-400 mt-1 truncate">
                  {card.hint}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {tabs && tabs.length > 0 && (
        <div className="space-y-4">
          <div
            role="tablist"
            className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto custom-scrollbar"
          >
            {tabs.map((tab) => {
              const isActive = tab.id === currentTabObj?.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`relative px-3.5 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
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

          {currentTabObj && <div>{currentTabObj.content}</div>}
        </div>
      )}

      {children}
    </div>
  );
}
