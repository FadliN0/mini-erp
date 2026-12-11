'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Top progress bar global untuk navigasi antar halaman Next.js App Router.
 * Seketika menampilkan indikator saat user mengklik tautan internal mana pun
 * dan otomatis selesai begitu route baru terpasang.
 */
export default function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [navigating, setNavigating] = useState(false);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const routeKey = `${pathname}?${searchParams?.toString() ?? ''}`;

  // Selesaikan progress begitu URL berubah
  useEffect(() => {
    setNavigating(false);
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, [routeKey]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const hrefAttr = anchor.getAttribute('href');
      if (!hrefAttr || hrefAttr.startsWith('#') || hrefAttr.startsWith('mailto:') || hrefAttr.startsWith('tel:')) {
        return;
      }

      try {
        const nextUrl = new URL(anchor.href, window.location.href);
        if (nextUrl.origin !== window.location.origin) return;
        const currentUrl = new URL(window.location.href);
        // Jangan aktifkan jika menuju URL yang persis sama
        if (
          nextUrl.pathname === currentUrl.pathname &&
          nextUrl.search === currentUrl.search
        ) {
          return;
        }

        setNavigating(true);
        if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
        // Pengaman bila navigasi dibatalkan/gagal
        safetyTimerRef.current = setTimeout(() => {
          setNavigating(false);
        }, 12000);
      } catch {
        // Abaikan URL tidak valid
      }
    };

    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    };
  }, []);

  if (!navigating) return null;

  return (
    <div
      role="progressbar"
      aria-label="Memuat halaman"
      className="fixed top-0 left-0 right-0 z-[200] h-1 bg-blue-100/80 overflow-hidden pointer-events-none print:hidden"
    >
      <div className="h-full w-1/3 bg-gradient-to-r from-blue-500 via-indigo-500 to-blue-600 rounded-full animate-nav-progress" />
    </div>
  );
}
