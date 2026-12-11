'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

const PAGINATION_KEYS = new Set(['page', 'pageSize']);

/**
 * Sinkronisasi filter daftar & pagination server dengan URL search params
 * (sumber kebenaran) dan cermin di sessionStorage (memulihkan filter saat
 * halaman dibuka tanpa params, misalnya lewat menu sidebar).
 */
export function usePersistentFilters<T extends Record<string, string>>(
  storageKey: string,
  defaults: T,
) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const defaultsRef = useRef(defaults);
  const keys = useMemo(
    () => Object.keys(defaultsRef.current) as (keyof T)[],
    [],
  );

  const readFromParams = useCallback(
    (params: URLSearchParams): T => {
      const next = { ...defaultsRef.current };
      for (const k of keys) {
        const val = params.get(String(k));
        if (val !== null) {
          next[k] = val as T[keyof T];
        }
      }
      return next;
    },
    [keys],
  );

  const [filters, setFiltersState] = useState<T>(() =>
    readFromParams(searchParams),
  );
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const searchString = searchParams.toString();

  useEffect(() => {
    const currentParams = new URLSearchParams(searchString);
    const hasRelevantParam = keys.some((k) => currentParams.has(String(k)));

    if (hasRelevantParam) {
      setFiltersState(readFromParams(currentParams));
      try {
        window.sessionStorage.setItem(storageKey, currentParams.toString());
      } catch {
        // Abaikan bila sessionStorage tidak tersedia
      }
      return;
    }

    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved) {
        const savedParams = new URLSearchParams(saved);
        const hasSavedRelevant = keys.some((k) => savedParams.has(String(k)));
        if (hasSavedRelevant) {
          setFiltersState(readFromParams(savedParams));
          router.replace(`${pathname}?${savedParams.toString()}`, {
            scroll: false,
          });
          return;
        }
      }
    } catch {
      // Abaikan bila sessionStorage tidak tersedia
    }

    setFiltersState({ ...defaultsRef.current });
  }, [keys, pathname, readFromParams, router, searchString, storageKey]);

  const commit = useCallback(
    (next: T) => {
      setFiltersState(next);
      filtersRef.current = next;
      const params = new URLSearchParams();
      for (const k of keys) {
        const v = next[k];
        if (v && v !== defaultsRef.current[k]) {
          params.set(String(k), v);
        }
      }
      const qs = params.toString();
      try {
        if (qs) {
          window.sessionStorage.setItem(storageKey, qs);
        } else {
          window.sessionStorage.removeItem(storageKey);
        }
      } catch {
        // Abaikan bila sessionStorage tidak tersedia
      }
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [keys, pathname, router, storageKey],
  );

  const setFilter = useCallback(
    <K extends keyof T>(key: K, value: T[K]) => {
      const next = { ...filtersRef.current, [key]: value };
      // Saat mengubah filter selain pagination, reset halaman kembali ke 1
      if (
        !PAGINATION_KEYS.has(String(key)) &&
        'page' in defaultsRef.current
      ) {
        (next as Record<string, string>).page =
          defaultsRef.current['page'] ?? '1';
      }
      commit(next);
    },
    [commit],
  );

  const setFilters = useCallback(
    (patch: Partial<T>) => {
      commit({ ...filtersRef.current, ...patch });
    },
    [commit],
  );

  const setPageState = useCallback(
    (nextPageIndex: number, nextPageSize?: number) => {
      const next = { ...filtersRef.current } as Record<string, string>;
      if ('page' in defaultsRef.current) {
        next.page = String(Math.max(1, nextPageIndex + 1));
      }
      if (nextPageSize !== undefined && 'pageSize' in defaultsRef.current) {
        next.pageSize = String(nextPageSize);
      }
      commit(next as T);
    },
    [commit],
  );

  const resetFilters = useCallback(() => {
    commit({ ...defaultsRef.current });
  }, [commit]);

  const hasActiveFilters = useMemo(
    () =>
      keys.some(
        (k) =>
          !PAGINATION_KEYS.has(String(k)) &&
          filters[k] !== defaultsRef.current[k],
      ),
    [filters, keys],
  );

  return {
    filters,
    setFilter,
    setFilters,
    setPageState,
    resetFilters,
    hasActiveFilters,
  };
}
