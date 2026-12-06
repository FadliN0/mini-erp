'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/**
 * Sinkronisasi filter daftar dengan URL search params (sumber kebenaran)
 * dan cermin di sessionStorage (memulihkan filter saat halaman dibuka tanpa params,
 * misalnya lewat menu sidebar setelah keluar dari halaman detail).
 */
export function usePersistentFilters<T extends Record<string, string>>(
  storageKey: string,
  defaults: T,
) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const defaultsRef = useRef(defaults);
  const keys = useMemo(() => Object.keys(defaultsRef.current) as (keyof T)[], []);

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

  const [filters, setFilters] = useState<T>(() => readFromParams(searchParams));
  const searchString = searchParams.toString();

  useEffect(() => {
    const currentParams = new URLSearchParams(searchString);
    const hasRelevantParam = keys.some((k) => currentParams.has(String(k)));

    if (hasRelevantParam) {
      setFilters(readFromParams(currentParams));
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
          setFilters(readFromParams(savedParams));
          router.replace(`${pathname}?${savedParams.toString()}`, { scroll: false });
          return;
        }
      }
    } catch {
      // Abaikan bila sessionStorage tidak tersedia
    }

    setFilters({ ...defaultsRef.current });
  }, [keys, pathname, readFromParams, router, searchString, storageKey]);

  const commit = useCallback(
    (next: T) => {
      setFilters(next);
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
      commit({ ...filters, [key]: value });
    },
    [commit, filters],
  );

  const resetFilters = useCallback(() => {
    commit({ ...defaultsRef.current });
  }, [commit]);

  const hasActiveFilters = useMemo(
    () => keys.some((k) => filters[k] !== defaultsRef.current[k]),
    [filters, keys],
  );

  return { filters, setFilter, resetFilters, hasActiveFilters };
}
