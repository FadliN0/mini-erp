'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import Image from 'next/image';
import { usernameToEmail } from '@/lib/auth-utils';
import { getErrorMessage } from '@/lib/errors';

type LoginPhase = 'idle' | 'authenticating' | 'redirecting';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<LoginPhase>('idle');

  const isBusy = phase !== 'idle';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;

    setPhase('authenticating');
    setError(null);

    try {
      const raw = username.trim().toLowerCase();
      const email = raw.includes('@') ? raw : usernameToEmail(raw);
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authErr) throw authErr;

      // Pertahankan state loading sampai halaman /dashboard benar-benar terbuka
      setPhase('redirecting');
      router.replace('/dashboard');
      router.refresh();
    } catch (err) {
      const msg = getErrorMessage(err);
      if (msg?.includes('Invalid login credentials')) {
        setError('Username atau password salah.');
      } else if (msg?.toLowerCase().includes('banned')) {
        setError('Akun Anda sedang dinonaktifkan. Hubungi Atasan atau Superadmin.');
      } else {
        setError(msg || 'Gagal terhubung ke server. Periksa koneksi internet Anda.');
      }
      setPhase('idle');
    }
  };

  return (
    <div className="min-h-dvh bg-gradient-to-br from-blue-100 via-slate-50 to-slate-100 flex items-center justify-center p-4">
      {/* Subtle decorative circles */}
      <div className="fixed top-0 right-0 w-72 h-72 bg-blue-100 rounded-full opacity-50 blur-3xl -translate-y-1/2 translate-x-1/3 pointer-events-none" />
      <div className="fixed bottom-0 left-0 w-64 h-64 bg-blue-200 rounded-full opacity-30 blur-3xl translate-y-1/2 -translate-x-1/3 pointer-events-none" />

      <div className="w-full max-w-sm relative">
        {/* Header */}
        <div className="text-center mb-7">
          <div className="mb-4 inline-flex items-center justify-center w-20 h-20 bg-white rounded-2xl shadow-md shadow-blue-100 mx-auto">
            <Image
              src="/logo1.png"
              alt="CV HJP"
              width={80}
              height={90}
              priority
              className="mx-auto"
            />
          </div>
          <h1 className="text-2xl font-bold text-amber-500 tracking-tight">H!-Part</h1>
          <p className="text-sm text-slate-500 mt-1">
            Sistem Administrasi · Harmonisindo Jaya Part
          </p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-3xl shadow-xl shadow-slate-200/80 border border-slate-100 overflow-hidden">
          {/* Indikator progres tipis di puncak kartu saat proses login */}
          <div className="h-1 w-full bg-slate-100 overflow-hidden">
            {isBusy && (
              <div className="h-full w-1/2 bg-gradient-to-r from-blue-500 via-indigo-500 to-blue-600 rounded-full animate-nav-progress" />
            )}
          </div>

          <div className="p-7">
            <p className="text-sm font-semibold text-slate-700 mb-5">
              Masuk ke akun Anda
            </p>

            {/* Status Screen Reader */}
            <p className="sr-only" role="status" aria-live="polite">
              {phase === 'authenticating'
                ? 'Sedang memverifikasi akun Anda'
                : phase === 'redirecting'
                  ? 'Login berhasil, membuka dashboard'
                  : ''}
            </p>

            {/* Error */}
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 bg-red-50 border border-red-200 text-red-600 rounded-2xl px-4 py-3 text-sm mb-5 animate-in fade-in duration-200"
              >
                <svg
                  className="w-4 h-4 shrink-0 mt-0.5"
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
                <span>{error}</span>
              </div>
            )}

            {/* Banner sukses transisi ke dashboard */}
            {phase === 'redirecting' && (
              <div className="flex items-center gap-2.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-2xl px-4 py-3 text-sm font-medium mb-5 animate-in fade-in duration-200">
                <svg
                  className="w-4 h-4 shrink-0 animate-spin text-emerald-600"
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
                <span>Login berhasil! Menyiapkan Dashboard...</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              {/* Username / Email */}
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-semibold text-slate-500 mb-1.5 ml-1"
                >
                  Username atau Email
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600">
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
                        d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                      />
                    </svg>
                  </span>
                  <input
                    id="login-username"
                    type="text"
                    required
                    disabled={isBusy}
                    autoComplete="username"
                    className="w-full border border-slate-200 bg-slate-50 rounded-2xl pl-10 pr-4 py-3 text-sm text-slate-800 placeholder-slate-400 outline-none focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                    placeholder="mis. admin atau daris.c"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-500 mb-1.5 ml-1"
                >
                  Password
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600">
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
                        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                      />
                    </svg>
                  </span>
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    disabled={isBusy}
                    autoComplete="current-password"
                    className="w-full border border-slate-200 bg-slate-50 rounded-2xl pl-10 pr-11 py-3 text-sm text-slate-800 placeholder-slate-400 outline-none focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                    title={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-600 hover:text-slate-900 rounded-xl transition-colors disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    {showPassword ? (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                      </svg>
                    ) : (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={isBusy}
                aria-busy={isBusy}
                className={`w-full rounded-2xl py-3.5 text-sm font-semibold transition-all shadow-md flex items-center justify-center gap-2 mt-2 text-white ${
                  phase === 'redirecting'
                    ? 'bg-emerald-600 shadow-emerald-200 cursor-wait'
                    : 'bg-blue-600 hover:bg-blue-700 active:scale-[0.98] shadow-blue-200 disabled:opacity-75 disabled:cursor-wait'
                }`}
              >
                {phase === 'authenticating' ? (
                  <>
                    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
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
                    Memverifikasi akun...
                  </>
                ) : phase === 'redirecting' ? (
                  <>
                    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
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
                    Membuka Dashboard...
                  </>
                ) : (
                  <>
                    Masuk ke Dashboard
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
                        d="M13 7l5 5m0 0l-5 5m5-5H6"
                      />
                    </svg>
                  </>
                )}
              </button>
            </form>

            {/* Divider */}
            <div className="border-t border-slate-100 mt-6 pt-5">
              <div className="flex items-center justify-center gap-4 text-xs text-slate-600">
                <span className="flex items-center gap-1.5">
                  <svg
                    className="w-3.5 h-3.5 text-blue-600"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                    />
                  </svg>
                  Akses terbatas internal
                </span>
              </div>
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-slate-600 mt-5">
          © {new Date().getFullYear()} CV. HJP · Vendor Sparepart Industri
        </p>
      </div>
    </div>
  );
}
