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
          <div
            className={`overflow-x-auto custom-scrollbar ${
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
                                <ArrowUp className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              ) : sortDir === 'desc' ? (
                                <ArrowDown className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              ) : (
                                <ArrowUpDown className="w-3 h-3 text-slate-300 shrink-0" />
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

              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-slate-500">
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
                    className="bg-white border border-slate-200 rounded-md px-2 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
                  >
                    {pageSizeOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="inline-flex items-center gap-1">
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
                    className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2 font-semibold text-slate-700 tabular-nums">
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
                    className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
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
