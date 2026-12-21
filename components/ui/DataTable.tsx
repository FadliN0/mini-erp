'use client';

import React, { useState } from 'react';
import {
  useTable,
  flexRender,
  tableFeatures,
  rowSortingFeature,
  rowPaginationFeature,
  createSortedRowModel,
  createPaginatedRowModel,
  sortFns,
  type ColumnDef,
  type RowData,
  type SortingState,
  type PaginationState,
  type OnChangeFn,
} from '@tanstack/react-table';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import EmptyState from './EmptyState';

export interface ErpColumnMeta {
  align?: 'left' | 'center' | 'right';
  numeric?: boolean;
  headerClassName?: string;
  cellClassName?: string;
}

export const erpTableFeatures = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns,
  columnMeta: {} as ErpColumnMeta,
});

export type ErpTableFeatures = typeof erpTableFeatures;

export type DataTableColumnDef<
  TData extends RowData,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  TValue = any,
> = ColumnDef<ErpTableFeatures, TData, TValue>;

export interface DataTableProps<TData extends RowData> {
  data: TData[];
  columns: DataTableColumnDef<TData>[];
  getRowId?: (originalRow: TData, index: number) => string;
  // Pagination
  enablePagination?: boolean;
  pageSize?: number;
  pageSizeOptions?: number[];
  manualPagination?: boolean;
  totalRows?: number;
  pageIndex?: number;
  onPaginationChange?: (next: PaginationState) => void;
  // Sorting
  enableSorting?: boolean;
  manualSorting?: boolean;
  sorting?: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
  initialSorting?: SortingState;
  // Expandable rows
  isRowExpanded?: (row: TData) => boolean;
  renderExpandedRow?: (row: TData) => React.ReactNode;
  // Styling & extras
  minWidthClass?: string;
  maxHeightClass?: string;
  stickyHeader?: boolean;
  rowClassName?: (row: TData) => string;
  onRowClick?: (row: TData) => void;
  renderMobileCard?: (row: TData) => React.ReactNode;
  mobileCardMode?: 'auto' | 'none';
  tableAriaLabel?: string;
  footer?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  emptyIcon?: React.ReactNode;
  className?: string;
}

function alignClass(align?: 'left' | 'center' | 'right'): string {
  if (align === 'right') return 'text-right';
  if (align === 'center') return 'text-center';
  return 'text-left';
}

export default function DataTable<TData extends RowData>({
  data,
  columns,
  getRowId,
  enablePagination = true,
  pageSize = 25,
  pageSizeOptions = [10, 25, 50],
  manualPagination = false,
  totalRows,
  pageIndex: controlledPageIndex,
  onPaginationChange,
  enableSorting = true,
  manualSorting = false,
  sorting: controlledSorting,
  onSortingChange,
  initialSorting = [],
  isRowExpanded,
  renderExpandedRow,
  minWidthClass = 'min-w-[640px]',
  maxHeightClass,
  stickyHeader = false,
  rowClassName,
  onRowClick,
  renderMobileCard,
  mobileCardMode = 'auto',
  tableAriaLabel = 'Tabel data',
  footer,
  emptyTitle = 'Belum ada data',
  emptyDescription,
  emptyAction,
  emptyIcon,
  className = '',
}: DataTableProps<TData>) {
  const [internalSorting, setInternalSorting] =
    useState<SortingState>(initialSorting);
  const [internalPagination, setInternalPagination] = useState<PaginationState>({
    pageIndex: controlledPageIndex ?? 0,
    pageSize,
  });

  const activeSorting = controlledSorting ?? internalSorting;
  const activePagination: PaginationState = !enablePagination
    ? {
        pageIndex: 0,
        pageSize: Math.max(data.length, 1),
      }
    : manualPagination
      ? {
          pageIndex: controlledPageIndex ?? internalPagination.pageIndex,
          pageSize,
        }
      : internalPagination;

  const handleSortingChange: OnChangeFn<SortingState> = (updater) => {
    if (onSortingChange) {
      onSortingChange(updater);
    } else {
      setInternalSorting((prev) =>
        typeof updater === 'function' ? updater(prev) : updater,
      );
    }
  };

  const handlePaginationChange: OnChangeFn<PaginationState> = (updater) => {
    const next =
      typeof updater === 'function' ? updater(activePagination) : updater;
    if (onPaginationChange) {
      onPaginationChange(next);
    } else {
      setInternalPagination(next);
    }
  };

  const effectiveTotal = totalRows ?? data.length;
  const pageCount = Math.max(
    1,
    Math.ceil(effectiveTotal / Math.max(1, activePagination.pageSize)),
  );

  const table = useTable({
    features: erpTableFeatures,
    data,
    columns,
    getRowId,
    enableSorting,
    manualSorting,
    manualPagination,
    rowCount: manualPagination ? effectiveTotal : undefined,
    state: {
      sorting: activeSorting,
      pagination: activePagination,
    },
    onSortingChange: handleSortingChange,
    onPaginationChange: handlePaginationChange,
  });

  const rows = table.getRowModel().rows;
  const currentPageIndex = activePagination.pageIndex;
  const currentPageSize = activePagination.pageSize;
  const rangeStart =
    effectiveTotal === 0 ? 0 : currentPageIndex * currentPageSize + 1;
  const rangeEnd = Math.min(
    effectiveTotal,
    (currentPageIndex + 1) * currentPageSize,
  );
  const canPrev = currentPageIndex > 0;
  const canNext = currentPageIndex + 1 < pageCount;

  const showPaginationBar =
    enablePagination && (effectiveTotal > pageSizeOptions[0] || manualPagination);

  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden ${className}`}
    >
      {rows.length === 0 ? (
        <EmptyState
          icon={emptyIcon}
          title={emptyTitle}
          description={emptyDescription}
          action={emptyAction}
        />
      ) : (
        <>
          {/* Tampilan Kartu Mobile Otomatis / Kustom (< md) */}
          {mobileCardMode !== 'none' ? (
            <div className="md:hidden divide-y divide-slate-200">
              {rows.map((row) => {
                const expanded =
                  isRowExpanded && renderExpandedRow
                    ? isRowExpanded(row.original)
                    : false;
                const customCls = rowClassName
                  ? rowClassName(row.original)
                  : '';

                if (renderMobileCard) {
                  return (
                    <div
                      key={row.id}
                      onClick={
                        onRowClick ? () => onRowClick(row.original) : undefined
                      }
                      className={`${onRowClick ? 'cursor-pointer' : ''} ${customCls}`}
                    >
                      {renderMobileCard(row.original)}
                      {expanded && renderExpandedRow ? (
                        <div className="border-t border-slate-200 bg-slate-50/90">
                          {renderExpandedRow(row.original)}
                        </div>
                      ) : null}
                    </div>
                  );
                }

                const cells = row.getAllCells();
                const controlCells = cells.filter(
                  (c) =>
                    c.column.id === 'select' ||
                    c.column.id === 'expand' ||
                    c.column.id === 'actions' ||
                    c.column.id === 'action',
                );
                const dataCells = cells.filter(
                  (c) =>
                    c.column.id !== 'select' &&
                    c.column.id !== 'expand' &&
                    c.column.id !== 'actions' &&
                    c.column.id !== 'action',
                );
                const primaryCell = dataCells[0];
                const secondaryCells = dataCells.slice(1);
                const leadingControls = controlCells.filter(
                  (c) => c.column.id === 'select' || c.column.id === 'expand',
                );
                const trailingActions = controlCells.filter(
                  (c) => c.column.id === 'actions' || c.column.id === 'action',
                );

                return (
                  <article
                    key={row.id}
                    onClick={
                      onRowClick ? () => onRowClick(row.original) : undefined
                    }
                    className={`p-3.5 space-y-2.5 bg-white ${
                      onRowClick ? 'cursor-pointer' : ''
                    } ${customCls}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        {leadingControls.map((cell) => (
                          <div key={cell.id} className="shrink-0">
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext(),
                            )}
                          </div>
                        ))}
                        {primaryCell ? (
                          <div className="min-w-0 flex-1">
                            {flexRender(
                              primaryCell.column.columnDef.cell,
                              primaryCell.getContext(),
                            )}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {secondaryCells.length > 0 ? (
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 pt-1 text-xs">
                        {secondaryCells.map((cell) => {
                          const rawHeader = cell.column.columnDef.header;
                          const headerLabel =
                            typeof rawHeader === 'string' ? rawHeader : '';
                          return (
                            <div key={cell.id} className="min-w-0 space-y-0.5">
                              {headerLabel ? (
                                <dt className="text-[11px] font-medium text-slate-600 truncate">
                                  {headerLabel}
                                </dt>
                              ) : null}
                              <dd className="text-slate-800 break-words">
                                {flexRender(
                                  cell.column.columnDef.cell,
                                  cell.getContext(),
                                )}
                              </dd>
                            </div>
                          );
                        })}
                      </dl>
                    ) : null}

                    {trailingActions.length > 0 ? (
                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
                        {trailingActions.map((cell) => (
                          <div key={cell.id}>
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext(),
                            )}
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {expanded && renderExpandedRow ? (
                      <div className="pt-2 border-t border-slate-200 -mx-3.5 -mb-3.5 bg-slate-50/90">
                        {renderExpandedRow(row.original)}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : null}

          <div
            tabIndex={0}
            role="region"
            aria-label={tableAriaLabel}
            className={`${
              mobileCardMode !== 'none' ? 'hidden md:block' : 'block'
            } overflow-x-auto custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
              maxHeightClass ? `overflow-y-auto ${maxHeightClass}` : ''
            }`}
          >
            <table className={`erp-table ${minWidthClass}`}>
              <thead className={stickyHeader ? 'sticky top-0 z-10' : undefined}>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => {
                      const meta = header.column.columnDef.meta;
                      const canSort =
                        enableSorting && header.column.getCanSort();
                      const sortDir = header.column.getIsSorted();
                      const align = alignClass(meta?.align);

                      return (
                        <th
                          key={header.id}
                          className={`${align} ${meta?.headerClassName ?? ''}`}
                        >
                          {header.isPlaceholder ? null : canSort ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className={`inline-flex items-center gap-1 hover:text-slate-800 transition-colors select-none ${
                                meta?.align === 'right'
                                  ? 'flex-row-reverse'
                                  : ''
                              }`}
                            >
                              <span>
                                {flexRender(
                                  header.column.columnDef.header,
                                  header.getContext(),
                                )}
                              </span>
                              {sortDir === 'asc' ? (
                                <ArrowUp className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                              ) : sortDir === 'desc' ? (
                                <ArrowDown className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                              ) : (
                                <ArrowUpDown className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
                              )}
                            </button>
                          ) : (
                            flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )
                          )}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>

              <tbody>
                {rows.map((row) => {
                  const expanded =
                    isRowExpanded && renderExpandedRow
                      ? isRowExpanded(row.original)
                      : false;
                  const customCls = rowClassName
                    ? rowClassName(row.original)
                    : '';

                  return (
                    <React.Fragment key={row.id}>
                      <tr
                        onClick={
                          onRowClick ? () => onRowClick(row.original) : undefined
                        }
                        className={`${
                          onRowClick ? 'cursor-pointer' : ''
                        } ${customCls}`}
                      >
                        {row.getAllCells().map((cell) => {
                          const meta = cell.column.columnDef.meta;
                          return (
                            <td
                              key={cell.id}
                              className={`${alignClass(meta?.align)} ${
                                meta?.numeric ? 'tabular-nums' : ''
                              } ${meta?.cellClassName ?? ''}`}
                            >
                              {flexRender(
                                cell.column.columnDef.cell,
                                cell.getContext(),
                              )}
                            </td>
                          );
                        })}
                      </tr>

                      {expanded && renderExpandedRow && (
                        <tr className="bg-slate-50/90 hover:bg-slate-50/90">
                          <td
                            colSpan={row.getAllCells().length}
                            className="p-0 border-b border-slate-200"
                          >
                            {renderExpandedRow(row.original)}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>

              {footer && <tfoot>{footer}</tfoot>}
            </table>
          </div>

          {showPaginationBar && (
            <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-slate-600">
              <div className="tabular-nums">
                Menampilkan{' '}
                <span className="font-semibold text-slate-900">
                  {rangeStart}–{rangeEnd}
                </span>{' '}
                dari{' '}
                <span className="font-semibold text-slate-900">
                  {effectiveTotal}
                </span>{' '}
                data
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-slate-600">
                  <span>Baris:</span>
                  <select
                    aria-label="Jumlah baris per halaman"
                    value={currentPageSize}
                    onChange={(e) => {
                      const nextSize = Number(e.target.value);
                      handlePaginationChange({
                        pageIndex: 0,
                        pageSize: nextSize,
                      });
                    }}
                    className="min-h-[40px] sm:min-h-[34px] bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    {pageSizeOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canPrev}
                    onClick={() =>
                      handlePaginationChange({
                        pageIndex: Math.max(0, currentPageIndex - 1),
                        pageSize: currentPageSize,
                      })
                    }
                    aria-label="Halaman sebelumnya"
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span className="px-2 font-semibold text-slate-800 tabular-nums">
                    {currentPageIndex + 1} / {pageCount}
                  </span>
                  <button
                    type="button"
                    disabled={!canNext}
                    onClick={() =>
                      handlePaginationChange({
                        pageIndex: Math.min(pageCount - 1, currentPageIndex + 1),
                        pageSize: currentPageSize,
                      })
                    }
                    aria-label="Halaman berikutnya"
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
