'use client';

import React, { useCallback, useId, useRef, useState } from 'react';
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
  accent: 'text-blue-700',
  success: 'text-emerald-700',
  warning: 'text-amber-800',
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
  const idPrefix = useId();
  const [internalTab, setInternalTab] = useState<string>(
    defaultTab ?? tabs?.[0]?.id ?? '',
  );
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const currentTab = controlledTab ?? internalTab;

  const handleSelectTab = useCallback(
    (id: string) => {
      if (onTabChange) onTabChange(id);
      else setInternalTab(id);
    },
    [onTabChange],
  );

  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
      if (!tabs || tabs.length === 0) return;
      let nextIdx = idx;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft')
        nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      else return;

      e.preventDefault();
      const nextTab = tabs[nextIdx];
      handleSelectTab(nextTab.id);
      const btn = tabRefs.current[nextTab.id];
      if (btn) {
        btn.focus();
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    },
    [tabs, handleSelectTab],
  );

  const currentTabObj = tabs?.find((t) => t.id === currentTab) ?? tabs?.[0];

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      <div className="space-y-2.5">
        {backHref ? (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-2 -ml-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
        ) : null}

        <PageHeader
          breadcrumbs={breadcrumbs}
          title={title}
          subtitle={subtitle}
          badge={statusBadge}
          leadingVisual={leadingVisual}
          actions={actions}
        />
      </div>

      {summaryCards && summaryCards.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {summaryCards.map((card, idx) => (
            <div
              key={`${card.label}-${idx}`}
              className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-3.5"
            >
              <p className="text-xs font-semibold text-slate-600">
                {card.label}
              </p>
              <div
                className={`text-lg sm:text-xl font-bold mt-1 tabular-nums ${
                  VALUE_TONE_CLASS[card.tone ?? 'default']
                }`}
              >
                {card.value}
              </div>
              {card.hint ? (
                <p
                  className="text-xs text-slate-600 mt-1 break-words"
                  title={card.hint}
                >
                  {card.hint}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {tabs && tabs.length > 0 ? (
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="Bagian detail dokumen"
            className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto custom-scrollbar"
          >
            {tabs.map((tab, idx) => {
              const isActive = tab.id === currentTabObj?.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  id={`${idPrefix}-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => handleSelectTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`relative min-h-[44px] px-3.5 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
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

          {currentTabObj ? (
            <div
              role="tabpanel"
              aria-labelledby={`${idPrefix}-tab-${currentTabObj.id}`}
            >
              {currentTabObj.content}
            </div>
          ) : null}
        </div>
      ) : null}

      {children}
    </div>
  );
}
