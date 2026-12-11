'use client';

import { Suspense, useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { ToastProvider } from '@/components/ui/Alert';
import NavigationProgress from '@/components/ui/NavigationProgress';
import { DashboardSkeleton } from '@/components/ui/PageSkeleton';
import { IS_PURCHASING_ENABLED } from '@/lib/feature-flags';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // === STATE KEAMANAN, NAVIGASI & USER ===
  const [isChecking, setIsChecking] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>('');
  const [userRole, setUserRole] = useState<string | null>(null);

  // Bersihkan indikator menu pending begitu pathname berpindah
  useEffect(() => {
    setPendingHref(null);
    setIsMobileMenuOpen(false);
  }, [pathname]);

  // === FUNGSI PENGECEKAN TIKET LOGIN ===
  useEffect(() => {
    const loadRole = async () => {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (error) {
        console.error('Auth Error:', error.message);
        if (
          error.message.includes('refresh_token_not_found') ||
          error.name === 'AuthApiError'
        ) {
          await supabase.auth.signOut();
          router.replace('/login');
          return;
        }
      }

      if (!session) {
        setIsChecking(false);
        router.replace('/login');
        return;
      }

      setUserEmail(session.user.email ?? '');

      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', session.user.id)
        .single();

      setUserRole(profile?.role?.toLowerCase() ?? 'unauthorized');
      setIsChecking(false);
    };

    loadRole();
  }, [router]);

  // === FUNGSI LOGOUT ===
  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await supabase.auth.signOut();
      router.replace('/login');
      router.refresh();
    } catch {
      setIsLoggingOut(false);
    }
  };

  // Daftar Menu Navigasi
  const navItems = [
    {
      name: 'Beranda',
      href: '/dashboard',
      exact: true,
      allowedRoles: ['admin', 'atasan'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
        </svg>
      ),
    },
    {
      name: 'Monitoring',
      href: '/dashboard/monitoring',
      allowedRoles: ['atasan', 'superadmin'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
    },
    {
      name: 'Master Produk',
      href: '/dashboard/products',
      allowedRoles: ['admin', 'atasan'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
        </svg>
      ),
    },
    {
      name: 'Master Pelanggan',
      href: '/dashboard/customers',
      allowedRoles: ['admin', 'atasan'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
      ),
    },
    ...(IS_PURCHASING_ENABLED
      ? [
          {
            name: 'Vendor',
            href: '/dashboard/vendors',
            allowedRoles: ['admin', 'atasan'],
            icon: (
              <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
              </svg>
            ),
          },
          {
            name: 'Pembelian',
            href: '/dashboard/purchases',
            allowedRoles: ['admin', 'atasan'],
            icon: (
              <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            ),
          },
        ]
      : []),
    {
      name: 'Penawaran (QO)',
      href: '/dashboard/quotations',
      allowedRoles: ['admin', 'atasan'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      name: 'Pesanan (SO)',
      href: '/dashboard/sales-orders',
      allowedRoles: ['admin', 'atasan'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
        </svg>
      ),
    },
    {
      name: 'Surat Jalan (DO)',
      href: '/dashboard/delivery-orders',
      allowedRoles: ['admin', 'atasan'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 14v3m4-3v3m4-3v3M3 21h18M3 10h18M3 7l9-4 9 4M4 10h16v11H4V10z" />
        </svg>
      ),
    },
    {
      name: 'Tagihan (Invoice)',
      href: '/dashboard/invoices',
      allowedRoles: ['admin', 'atasan'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2zM10 8.5a.5.5 0 11-1 0 .5.5 0 011 0zm5 5a.5.5 0 11-1 0 .5.5 0 011 0z" />
        </svg>
      ),
    },
    {
      name: 'Pusat Laporan',
      href: '/dashboard/reports',
      allowedRoles: ['admin', 'atasan'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      name: 'Tracking Dokumen',
      href: '/dashboard/tracking',
      allowedRoles: ['-'],
      icon: '🔎',
    },
    {
      name: 'Target & KPI',
      href: '/dashboard/customer-targets',
      allowedRoles: ['atasan'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
        </svg>
      ),
    },
    {
      name: 'Manajemen Akun',
      href: '/dashboard/users',
      allowedRoles: ['atasan', 'superadmin'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
    },
    {
      name: 'Audit Log',
      href: '/dashboard/audit-log',
      allowedRoles: ['superadmin'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
      ),
    },
    {
      name: 'Profil Saya',
      href: '/dashboard/profile',
      allowedRoles: ['admin', 'atasan'],
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
        </svg>
      ),
    },
  ];

  const filteredNavItems = navItems.filter((item) => {
    if (!userRole) return false;
    if (userRole === 'superadmin') {
      return !item.allowedRoles.includes('-');
    }
    return item.allowedRoles.includes(userRole);
  });

  // TAMPILAN SHELL SKELETON SAAT VERIFIKASI SESI AWAL (HALUS TANPA KEDIPAN PUTIH)
  if (isChecking) {
    return (
      <div className="flex h-screen bg-gray-50 overflow-hidden" aria-busy="true">
        <aside className="hidden md:flex flex-col w-64 bg-slate-900 text-white shrink-0">
          <div className="flex items-center gap-3 px-6 py-6 bg-slate-950/50 border-b border-slate-800">
            <div className="w-10 h-10 bg-white rounded-lg p-1 shrink-0">
              <Image
                src="/logo1.png"
                alt="Logo"
                className="w-full h-full object-contain"
                width={40}
                height={40}
              />
            </div>
            <div>
              <h2 className="font-black text-lg tracking-wide text-amber-500 leading-tight">
                H!-Part
              </h2>
              <p className="text-[10px] text-slate-400 font-medium uppercase tracking-widest">
                Administration
              </p>
            </div>
          </div>
          <div className="flex-1 py-6 px-4 space-y-2.5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-10 rounded-xl bg-slate-800/80 animate-pulse"
              />
            ))}
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <div className="h-1 w-full bg-blue-100 overflow-hidden">
            <div className="h-full w-1/3 bg-gradient-to-r from-blue-500 via-indigo-500 to-blue-600 rounded-full animate-nav-progress" />
          </div>
          <main className="flex-1 overflow-y-auto p-4 md:p-8">
            <DashboardSkeleton />
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden print:h-auto print:bg-white print:overflow-visible">
      <Suspense fallback={null}>
        <NavigationProgress />
      </Suspense>

      {/* ─── SIDEBAR DESKTOP ─── */}
      <aside className="hidden md:flex flex-col w-64 bg-slate-900 text-white transition-all duration-300 print:hidden">
        {/* Area Logo & Brand */}
        <div className="flex items-center gap-3 px-6 py-6 bg-slate-950/50 border-b border-slate-800">
          <div className="w-10 h-10 bg-white rounded-lg p-1 shrink-0">
            <Image
              src="/logo1.png"
              alt="Logo"
              className="w-full h-full object-contain"
              width={40}
              height={40}
            />
          </div>
          <div>
            <h2 className="font-black text-lg tracking-wide text-amber-500 leading-tight">
              H!-Part
            </h2>
            <p className="text-[10px] text-slate-400 font-medium uppercase tracking-widest">
              Administration
            </p>
          </div>
        </div>

        {/* Area Navigasi */}
        <div className="flex-1 overflow-y-auto py-6 px-4 space-y-1 custom-scrollbar">
          <p className="px-3 text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3">
            Menu Utama
          </p>
          {filteredNavItems.map((item) => {
            const isActive = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            const isPending = pendingHref === item.href && !isActive;

            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={() => {
                  if (!isActive) setPendingHref(item.href);
                }}
                className={`flex items-center justify-between gap-2 px-3 py-3 rounded-xl text-sm font-medium transition-all duration-200 ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-900/20'
                    : isPending
                      ? 'bg-slate-800 text-white ring-1 ring-blue-500/40'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0 truncate">
                  {item.icon}
                  <span className="truncate">{item.name}</span>
                </span>
                {isPending && (
                  <svg
                    className="w-3.5 h-3.5 animate-spin text-blue-400 shrink-0"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                    />
                  </svg>
                )}
              </Link>
            );
          })}
        </div>

        {/* Profil User & Tombol Logout */}
        <div className="p-4 border-t border-slate-800 space-y-2">
          <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-slate-800/50">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-500 to-emerald-500 flex items-center justify-center text-xs font-bold text-white shrink-0 uppercase">
              {userEmail?.substring(0, 2)}
            </div>
            <div className="overflow-hidden">
              <p
                className="text-sm font-bold text-white truncate"
                title={userEmail || ''}
              >
                {userEmail}
              </p>
              <p className="text-[10px] text-emerald-400 truncate font-bold uppercase">
                {userRole}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isLoggingOut}
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-bold text-red-400 hover:bg-red-500 hover:text-white transition-colors border border-transparent hover:border-red-400 disabled:opacity-60 disabled:cursor-wait"
          >
            {isLoggingOut ? (
              <>
                <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                Sedang keluar...
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                Keluar Sistem
              </>
            )}
          </button>
        </div>
      </aside>

      {/* ─── KONTEN UTAMA (KANAN) ─── */}
      <div className="flex-1 flex flex-col min-w-0 print:block">
        {/* HEADER MOBILE (Hanya Tampil di HP) */}
        <header className="md:hidden flex items-center justify-between p-4 bg-slate-900 text-white print:hidden">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-white rounded p-0.5">
              <Image
                src="/logo1.png"
                alt="Logo CV Harmonisindo Jaya Part"
                className="w-full h-full object-contain"
                width={40}
                height={40}
              />
            </div>
            <span className="font-black text-lg text-amber-500">H!-Part</span>
          </div>
          <button
            type="button"
            aria-label={isMobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            aria-expanded={isMobileMenuOpen}
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="p-2 text-slate-300 hover:text-white"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {isMobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16m-7 6h7" />
              )}
            </svg>
          </button>
        </header>

        {/* MENU MOBILE (Dropdown Scrollable) */}
        {isMobileMenuOpen && (
          <div className="md:hidden bg-slate-900 border-t border-slate-800 px-4 py-4 space-y-1.5 print:hidden z-50 max-h-[calc(100vh-64px)] overflow-y-auto">
            {filteredNavItems.map((item) => {
              const isActive = item.exact
                ? pathname === item.href
                : pathname.startsWith(item.href);
              const isPending = pendingHref === item.href && !isActive;

              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => {
                    if (!isActive) setPendingHref(item.href);
                    setIsMobileMenuOpen(false);
                  }}
                  className={`flex items-center justify-between gap-3 px-4 py-3 rounded-lg text-sm font-medium ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {item.icon}
                    {item.name}
                  </span>
                  {isPending && (
                    <svg className="w-4 h-4 animate-spin text-blue-400" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                  )}
                </Link>
              );
            })}

            <div className="pt-2 mt-2 border-t border-slate-700">
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-bold text-red-400 hover:bg-slate-800 disabled:opacity-60"
              >
                {isLoggingOut ? (
                  <>
                    <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Sedang keluar...
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                    Keluar Sistem
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* AREA HALAMAN (Page Content) */}
        <main className="flex-1 overflow-y-auto p-4 md:p-8 print:p-0 print:overflow-visible relative">
          <ToastProvider>{children}</ToastProvider>
        </main>
      </div>
    </div>
  );
}
