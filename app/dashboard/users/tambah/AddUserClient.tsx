'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createStaffAccount } from './actions';
import { useToast } from '@/components/ui/Alert';

export default function AddUserClient({
  canAssignSuperAdmin = false,
}: {
  canAssignSuperAdmin?: boolean;
}) {
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const toast = useToast();
  const [role, setRole] = useState('admin');
  const [loading, setLoading] = useState(false);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const result = await createStaffAccount(username, password, role, fullName);

    if (result.success) {
      toast.success(
        `Berhasil! Akun ${username} siap digunakan dengan hak akses ${role.toUpperCase()}.`,
        'Sukses',
      );
      setUsername('');
      setFullName('');
      setPassword('');
    } else {
      toast.error(`Gagal membuat akun: ${result.error}`, 'Error');
    }

    setLoading(false);
  };

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-10 animate-in fade-in duration-500">
      {/* HEADER */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">
            Tambah Akun Pengguna
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Daftarkan akun baru untuk Direktur (Atasan) atau Staf Admin Operasional.
          </p>
        </div>
        <Link
          href="/dashboard/users"
          title="Kembali"
          aria-label="Kembali"
          className="btn-secondary btn-icon-mobile shrink-0 whitespace-nowrap"
        >
          <svg
            className="w-5 h-5 shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M10 19l-7-7m0 0l7-7m-7 7h18"
            />
          </svg>
          <span className="btn-label">Kembali</span>
        </Link>
      </div>

      {/* FORM KARTU */}
      <div className="card-modern p-6 md:p-8 max-w-4xl">
        <h2 className="text-sm font-black text-slate-800 uppercase tracking-widest border-b border-slate-100 pb-3 mb-6">
          Informasi Akun Baru
        </h2>

        <form onSubmit={handleCreateUser} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label
                htmlFor="add-user-username"
                className="label-modern block mb-1.5"
              >
                Username Pengguna Baru *
              </label>
              <input
                id="add-user-username"
                name="username"
                type="text"
                required
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="input-modern font-mono font-bold"
                placeholder="contoh: budi.admin"
              />
            </div>

            <div>
              <label
                htmlFor="add-user-fullname"
                className="label-modern block mb-1.5"
              >
                Nama Lengkap (Tanda Tangan Dokumen) *
              </label>
              <input
                id="add-user-fullname"
                name="fullName"
                type="text"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="input-modern"
                placeholder="contoh: Fatin"
              />
              <p className="text-[11px] text-slate-600 mt-1.5">
                Nama ini tersimpan sebagai Quote by di Quotation dan Dibuat oleh di Surat Jalan yang dibuat akun ini.
              </p>
            </div>

            <div>
              <label
                htmlFor="add-user-password"
                className="label-modern block mb-1.5"
              >
                Kata Sandi (Password) *
              </label>
              <div className="relative">
                <input
                  id="add-user-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-modern pr-11"
                  placeholder="Minimal 6 karakter"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                  aria-label={
                    showPassword
                      ? 'Sembunyikan kata sandi'
                      : 'Tampilkan kata sandi'
                  }
                  className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-600 hover:text-slate-900 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {showPassword ? (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="add-user-role"
                className="label-modern block mb-1.5"
              >
                Hak Akses (Role) *
              </label>
              <select
                id="add-user-role"
                name="role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="input-modern font-bold"
              >
                <option value="admin">
                  Admin Operasional (Bisa Input/Edit Data)
                </option>
                <option value="atasan">
                  Direktur / Atasan (Pantau Laporan, Pembayaran & Akun)
                </option>
                {canAssignSuperAdmin && (
                  <option value="superadmin">
                    Superadmin (Akses Penuh, Audit Log &amp; Koreksi Darurat)
                  </option>
                )}
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row justify-end gap-3">
            <Link href="/dashboard/users" className="btn-secondary w-full sm:w-auto">
              Batal
            </Link>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full sm:w-auto"
            >
              {loading ? 'Memproses Akun...' : '+ Daftarkan Akun Baru'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
