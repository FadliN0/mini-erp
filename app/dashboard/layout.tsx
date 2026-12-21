'use client';

import { Suspense, useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Building2,
  FileText,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Package,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Truck,
  UserCircle,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { ToastProvider } from '@/components/ui/Alert';
import NavigationProgress from '@/components/ui/NavigationProgress';
import { DashboardSkeleton } from '@/components/ui/PageSkeleton';

interface NavItem {
  name: string;
  href: string;
  exact?: boolean;
  allowedRoles: string[];
  icon: LucideIcon;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Utama',
    items: [
      {
        name: 'Dashboard',
        href: '/dashboard',
        exact: true,
        allowedRoles: ['admin', 'atasan'],
        icon: LayoutDashboard,
      },
      {
        name: 'Monitoring',
        href: '/dashboard/monitoring',
        allowedRoles: ['atasan', 'superadmin'],
        icon: Activity,
      },
    ],
  },
  {
    label: 'Penjualan',
    items: [
      {
        name: 'Quotation (QO)',
        href: '/dashboard/quotations',
        allowedRoles: ['admin', 'atasan'],
        icon: FileText,
      },
      {
        name: 'Sales Order (SO)',
        href: '/dashboard/sales-orders',
        allowedRoles: ['admin', 'atasan'],
        icon: ShoppingBag,
      },
      {
        name: 'Delivery Order (DO)',
        href: '/dashboard/delivery-orders',
        allowedRoles: ['admin', 'atasan'],
        icon: Truck,
      },
      {
        name: 'Invoice',
        href: '/dashboard/invoices',
        allowedRoles: ['admin', 'atasan'],
        icon: Receipt,
      },
    ],
  },
  {
    label: 'Pembelian',
    items: [
      {
        name: 'Vendor',
        href: '/dashboard/vendors',
        allowedRoles: ['admin', 'atasan'],
        icon: Building2,
      },
      {
        name: 'Pembelian',
        href: '/dashboard/purchases',
        allowedRoles: ['admin', 'atasan'],
        icon: ShoppingCart,
      },
    ],
  },
  {
    label: 'Master Data',
    items: [
      {
        name: 'Produk',
        href: '/dashboard/products',
        allowedRoles: ['admin', 'atasan'],
        icon: Package,
      },
      {
        name: 'Pelanggan',
        href: '/dashboard/customers',
        allowedRoles: ['admin', 'atasan'],
        icon: Users,
      },
    ],
  },
  {
    label: 'Laporan',
    items: [
      {
        name: 'Pusat Laporan',
        href: '/dashboard/reports',
        allowedRoles: ['admin', 'atasan'],
        icon: BarChart3,
      },
      {
        name: 'Target & KPI',
        href: '/dashboard/customer-targets',
        allowedRoles: ['atasan'],
        icon: TrendingUp,
      },
    ],
  },
  {
    label: 'Administrasi',
    items: [
      {
        name: 'Pengguna',
        href: '/dashboard/users',
        allowedRoles: ['atasan', 'superadmin'],
        icon: UserCog,
      },
      {
        name: 'Audit Log',
        href: '/dashboard/audit-log',
        allowedRoles: ['superadmin'],
        icon: ShieldCheck,
      },
      {
        name: 'Profil',
        href: '/dashboard/profile',
        allowedRoles: ['admin', 'atasan'],
        icon: UserCircle,
      },
    ],
  },
];

function formatRoleLabel(role: string | null): string {
  switch (role) {
    case 'superadmin':
      return 'Superadmin';
    case 'atasan':
      return 'Atasan';
    case 'admin':
      return 'Admin Ops';
    default:
      return role ?? '';
  }
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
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

  // Tutup drawer mobile dengan tombol Escape
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileMenuOpen]);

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

  // Filter kelompok menu mengikuti hak akses tiap role (100% mempertahankan allowedRoles)
  const filteredNavGroups = useMemo(() => {
    if (!userRole) return [];
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (userRole === 'superadmin') {
          return !item.allowedRoles.includes('-');
        }
        return item.allowedRoles.includes(userRole);
      }),
    })).filter((group) => group.items.length > 0);
  }, [userRole]);

  // Judul modul aktif untuk topbar desktop
  const activeNavMeta = useMemo(() => {
    for (const group of filteredNavGroups) {
      for (const item of group.items) {
        const matched = item.exact
          ? pathname === item.href
          : pathname.startsWith(item.href);
        if (matched) {
          return { group: group.label, name: item.name };
        }
      }
    }
    return { group: 'Utama', name: 'Dashboard' };
  }, [filteredNavGroups, pathname]);

  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    [],
  );

  // TAMPILAN SHELL SKELETON SAAT VERIFIKASI SESI AWAL (HALUS TANPA KEDIPAN PUTIH)
  if (isChecking) {
    return (
      <div
        className="flex h-dvh bg-slate-50 overflow-hidden"
        aria-busy="true"
      >
        <aside className="hidden md:flex flex-col w-60 bg-slate-900 text-white shrink-0 border-r border-slate-800">
          <div className="flex items-center gap-3 px-4 h-16 bg-slate-950/60 border-b border-slate-800">
            <div className="w-9 h-9 bg-white rounded-lg p-1 shrink-0">
              <Image
                src="/logo1.png"
                alt="Logo"
                className="w-full h-full object-contain"
                width={36}
                height={36}
              />
            </div>
            <div>
              <h2 className="font-bold text-base tracking-tight text-white leading-tight">
                H!-Part <span className="text-amber-400">ERP</span>
              </h2>
              <p className="text-[10px] text-slate-400 font-medium uppercase tracking-widest">
                CV Harmonisindo
              </p>
            </div>
          </div>
          <div className="flex-1 py-4 px-3 space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-9 rounded-lg bg-slate-800/80 animate-pulse"
              />
            ))}
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <div className="h-1 w-full bg-blue-100 overflow-hidden">
            <div className="h-full w-1/3 bg-blue-600 rounded-full animate-nav-progress" />
          </div>
          <main className="flex-1 overflow-y-auto p-4 md:p-6">
            <DashboardSkeleton />
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh bg-slate-50 overflow-hidden print:h-auto print:bg-white print:overflow-visible">
      <Suspense fallback={null}>
        <NavigationProgress />
      </Suspense>

      {/* ─── SIDEBAR DESKTOP ─── */}
      <aside className="hidden md:flex flex-col w-60 bg-slate-900 text-white border-r border-slate-800 shrink-0 print:hidden">
        {/* Brand Block */}
        <div className="flex items-center gap-3 px-4 h-16 bg-slate-950/60 border-b border-slate-800 shrink-0">
          <div className="w-9 h-9 bg-white rounded-lg p-1 shrink-0 shadow-sm">
            <Image
              src="/logo1.png"
              alt="Logo CV Harmonisindo Jaya Part"
              className="w-full h-full object-contain"
              width={36}
              height={36}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="font-bold text-base tracking-tight text-white leading-none truncate">
                H!-Part
              </h2>
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-semibold text-amber-400 border border-slate-700 leading-none">
                ERP
              </span>
            </div>
            <p className="text-[10px] text-slate-400 font-medium tracking-wide truncate mt-1">
              Harmonisindo Jaya Part
            </p>
          </div>
        </div>

        {/* Navigasi Berkelompok */}
        <nav
          aria-label="Navigasi utama"
          className="flex-1 overflow-y-auto py-3 px-3 space-y-4 custom-scrollbar"
        >
          {filteredNavGroups.map((group) => (
            <div key={group.label}>
              <p className="px-2.5 pb-1.5 text-[10px] font-semibold text-slate-500 uppercase tracking-[0.08em]">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.exact
                    ? pathname === item.href
                    : pathname.startsWith(item.href);
                  const isPending = pendingHref === item.href && !isActive;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        if (!isActive) setPendingHref(item.href);
                      }}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                        isActive
                          ? 'bg-blue-600 text-white shadow-sm'
                          : isPending
                            ? 'bg-slate-800 text-white ring-1 ring-blue-500/40'
                            : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0 truncate">
                        <Icon
                          size={18}
                          strokeWidth={1.8}
                          className={`shrink-0 ${
                            isActive ? 'text-white' : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{item.name}</span>
                      </span>
                      {isPending && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-300 shrink-0" />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer User & Logout */}
        <div className="p-3 border-t border-slate-800 space-y-2 shrink-0 bg-slate-950/30">
          <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-slate-800/60 border border-slate-800">
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 text-blue-300 ring-1 ring-inset ring-blue-500/30 flex items-center justify-center text-xs font-bold shrink-0 uppercase">
              {userEmail?.substring(0, 2) || 'HP'}
            </div>
            <div className="overflow-hidden min-w-0">
              <p
                className="text-xs font-semibold text-white truncate"
                title={userEmail || ''}
              >
                {userEmail}
              </p>
              <p className="text-[10px] text-emerald-400 truncate font-semibold uppercase tracking-wider">
                {formatRoleLabel(userRole)}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isLoggingOut}
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-rose-600/90 hover:text-white transition-colors border border-slate-800 hover:border-rose-500/60 disabled:opacity-60 disabled:cursor-wait"
          >
            {isLoggingOut ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Sedang keluar...
              </>
            ) : (
              <>
                <LogOut size={15} strokeWidth={1.9} />
                Keluar Sistem
              </>
            )}
          </button>
        </div>
      </aside>

      {/* ─── KONTEN UTAMA (KANAN) ─── */}
      <div className="flex-1 flex flex-col min-w-0 print:block">
        {/* TOPBAR DESKTOP */}
        <header className="hidden md:flex items-center justify-between h-14 px-6 bg-white border-b border-slate-200 shrink-0 print:hidden">
          <div className="flex items-center gap-2 text-xs min-w-0">
            <span className="text-slate-400 font-medium">
              {activeNavMeta.group}
            </span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-800 font-semibold truncate">
              {activeNavMeta.name}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-500 font-medium tabular-nums">
              {todayFormatted}
            </span>
            {userRole && (
              <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                {formatRoleLabel(userRole)}
              </span>
            )}
          </div>
        </header>

        {/* HEADER MOBILE (Hanya Tampil di HP) */}
        <header
          className="md:hidden flex items-center justify-between gap-2 px-3 min-h-[56px] bg-slate-900 text-white border-b border-slate-800 shrink-0 print:hidden"
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 bg-white rounded-lg p-0.5 shrink-0">
              <Image
                src="/logo1.png"
                alt="Logo CV Harmonisindo Jaya Part"
                className="w-full h-full object-contain"
                width={32}
                height={32}
              />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="font-bold text-sm text-white truncate">
                {activeNavMeta.name}
              </p>
              <p className="text-[11px] text-slate-300 truncate">
                H!-Part ERP · {activeNavMeta.group}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={
              isMobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'
            }
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -mr-1 rounded-lg text-slate-200 hover:text-white hover:bg-slate-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 shrink-0"
          >
            {isMobileMenuOpen ? (
              <X size={22} aria-hidden="true" />
            ) : (
              <Menu size={22} aria-hidden="true" />
            )}
          </button>
        </header>

        {/* DRAWER MENU MOBILE (Overlay + Backdrop + Escape) */}
        {isMobileMenuOpen ? (
          <div className="md:hidden fixed inset-0 z-50 flex print:hidden">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
              aria-hidden="true"
              onClick={() => setIsMobileMenuOpen(false)}
            />
            <nav
              id="mobile-nav-drawer"
              aria-label="Navigasi mobile"
              className="relative z-10 flex flex-col w-[min(85vw,320px)] h-dvh bg-slate-900 text-white border-r border-slate-800 shadow-2xl"
              style={{
                paddingTop: 'env(safe-area-inset-top, 0px)',
                paddingBottom: 'env(safe-area-inset-bottom, 0px)',
              }}
            >
              <div className="flex items-center justify-between px-4 min-h-[56px] bg-slate-950/60 border-b border-slate-800 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 bg-white rounded-lg p-0.5 shrink-0">
                    <Image
                      src="/logo1.png"
                      alt="Logo CV Harmonisindo Jaya Part"
                      className="w-full h-full object-contain"
                      width={32}
                      height={32}
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="font-bold text-sm text-white">H!-Part</span>
                    <span className="ml-1.5 text-[10px] font-semibold text-amber-400 uppercase">
                      ERP
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Tutup menu navigasi"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -mr-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4 custom-scrollbar">
                {filteredNavGroups.map((group) => (
                  <div key={group.label}>
                    <p className="px-3 pb-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      {group.label}
                    </p>
                    <div className="space-y-1">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const isActive = item.exact
                          ? pathname === item.href
                          : pathname.startsWith(item.href);
                        const isPending =
                          pendingHref === item.href && !isActive;

                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => {
                              if (!isActive) setPendingHref(item.href);
                              setIsMobileMenuOpen(false);
                            }}
                            className={`flex items-center justify-between gap-3 min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                              isActive
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-200 hover:bg-slate-800'
                            }`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <Icon
                                size={18}
                                strokeWidth={1.8}
                                className="shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">{item.name}</span>
                            </span>
                            {isPending ? (
                              <Loader2
                                className="w-4 h-4 motion-safe:animate-spin text-blue-300 shrink-0"
                                aria-hidden="true"
                              />
                            ) : null}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3 border-t border-slate-800 bg-slate-950/40 shrink-0 space-y-2">
                <div className="px-2 text-xs text-slate-300 flex items-center justify-between gap-2">
                  <span className="truncate">{userEmail}</span>
                  <span className="text-[11px] font-semibold text-emerald-400 uppercase shrink-0">
                    {formatRoleLabel(userRole)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={handleLogout}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold text-rose-300 hover:bg-rose-600/20 hover:text-rose-200 border border-slate-800 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                >
                  {isLoggingOut ? (
                    <>
                      <Loader2
                        className="w-4 h-4 motion-safe:animate-spin"
                        aria-hidden="true"
                      />
                      Sedang keluar...
                    </>
                  ) : (
                    <>
                      <LogOut size={16} aria-hidden="true" />
                      Keluar Sistem
                    </>
                  )}
                </button>
              </div>
            </nav>
          </div>
        ) : null}

        {/* AREA HALAMAN (Page Content) */}
        <main
          className="flex-1 overflow-y-auto p-3.5 sm:p-4 md:p-6 print:p-0 print:overflow-visible relative"
          style={{
            paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))',
          }}
        >
          <ToastProvider>{children}</ToastProvider>
        </main>
      </div>
    </div>
  );
}
