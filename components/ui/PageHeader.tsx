'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: BreadcrumbItem[];
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  badge?: React.ReactNode;
  leadingVisual?: React.ReactNode;
}

export default function PageHeader({
  title,
  subtitle,
  breadcrumbs,
  meta,
  actions,
  badge,
  leadingVisual,
}: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-2">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1 text-xs text-slate-500"
        >
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={`${crumb.label}-${idx}`}>
                {idx > 0 && (
                  <ChevronRight
                    className="w-3.5 h-3.5 text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
                )}
                {crumb.href && !isLast ? (
                  <Link
                    href={crumb.href}
                    className="inline-flex items-center min-h-[36px] sm:min-h-[28px] px-1 -mx-1 rounded hover:text-slate-900 transition-colors font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span
                    aria-current={isLast ? 'page' : undefined}
                    className={
                      isLast
                        ? 'text-slate-800 font-semibold'
                        : 'text-slate-600 font-medium'
                    }
                  >
                    {crumb.label}
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </nav>
      )}

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-[min(100%,280px)] flex-1 flex items-center gap-3.5">
          {leadingVisual && <div className="shrink-0">{leadingVisual}</div>}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight break-words">
                {title}
              </h1>
              {badge}
            </div>
            {subtitle && (
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5 break-words">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {(meta || actions) && (
          <div className="max-w-full flex flex-wrap items-center gap-2.5">
            {meta && (
              <div className="text-xs text-slate-500 font-medium tabular-nums">
                {meta}
              </div>
            )}
            {actions && (
              <div className="flex flex-wrap items-center gap-2">{actions}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
