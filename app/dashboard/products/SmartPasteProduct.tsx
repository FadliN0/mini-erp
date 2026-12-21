'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Modal from '@/components/ui/Modal';
import {
  applySmartPasteAction,
  previewSmartPasteAction,
  type SmartPasteItem,
  type SmartPasteReviewRow,
} from './actions';
import { getErrorMessage } from '@/lib/errors';
import { fmtRp } from '@/lib/format';
import { useToast } from '@/components/ui/Alert';

type ParsedRowWithLine = SmartPasteItem & {
  rowId: number;
  lineNumber: number;
};

type DuplicateCodeInfo = {
  normalizedCode: string;
  displayCode: string;
  lineNumbers: number[];
};

type PreviewState = {
  newItems: SmartPasteItem[];
  identicalCount: number;
  reviewItems: SmartPasteReviewRow[];
};

type SummaryState = {
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
};

type ReviewDecision = 'skip' | 'update';
type GridFilter = 'all' | 'review' | 'new' | 'identical';

type UnifiedGridRow =
  | {
      kind: 'review';
      rowId: number;
      lineNumber: number;
      review: SmartPasteReviewRow;
    }
  | {
      kind: 'new';
      rowId: number;
      lineNumber: number;
      item: SmartPasteItem;
    }
  | {
      kind: 'identical';
      rowId: number;
      lineNumber: number;
      item: SmartPasteItem;
    };

const nativeSwitchAttr: Record<string, string> = { switch: '' };

function normalizeCodeKey(code: string): string {
  return code.trim().toUpperCase();
}

function isLikelyHeaderRow(col0: string, col1: string): boolean {
  const c0 = col0.trim().toLowerCase();
  const c1 = col1.trim().toLowerCase();
  const codeHeader =
    /^(part[\s_-]*code|part[\s_-]*no\.?|part[\s_-]*number|kode([\s_-]*(part|barang|produk))?)$/.test(
      c0,
    );
  const nameHeader =
    /^(part[\s_-]*name|nama([\s_-]*(part|barang|produk))?|description|deskripsi)$/.test(
      c1,
    );
  return codeHeader && nameHeader;
}

function parsePastedRows(raw: string): {
  rows: ParsedRowWithLine[];
  skippedHeader: boolean;
} {
  const lines = raw.split(/\r?\n/);
  const rows: ParsedRowWithLine[] = [];
  let skippedHeader = false;
  let checkedFirstNonEmpty = false;
  let seq = 1;

  lines.forEach((rawLine, index) => {
    if (rawLine.trim() === '') return;

    let cols = rawLine.split('\t');
    if (cols.length < 2) cols = rawLine.split('|');
    if (cols.length < 2) cols = rawLine.split(';');
    if (cols.length < 2) cols = rawLine.split(',');

    const part_code = cols[0]?.trim() || '';
    const part_name = cols[1]?.trim() || '';

    if (!checkedFirstNonEmpty) {
      checkedFirstNonEmpty = true;
      if (isLikelyHeaderRow(part_code, part_name)) {
        skippedHeader = true;
        return;
      }
    }

    const col2 = cols[2]?.trim() || '';
    const col3 = cols[3]?.trim() || '';
    const isUnitThenPrice =
      col2 !== '' &&
      !/\d/.test(col2) &&
      /\d/.test(col3) &&
      !/[a-z]/i.test(col3.replace(/rp|idr/gi, ''));
    const rawPrice = isUnitThenPrice ? col3 : col2;
    const rawUnit = isUnitThenPrice ? col2 : col3;
    const price = Number(rawPrice.replace(/[^0-9]/g, '')) || 0;
    const unit = rawUnit || 'PCS';
    const remark = cols[4]?.trim() || '';

    if (part_code !== '' && part_name !== '') {
      rows.push({
        rowId: seq++,
        lineNumber: index + 1,
        part_code,
        part_name,
        price,
        unit,
        remark,
      });
    }
  });

  return { rows, skippedHeader };
}

function findDuplicates(rows: ParsedRowWithLine[]): DuplicateCodeInfo[] {
  const grouped = new Map<
    string,
    { displayCode: string; lineNumbers: number[] }
  >();

  for (const row of rows) {
    const norm = normalizeCodeKey(row.part_code);
    const existing = grouped.get(norm);
    if (existing) {
      existing.lineNumbers.push(row.lineNumber);
    } else {
      grouped.set(norm, {
        displayCode: row.part_code.trim(),
        lineNumbers: [row.lineNumber],
      });
    }
  }

  const duplicates: DuplicateCodeInfo[] = [];
  for (const [normalizedCode, info] of grouped.entries()) {
    if (info.lineNumbers.length > 1) {
      duplicates.push({
        normalizedCode,
        displayCode: info.displayCode,
        lineNumbers: info.lineNumbers,
      });
    }
  }
  return duplicates;
}

function GridDiffCell({
  dbValue,
  pasteValue,
  isDiff,
  align = 'left',
  mono = false,
  tabular = false,
}: {
  dbValue: string;
  pasteValue: string;
  isDiff: boolean;
  align?: 'left' | 'right' | 'center';
  mono?: boolean;
  tabular?: boolean;
}) {
  const alignClass =
    align === 'right'
      ? 'text-right items-end'
      : align === 'center'
        ? 'text-center items-center'
        : 'text-left items-start';
  const fontClass = `${mono ? 'font-mono' : ''} ${tabular ? 'tabular-nums' : ''}`;

  if (!isDiff) {
    return (
      <span
        className={`block text-[13px] text-slate-600 break-words ${fontClass}`}
      >
        {dbValue || '-'}
      </span>
    );
  }

  return (
    <div
      className={`inline-flex flex-col gap-0.5 rounded-r-md border-l-2 border-amber-500 bg-amber-50/80 px-2.5 py-1 max-w-full ${alignClass}`}
      title={`Nilai di database: ${dbValue || '-'} → Nilai paste: ${pasteValue || '-'}`}
    >
      <span
        className={`text-[11px] leading-tight text-slate-600 line-through decoration-slate-300 break-words ${fontClass}`}
      >
        {dbValue || '-'}
      </span>
      <span
        className={`text-xs leading-tight font-bold text-slate-900 break-words ${fontClass}`}
      >
        <span className="text-amber-600 mr-1" aria-hidden="true">
          →
        </span>
        {pasteValue || '-'}
      </span>
    </div>
  );
}

export default function SmartPasteProduct() {
  const toast = useToast();
  const router = useRouter();
  const updateAllSwitchId = useId();
  const pasteBoxRef = useRef<HTMLTextAreaElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [skippedHeaderNote, setSkippedHeaderNote] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [parsedRows, setParsedRows] = useState<ParsedRowWithLine[]>([]);
  const [duplicateErrors, setDuplicateErrors] = useState<DuplicateCodeInfo[]>(
    [],
  );
  const [previewData, setPreviewData] = useState<PreviewState | null>(null);
  const [reviewDecisions, setReviewDecisions] = useState<
    Record<string, ReviewDecision>
  >({});
  const [activeFilter, setActiveFilter] = useState<GridFilter>('all');
  const [summaryResult, setSummaryResult] = useState<SummaryState | null>(null);

  const [isChecking, setIsChecking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const hasGridData = parsedRows.length > 0;

  useEffect(() => {
    if (isOpen && !hasGridData && !summaryResult) {
      const timer = setTimeout(() => {
        pasteBoxRef.current?.focus();
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [isOpen, hasGridData, summaryResult]);

  const resetAllState = () => {
    setPastedText('');
    setSkippedHeaderNote(false);
    setErrorMessage(null);
    setParsedRows([]);
    setDuplicateErrors([]);
    setPreviewData(null);
    setReviewDecisions({});
    setActiveFilter('all');
    setSummaryResult(null);
    setIsChecking(false);
    setIsSaving(false);
  };

  // Batal membatalkan seluruh proses tanpa menyimpan data sebagian
  const handleCancelAll = () => {
    if (isSaving) return;
    resetAllState();
    setIsOpen(false);
  };

  const evaluateRows = async (rows: ParsedRowWithLine[]) => {
    setErrorMessage(null);
    setParsedRows(rows);
    setActiveFilter('all');

    if (rows.length === 0) {
      setDuplicateErrors([]);
      setPreviewData(null);
      setReviewDecisions({});
      return;
    }

    const duplicates = findDuplicates(rows);
    if (duplicates.length > 0) {
      setDuplicateErrors(duplicates);
      setPreviewData(null);
      setReviewDecisions({});
      return;
    }

    setDuplicateErrors([]);
    setIsChecking(true);
    try {
      const payload: SmartPasteItem[] = rows.map(
        ({ part_code, part_name, price, unit, remark }) => ({
          part_code,
          part_name,
          price,
          unit,
          remark,
        }),
      );

      const res = await previewSmartPasteAction(payload);
      if (!res.success) {
        setErrorMessage(res.error);
        setPreviewData(null);
        return;
      }

      // Default seluruh baris Bentrok / Perlu Review adalah Lewati ('skip')
      const initialDecisions: Record<string, ReviewDecision> = {};
      for (const reviewRow of res.reviewItems) {
        initialDecisions[reviewRow.productId] = 'skip';
      }

      setPreviewData({
        newItems: res.newItems,
        identicalCount: res.identicalCount,
        reviewItems: res.reviewItems,
      });
      setReviewDecisions(initialDecisions);
    } catch (err) {
      setErrorMessage(getErrorMessage(err));
      setPreviewData(null);
    } finally {
      setIsChecking(false);
    }
  };

  const handleProcessText = async (rawText: string) => {
    setPastedText(rawText);
    setSummaryResult(null);
    const { rows, skippedHeader } = parsePastedRows(rawText);
    setSkippedHeaderNote(skippedHeader);

    if (rows.length === 0) {
      setParsedRows([]);
      setDuplicateErrors([]);
      setPreviewData(null);
      setErrorMessage(
        'Format data belum terbaca. Pastikan tiap baris minimal berisi Part Code dan Nama Part.',
      );
      return;
    }

    await evaluateRows(rows);
  };

  const handleInstantPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const clip = e.clipboardData.getData('text');
    if (clip && clip.trim() !== '') {
      e.preventDefault();
      void handleProcessText(clip);
    }
  };

  const handleRemoveRow = (rowId: number) => {
    if (isChecking || isSaving) return;
    const remaining = parsedRows.filter((r) => r.rowId !== rowId);
    void evaluateRows(remaining);
  };

  const reviewItems = useMemo(
    () => previewData?.reviewItems ?? [],
    [previewData],
  );
  const newItems = useMemo(() => previewData?.newItems ?? [], [previewData]);
  const identicalCount = previewData?.identicalCount ?? 0;

  const unifiedRows = useMemo<UnifiedGridRow[]>(() => {
    if (!previewData) return [];

    const reviewMap = new Map<string, SmartPasteReviewRow>();
    for (const r of previewData.reviewItems) {
      reviewMap.set(normalizeCodeKey(r.paste.part_code), r);
    }

    const newSet = new Set<string>(
      previewData.newItems.map((item) => normalizeCodeKey(item.part_code)),
    );

    return parsedRows.map((row) => {
      const key = normalizeCodeKey(row.part_code);
      const review = reviewMap.get(key);
      if (review) {
        return {
          kind: 'review',
          rowId: row.rowId,
          lineNumber: row.lineNumber,
          review,
        };
      }
      if (newSet.has(key)) {
        return {
          kind: 'new',
          rowId: row.rowId,
          lineNumber: row.lineNumber,
          item: {
            part_code: row.part_code,
            part_name: row.part_name,
            price: row.price,
            unit: row.unit,
            remark: row.remark,
          },
        };
      }
      return {
        kind: 'identical',
        rowId: row.rowId,
        lineNumber: row.lineNumber,
        item: {
          part_code: row.part_code,
          part_name: row.part_name,
          price: row.price,
          unit: row.unit,
          remark: row.remark,
        },
      };
    });
  }, [parsedRows, previewData]);

  const visibleRows = useMemo(() => {
    if (activeFilter === 'all') return unifiedRows;
    return unifiedRows.filter((r) => r.kind === activeFilter);
  }, [unifiedRows, activeFilter]);

  const selectedUpdateRows = reviewItems.filter(
    (item) => reviewDecisions[item.productId] === 'update',
  );
  const skippedReviewCount = reviewItems.length - selectedUpdateRows.length;
  const totalSkippedCount = identicalCount + skippedReviewCount;

  const isUpdateAllChecked =
    reviewItems.length > 0 &&
    reviewItems.every((item) => reviewDecisions[item.productId] === 'update');

  const handleToggleUpdateAll = (checked: boolean) => {
    const nextDecision: ReviewDecision = checked ? 'update' : 'skip';
    const updated: Record<string, ReviewDecision> = {};
    for (const item of reviewItems) {
      updated[item.productId] = nextDecision;
    }
    setReviewDecisions(updated);
  };

  const handleRowDecisionToggle = (productId: string) => {
    setReviewDecisions((prev) => ({
      ...prev,
      [productId]: prev[productId] === 'update' ? 'skip' : 'update',
    }));
  };

  const handleConfirmApply = async () => {
    if (!previewData || duplicateErrors.length > 0) return;

    setIsSaving(true);
    try {
      const updatesPayload = selectedUpdateRows.map((row) => ({
        id: row.productId,
        part_name: row.paste.part_name,
        unit: row.paste.unit,
        price: row.paste.price,
        remark: row.paste.remark,
      }));

      const res = await applySmartPasteAction({
        newItems: previewData.newItems,
        updates: updatesPayload,
        skippedCount: totalSkippedCount,
      });

      if (!res.success) {
        throw new Error(res.error);
      }

      const summaryText = `${res.insertedCount} item baru tersimpan, ${res.updatedCount} item diperbarui, ${res.skippedCount} item dilewati.`;
      toast.success(summaryText, 'Smart Paste Selesai');

      setSummaryResult({
        insertedCount: res.insertedCount,
        updatedCount: res.updatedCount,
        skippedCount: res.skippedCount,
      });

      if (res.insertedCount > 0 || res.updatedCount > 0) {
        router.refresh();
      }
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal Menyimpan');
    } finally {
      setIsSaving(false);
    }
  };

  const duplicateCodeKeySet = new Set(
    duplicateErrors.map((d) => d.normalizedCode),
  );

  const confirmButtonLabel = isSaving
    ? 'Memproses...'
    : newItems.length === 0 && selectedUpdateRows.length === 0
      ? 'Selesai (Semua Dilewati)'
      : `Terapkan (${newItems.length} Baru, ${selectedUpdateRows.length} Perbarui)`;

  return (
    <>
      {/* TOMBOL PEMICU */}
      <button
        type="button"
        onClick={() => {
          resetAllState();
          setIsOpen(true);
        }}
        className="flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 py-2.5 rounded-xl shadow-sm shadow-emerald-200 transition-all focus:ring-4 focus:ring-emerald-500/20 active:scale-95 w-full md:w-auto"
      >
        <svg
          className="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
          />
        </svg>
        Smart Paste
      </button>

      {/* MODAL SMART PASTE */}
      <Modal
        isOpen={isOpen}
        onClose={handleCancelAll}
        title="Smart Paste Produk"
        maxWidthClass={
          hasGridData && !summaryResult ? 'md:max-w-6xl' : 'md:max-w-3xl'
        }
        footer={
          summaryResult ? (
            <div className="w-full flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={resetAllState}
                className="btn-secondary"
              >
                Tempel Daftar Lain
              </button>
              <button
                type="button"
                onClick={handleCancelAll}
                className="btn-primary"
              >
                Selesai
              </button>
            </div>
          ) : !hasGridData ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Produk yang sudah terdaftar di master dilindungi dari timpa
                otomatis.
              </p>
              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={handleCancelAll}
                  className="btn-secondary"
                >
                  Batal
                </button>
                {pastedText.trim() !== '' && (
                  <button
                    type="button"
                    onClick={() => void handleProcessText(pastedText)}
                    disabled={isChecking}
                    className="btn-primary"
                  >
                    {isChecking ? 'Mengecek...' : 'Muat ke Tabel'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {duplicateErrors.length > 0 ? (
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-700">
                  <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
                  <span>
                    Selesaikan Part Code ganda terlebih dahulu untuk
                    melanjutkan.
                  </span>
                </div>
              ) : previewData ? (
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <strong className="text-slate-900">{newItems.length}</strong>{' '}
                    baru
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                    <strong className="text-slate-900">
                      {selectedUpdateRows.length}
                    </strong>{' '}
                    diperbarui
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-slate-300" />
                    <strong className="text-slate-700">
                      {totalSkippedCount}
                    </strong>{' '}
                    dilewati
                  </span>
                </div>
              ) : (
                <span className="text-xs text-slate-500">
                  Mencocokkan dengan master produk...
                </span>
              )}

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleCancelAll}
                  disabled={isSaving}
                  className="btn-secondary"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmApply}
                  disabled={
                    duplicateErrors.length > 0 ||
                    !previewData ||
                    isChecking ||
                    isSaving
                  }
                  title="Simpan Item Baru + Terapkan yang Dipilih"
                  className="btn-primary disabled:opacity-50"
                >
                  {confirmButtonLabel}
                </button>
              </div>
            </div>
          )
        }
      >
        {/* KONDISI 1: RINGKASAN SETELAH SELESAI */}
        {summaryResult && (
          <div className="space-y-5 py-2">
            <div className="rounded-2xl bg-white border border-slate-200 p-6 text-center space-y-2.5 shadow-sm">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 mx-auto">
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.5}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              </div>
              <h3 className="text-lg font-black text-slate-900 tracking-tight">
                Smart Paste Selesai
              </h3>
              <p className="text-sm text-slate-600">
                <strong className="text-slate-900">
                  {summaryResult.insertedCount}
                </strong>{' '}
                item baru tersimpan,{' '}
                <strong className="text-slate-900">
                  {summaryResult.updatedCount}
                </strong>{' '}
                item diperbarui,{' '}
                <strong className="text-slate-900">
                  {summaryResult.skippedCount}
                </strong>{' '}
                item dilewati.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-white border border-slate-200 p-4 text-center">
                <div className="text-2xl font-black text-emerald-600 tabular-nums">
                  {summaryResult.insertedCount}
                </div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-1">
                  Baru Tersimpan
                </div>
              </div>
              <div className="rounded-xl bg-white border border-slate-200 p-4 text-center">
                <div className="text-2xl font-black text-amber-600 tabular-nums">
                  {summaryResult.updatedCount}
                </div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-1">
                  Diperbarui
                </div>
              </div>
              <div className="rounded-xl bg-white border border-slate-200 p-4 text-center">
                <div className="text-2xl font-black text-slate-600 tabular-nums">
                  {summaryResult.skippedCount}
                </div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-1">
                  Dilewati
                </div>
              </div>
            </div>
          </div>
        )}

        {/* KONDISI 2: AREA TEMPEL DATA (CORPORATE CLEAN) */}
        {!summaryResult && !hasGridData && (
          <div className="space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-medium"
              >
                <svg
                  className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
              {/* Bar Header Kolom Standar (Responsif di HP: scrollable atau terbungkus rapi) */}
              <div
                tabIndex={0}
                role="region"
                aria-label="Urutan kolom template tempel produk"
                className="overflow-x-auto bg-slate-50 border-b border-slate-200"
              >
                <div className="grid grid-cols-5 min-w-[460px] text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  <div className="px-3.5 py-2.5 border-r border-slate-200/80">
                    Part Code
                  </div>
                  <div className="px-3.5 py-2.5 border-r border-slate-200/80">
                    Nama Part
                  </div>
                  <div className="px-3.5 py-2.5 border-r border-slate-200/80 text-right">
                    Harga
                  </div>
                  <div className="px-3.5 py-2.5 border-r border-slate-200/80 text-center">
                    Satuan
                  </div>
                  <div className="px-3.5 py-2.5">Keterangan</div>
                </div>
              </div>

              {/* Area Paste */}
              <div className="p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100 flex items-center justify-center shrink-0">
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                      />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Tempel Daftar Produk dari Excel atau WhatsApp
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tekan{' '}
                      <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] font-semibold text-slate-700">
                        Ctrl + V
                      </kbd>{' '}
                      di kotak bawah-seluruh baris langsung dicocokkan dengan
                      database.
                    </p>
                  </div>
                </div>

                <textarea
                  ref={pasteBoxRef}
                  aria-label="Tempel data produk dari Excel"
                  onPaste={handleInstantPaste}
                  value={pastedText}
                  onChange={(e) => {
                    setPastedText(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  rows={6}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 font-mono text-xs text-slate-800 placeholder:text-slate-600 focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all whitespace-pre"
                  placeholder={
                    'P550595\tFuel Filter\t145000\tPCS\tDonaldson\n6754-71-6140\tOil Filter\t210000\tPCS\tKomatsu'
                  }
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-0.5">
                  <span>
                    Baris judul Excel dilewati otomatis · Pemisah Tab, |, ;,
                    atau koma
                  </span>
                  <span>Kolom Satuan &amp; Harga dikenali otomatis</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* KONDISI 3: TABEL PRATINJAU TERPADU (PROFESIONAL & RINGKAS) */}
        {!summaryResult && hasGridData && (
          <div className="space-y-3.5">
            {/* Toolbar Atas: Segmented Filter + Kontrol Kanan */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {duplicateErrors.length > 0 ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                  <span className="w-2 h-2 rounded-full bg-rose-600" />
                  <span>
                    {duplicateErrors.length} Part Code Ganda Ditemukan
                  </span>
                </div>
              ) : (
                <div
                  role="tablist"
                  aria-label="Filter status baris Smart Paste"
                  className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeFilter === 'all'}
                    onClick={() => setActiveFilter('all')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all tabular-nums ${
                      activeFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>Semua</span>
                    <span className="text-[11px] font-bold text-slate-600">
                      {unifiedRows.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeFilter === 'review'}
                    onClick={() => setActiveFilter('review')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all tabular-nums ${
                      activeFilter === 'review'
                        ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span>Bentrok DB</span>
                    <span className="text-[11px] font-bold text-amber-700">
                      {reviewItems.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeFilter === 'new'}
                    onClick={() => setActiveFilter('new')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all tabular-nums ${
                      activeFilter === 'new'
                        ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>Baru</span>
                    <span className="text-[11px] font-bold text-emerald-700">
                      {newItems.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeFilter === 'identical'}
                    onClick={() => setActiveFilter('identical')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all tabular-nums ${
                      activeFilter === 'identical'
                        ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                    <span>Sama Persis</span>
                    <span className="text-[11px] font-bold text-slate-500">
                      {identicalCount}
                    </span>
                  </button>
                </div>
              )}

              {/* Kontrol Kanan */}
              <div className="flex flex-wrap items-center gap-2.5 ml-auto">
                {skippedHeaderNote && (
                  <span className="hidden lg:inline text-[11px] text-slate-600">
                    Header Excel dilewati
                  </span>
                )}

                {duplicateErrors.length === 0 && reviewItems.length > 0 && (
                  <label
                    htmlFor={updateAllSwitchId}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 shadow-sm cursor-pointer select-none transition-colors"
                  >
                    <input
                      id={updateAllSwitchId}
                      type="checkbox"
                      role="switch"
                      {...nativeSwitchAttr}
                      checked={isUpdateAllChecked}
                      onChange={(e) => handleToggleUpdateAll(e.target.checked)}
                      className="sr-only peer"
                    />
                    <span
                      aria-hidden="true"
                      className="relative w-9 h-5 rounded-full bg-slate-200 peer-checked:bg-amber-500 peer-focus-visible:ring-4 peer-focus-visible:ring-amber-500/25 transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:shadow-sm after:transition-transform peer-checked:after:translate-x-4"
                    />
                    <span className="text-xs font-semibold text-slate-700">
                      Perbarui Semua
                    </span>
                  </label>
                )}

                <button
                  type="button"
                  onClick={resetAllState}
                  disabled={isChecking || isSaving}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 transition-colors"
                >
                  <svg
                    className="w-3.5 h-3.5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                    />
                  </svg>
                  Tempel Ulang
                </button>
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-medium"
              >
                {errorMessage}
              </div>
            )}

            {/* BANNER ERROR DUPLIKAT DALAM SATU PASTE */}
            {duplicateErrors.length > 0 && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-50/90 border border-rose-200 text-rose-900 text-xs sm:text-sm flex items-start gap-3"
              >
                <svg
                  className="w-5 h-5 text-rose-600 shrink-0 mt-0.5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01M5.07 19h13.86c1.54 0 2.5-1.67 1.73-3L13.73 4c-.77-1.33-2.69-1.33-3.46 0L3.34 16c-.77 1.33.19 3 1.73 3z"
                  />
                </svg>
                <div className="space-y-1 min-w-0">
                  <p className="font-bold text-rose-900">
                    Terdapat Part Code ganda dalam satu paste - tidak dapat
                    disimpan sebelum dirapikan:
                  </p>
                  <p className="font-mono text-xs font-semibold text-rose-800 break-words">
                    {duplicateErrors
                      .map(
                        (d) =>
                          `${d.displayCode} (baris ${d.lineNumbers.join(', ')})`,
                      )
                      .join(' · ')}
                  </p>
                  <p className="text-xs text-rose-700">
                    Klik ikon hapus di baris ganda pada tabel bawah, atau tempel
                    ulang data yang sudah diperbaiki.
                  </p>
                </div>
              </div>
            )}

            {/* LOADING PENGECEKAN DB */}
            {isChecking && (
              <div className="p-10 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
                <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs font-semibold text-slate-500">
                  Mencocokkan {parsedRows.length} baris dengan Master Produk...
                </p>
              </div>
            )}

            {/* TABEL SAAT ADA DUPLIKAT */}
            {!isChecking && duplicateErrors.length > 0 && (
              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel data paste dengan penanda duplikat"
                className="bg-white rounded-2xl shadow-sm overflow-auto custom-scrollbar max-h-[50vh] border border-rose-200"
              >
                <table className="w-full text-left border-collapse min-w-[780px]">
                  <thead className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-sm border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-3 text-[11px] font-bold text-slate-600 uppercase tracking-wider w-10 text-center">
                        #
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider w-[112px]">
                        Status
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider w-[140px]">
                        Part Code
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        Nama Part
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right w-[130px]">
                        Harga
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-center w-[85px]">
                        Satuan
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        Keterangan
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-center w-[70px]">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.map((row) => {
                      const isDup = duplicateCodeKeySet.has(
                        normalizeCodeKey(row.part_code),
                      );
                      return (
                        <tr
                          key={row.rowId}
                          className={
                            isDup
                              ? 'bg-rose-50/70'
                              : 'bg-white hover:bg-slate-50/70'
                          }
                        >
                          <td className="px-3 py-3 text-center text-xs font-mono tabular-nums text-slate-600">
                            {row.lineNumber}
                          </td>
                          <td className="px-3.5 py-3">
                            {isDup ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-100 text-rose-800 ring-1 ring-inset ring-rose-600/20">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                                Duplikat
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-500">
                                Menunggu
                              </span>
                            )}
                          </td>
                          <td
                            className={`px-3.5 py-3 font-mono text-[13px] font-bold ${
                              isDup ? 'text-rose-700' : 'text-slate-800'
                            }`}
                          >
                            {row.part_code}
                          </td>
                          <td className="px-3.5 py-3 text-[13px] font-medium text-slate-800">
                            {row.part_name}
                          </td>
                          <td className="px-3.5 py-3 text-right text-[13px] font-semibold tabular-nums text-slate-800">
                            {fmtRp(row.price)}
                          </td>
                          <td className="px-3.5 py-3 text-center font-mono text-xs text-slate-500">
                            {row.unit}
                          </td>
                          <td className="px-3.5 py-3 text-[13px] text-slate-500">
                            {row.remark || '-'}
                          </td>
                          <td className="px-3.5 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.rowId)}
                              title="Hapus baris ini"
                              aria-label={`Hapus baris ${row.part_code}`}
                              className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-600 hover:text-rose-600 hover:bg-rose-100/80 transition-colors"
                            >
                              <svg
                                className="w-4 h-4"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M6 18L18 6M6 6l12 12"
                                />
                              </svg>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* TABEL TERPADU: SEMUA BARIS DENGAN PENANDA STATUS PROFESIONAL */}
            {!isChecking && duplicateErrors.length === 0 && previewData && (
              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel pratinjau seluruh data Smart Paste"
                className="bg-white rounded-2xl shadow-sm overflow-auto custom-scrollbar max-h-[52vh] border border-slate-200"
              >
                <table className="w-full text-left border-collapse min-w-[880px]">
                  <thead className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-sm border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-3 text-[11px] font-bold text-slate-600 uppercase tracking-wider w-10 text-center">
                        #
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider w-[118px]">
                        Status
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider w-[140px]">
                        Part Code
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider min-w-[185px]">
                        Nama Part
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right min-w-[140px]">
                        Harga
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-center w-[90px]">
                        Satuan
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider min-w-[130px]">
                        Keterangan
                      </th>
                      <th className="px-3.5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right w-[148px]">
                        Keputusan
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="p-10 text-center text-xs font-medium text-slate-600"
                        >
                          Tidak ada baris pada filter status ini.
                        </td>
                      </tr>
                    ) : (
                      visibleRows.map((entry) => {
                        if (entry.kind === 'review') {
                          const row = entry.review;
                          const isUpdating =
                            reviewDecisions[row.productId] === 'update';
                          return (
                            <tr
                              key={`row-${entry.rowId}`}
                              className={`transition-colors ${
                                isUpdating
                                  ? 'bg-amber-50/40'
                                  : 'bg-white hover:bg-slate-50/70'
                              }`}
                            >
                              <td className="px-3 py-3 align-middle text-center text-xs font-mono tabular-nums text-slate-600">
                                {entry.lineNumber}
                              </td>
                              <td className="px-3.5 py-3 align-middle">
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                  Bentrok DB
                                </span>
                              </td>
                              <td className="px-3.5 py-3 align-middle font-mono text-[13px] font-bold text-slate-900 break-words">
                                {row.db.part_code}
                              </td>
                              <td className="px-3.5 py-3 align-middle">
                                <GridDiffCell
                                  dbValue={row.db.part_name}
                                  pasteValue={row.paste.part_name}
                                  isDiff={row.diffs.part_name}
                                />
                              </td>
                              <td className="px-3.5 py-3 align-middle text-right">
                                <GridDiffCell
                                  dbValue={fmtRp(row.db.price)}
                                  pasteValue={fmtRp(row.paste.price)}
                                  isDiff={row.diffs.price}
                                  align="right"
                                  tabular
                                />
                              </td>
                              <td className="px-3.5 py-3 align-middle text-center">
                                <GridDiffCell
                                  dbValue={row.db.unit}
                                  pasteValue={row.paste.unit}
                                  isDiff={row.diffs.unit}
                                  align="center"
                                  mono
                                />
                              </td>
                              <td className="px-3.5 py-3 align-middle">
                                <GridDiffCell
                                  dbValue={row.db.remark || '-'}
                                  pasteValue={row.paste.remark || '-'}
                                  isDiff={row.diffs.remark}
                                />
                              </td>
                              <td className="px-3.5 py-3 align-middle text-right">
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={isUpdating}
                                  aria-label={`Perbarui produk ${row.db.part_code}`}
                                  onClick={() =>
                                    handleRowDecisionToggle(row.productId)
                                  }
                                  className="inline-flex items-center gap-2 group focus:outline-none"
                                >
                                  <span
                                    className={`text-xs font-semibold transition-colors ${
                                      isUpdating
                                        ? 'text-amber-700'
                                        : 'text-slate-500 group-hover:text-slate-700'
                                    }`}
                                  >
                                    {isUpdating ? 'Perbarui' : 'Lewati'}
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className={`relative w-9 h-5 rounded-full transition-colors ${
                                      isUpdating
                                        ? 'bg-amber-500'
                                        : 'bg-slate-200 group-hover:bg-slate-300'
                                    }`}
                                  >
                                    <span
                                      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
                                        isUpdating ? 'translate-x-4' : ''
                                      }`}
                                    />
                                  </span>
                                </button>
                              </td>
                            </tr>
                          );
                        }

                        if (entry.kind === 'new') {
                          const item = entry.item;
                          return (
                            <tr
                              key={`row-${entry.rowId}`}
                              className="bg-white hover:bg-slate-50/70 transition-colors"
                            >
                              <td className="px-3 py-3 align-middle text-center text-xs font-mono tabular-nums text-slate-600">
                                {entry.lineNumber}
                              </td>
                              <td className="px-3.5 py-3 align-middle">
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  Baru
                                </span>
                              </td>
                              <td className="px-3.5 py-3 align-middle font-mono text-[13px] font-bold text-slate-900 break-words">
                                {item.part_code}
                              </td>
                              <td className="px-3.5 py-3 align-middle text-[13px] font-medium text-slate-800">
                                {item.part_name}
                              </td>
                              <td className="px-3.5 py-3 align-middle text-right text-[13px] font-semibold tabular-nums text-slate-900">
                                {fmtRp(item.price)}
                              </td>
                              <td className="px-3.5 py-3 align-middle text-center font-mono text-xs text-slate-600">
                                {item.unit}
                              </td>
                              <td className="px-3.5 py-3 align-middle text-[13px] text-slate-500">
                                {item.remark || '-'}
                              </td>
                              <td className="px-3.5 py-3 align-middle text-right">
                                <div className="inline-flex items-center gap-2">
                                  <span className="text-xs font-semibold text-emerald-700">
                                    Simpan
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveRow(entry.rowId)}
                                    title="Keluarkan baris ini dari paste"
                                    aria-label={`Keluarkan ${item.part_code}`}
                                    className="w-6 h-6 inline-flex items-center justify-center rounded-md text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                  >
                                    <svg
                                      className="w-3.5 h-3.5"
                                      fill="none"
                                      stroke="currentColor"
                                      viewBox="0 0 24 24"
                                    >
                                      <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        strokeWidth={2}
                                        d="M6 18L18 6M6 6l12 12"
                                      />
                                    </svg>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        // Sama Persis - tampil kalem/redup agar tetap terverifikasi tanpa mengganggu fokus
                        const item = entry.item;
                        return (
                          <tr
                            key={`row-${entry.rowId}`}
                            className="bg-slate-50/50 text-slate-600"
                          >
                            <td className="px-3 py-3 align-middle text-center text-xs font-mono tabular-nums text-slate-300">
                              {entry.lineNumber}
                            </td>
                            <td className="px-3.5 py-3 align-middle">
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-500/15">
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                                Sama Persis
                              </span>
                            </td>
                            <td className="px-3.5 py-3 align-middle font-mono text-[13px] font-medium text-slate-500 break-words">
                              {item.part_code}
                            </td>
                            <td className="px-3.5 py-3 align-middle text-[13px] text-slate-600">
                              {item.part_name}
                            </td>
                            <td className="px-3.5 py-3 align-middle text-right text-[13px] tabular-nums text-slate-600">
                              {fmtRp(item.price)}
                            </td>
                            <td className="px-3.5 py-3 align-middle text-center font-mono text-xs text-slate-600">
                              {item.unit}
                            </td>
                            <td className="px-3.5 py-3 align-middle text-[13px] text-slate-600">
                              {item.remark || '-'}
                            </td>
                            <td className="px-3.5 py-3 align-middle text-right">
                              <span className="text-xs font-medium text-slate-600">
                                Dilewati
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
