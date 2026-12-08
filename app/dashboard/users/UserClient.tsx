'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useToast } from '@/components/ui/Alert';
import Modal from '@/components/ui/Modal';
import { getUsers, updateUserPassword } from './actions';

type UserProfile = {
  id: string;
  username: string | null;
  full_name: string | null;
  role: string | null;
};

function getRoleMeta(role: string | null) {
  const r = (role ?? '').toLowerCase();
  if (r === 'atasan') {
    return {
      label: 'ATASAN',
      badgeClass:
        'bg-amber-100 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1',
      avatarClass: 'from-amber-500 to-orange-600',
    };
  }
  if (r === 'admin') {
    return {
      label: 'ADMIN',
      badgeClass:
        'bg-blue-100 text-blue-700 border border-blue-200 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1',
      avatarClass: 'from-blue-500 to-indigo-600',
    };
  }
  return {
    label: (role ?? '—').toUpperCase(),
    badgeClass: 'badge-neutral',
    avatarClass: 'from-slate-400 to-slate-600',
  };
}

export default function UserClient({
  initialUsers,
}: {
  initialUsers: UserProfile[];
}) {
  const [users, setUsers] = useState<UserProfile[]>(initialUsers);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const toast = useToast();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const fetchUsers = async () => {
    setLoadingUsers(true);
    const result = await getUsers();
    if (result.success && result.data) setUsers(result.data);
    setLoadingUsers(false);
  };

  const handleOpenPasswordModal = (user: UserProfile) => {
    setSelectedUser(user);
    setNewPassword('');
    setPasswordTouched(false);
    setShowPassword(false);
    setIsModalOpen(true);
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (newPassword.length < 6) {
      setPasswordTouched(true);
      return;
    }
    setUpdatingPassword(true);
    const result = await updateUserPassword(selectedUser.id, newPassword);
    if (result.success) {
      toast.success(
        `Berhasil! Sandi untuk ${selectedUser.full_name || selectedUser.username || selectedUser.id.slice(0, 8)} telah diperbarui.`,
        'Sukses',
      );
      setIsModalOpen(false);
    } else {
      toast.error(`Gagal mengubah sandi: ${result.error}`, 'Error');
    }
    setUpdatingPassword(false);
  };

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.full_name ?? '').toLowerCase().includes(q) ||
      (u.username ?? '').toLowerCase().includes(q) ||
      (u.role ?? '').toLowerCase().includes(q)
    );
  });

  const roleCount = {
    admin: users.filter((u) => u.role?.toLowerCase() === 'admin').length,
    atasan: users.filter((u) => u.role?.toLowerCase() === 'atasan').length,
  };

  const getInitial = (u: UserProfile) =>
    (u.full_name || u.username || '?').trim().charAt(0).toUpperCase() || '?';

  const passwordInvalid = passwordTouched && newPassword.length > 0 && newPassword.length < 6;

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-10 animate-in fade-in duration-500">
      {/* HEADER */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-200">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">
            Manajemen Akun
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Kelola akun pengguna, nama tanda tangan dokumen, dan hak akses sistem ({users.length} pengguna terdaftar).
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={fetchUsers}
            disabled={loadingUsers}
            title="Segarkan Data Pengguna"
            aria-label="Segarkan Data Pengguna"
            className="btn-secondary w-10 h-10 p-0 gap-0 lg:w-auto lg:h-auto lg:px-4 lg:py-2.5 lg:gap-2 shrink-0 whitespace-nowrap"
          >
            <svg
              className={`w-4 h-4 shrink-0 ${loadingUsers ? 'animate-spin' : ''}`}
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
            <span className="hidden lg:inline">Segarkan</span>
          </button>

          <Link
            href="/dashboard/users/tambah"
            title="Tambah Pengguna"
            aria-label="Tambah Pengguna"
            className="btn-primary w-10 h-10 p-0 gap-0 lg:w-auto lg:h-auto lg:px-5 lg:py-2.5 lg:gap-2 shrink-0 whitespace-nowrap"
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
                d="M12 4v16m8-8H4"
              />
            </svg>
            <span className="hidden lg:inline">Tambah Pengguna</span>
          </Link>
        </div>
      </div>

      {/* KARTU RINGKASAN ROLE */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex items-center gap-4 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-black text-slate-800 leading-tight">
              {loadingUsers ? '—' : users.length}
            </p>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mt-0.5 truncate">
              Total Pengguna
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex items-center gap-4 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-black text-blue-700 leading-tight">
              {loadingUsers ? '—' : roleCount.admin}
            </p>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mt-0.5 truncate">
              Admin Operasional
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex items-center gap-4 min-w-0 sm:col-span-2 lg:col-span-1">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-black text-amber-700 leading-tight">
              {loadingUsers ? '—' : roleCount.atasan}
            </p>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mt-0.5 truncate">
              Direktur / Atasan
            </p>
          </div>
        </div>
      </div>

      {/* PENCARIAN */}
      <div className="card-modern p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1">
          <input
            type="text"
            aria-label="Cari pengguna"
            placeholder="Cari Nama Lengkap, Username, atau Hak Akses..."
            className="input-modern pl-10"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <svg
            className="w-5 h-5 absolute left-3 top-3.5 text-slate-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>

        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="px-4 py-2.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
          >
            Reset Pencarian
          </button>
        )}
      </div>

      {/* DAFTAR PENGGUNA */}
      {loadingUsers ? (
        <div className="p-10 flex flex-col items-center justify-center gap-4">
          <div className="w-10 h-10 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin" />
          <p className="text-slate-400 font-bold animate-pulse">
            Memuat data pengguna...
          </p>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="card-modern p-16 text-center flex flex-col items-center justify-center border-dashed border-2">
          <svg
            className="w-16 h-16 text-slate-300 mb-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
            />
          </svg>
          <h3 className="text-lg font-bold text-slate-700">
            Pengguna tidak ditemukan
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            {searchQuery
              ? `Tidak ada pengguna yang cocok dengan "${searchQuery}".`
              : 'Belum ada data akun pengguna yang terdaftar.'}
          </p>
        </div>
      ) : (
        <>
          {/* DESKTOP (TABEL) */}
          <div className="hidden md:block card-modern overflow-x-auto custom-scrollbar">
            <table className="w-full text-left text-sm border-collapse min-w-[720px]">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="p-4 label-modern">Nama Lengkap</th>
                  <th className="p-4 label-modern">Username</th>
                  <th className="p-4 label-modern text-center">Hak Akses</th>
                  <th className="p-4 label-modern">ID Pengguna</th>
                  <th className="p-4 label-modern text-center w-44">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const meta = getRoleMeta(u.role);
                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-black text-white shrink-0 shadow-sm bg-gradient-to-br ${meta.avatarClass}`}
                          >
                            {getInitial(u)}
                          </div>
                          <div>
                            <div className="font-bold text-slate-800">
                              {u.full_name || u.username || (
                                <span className="text-slate-400 italic font-normal">
                                  Belum diisi
                                </span>
                              )}
                            </div>
                            {!u.full_name && u.username && (
                              <div className="text-[11px] text-slate-400">
                                Nama lengkap belum diset
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-4 font-mono font-bold text-blue-700">
                        {u.username || (
                          <span className="text-slate-400 italic font-sans font-normal">
                            belum diset
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <span className={meta.badgeClass}>{meta.label}</span>
                      </td>
                      <td className="p-4 whitespace-nowrap">
                        <span className="font-mono text-xs text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                          {u.id.substring(0, 12)}…
                        </span>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenPasswordModal(u)}
                          className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-2 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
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
                              d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"
                            />
                          </svg>
                          Ubah Sandi
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* MOBILE (KARTU) */}
          <div className="md:hidden space-y-4">
            {filteredUsers.map((u) => {
              const meta = getRoleMeta(u.role);
              return (
                <div
                  key={u.id}
                  className="card-modern p-5 flex flex-col gap-3"
                >
                  <div className="flex justify-between items-start gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-black text-white shrink-0 shadow-sm bg-gradient-to-br ${meta.avatarClass}`}
                      >
                        {getInitial(u)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-slate-800 truncate">
                          {u.full_name || u.username || (
                            <span className="text-slate-400 italic font-normal">
                              Belum diisi
                            </span>
                          )}
                        </h3>
                        <p className="font-mono text-xs font-bold text-blue-700 truncate">
                          {u.username || 'belum diset'}
                        </p>
                      </div>
                    </div>
                    <span className={meta.badgeClass}>{meta.label}</span>
                  </div>

                  <div className="flex justify-between items-center pt-3 border-t border-slate-100 mt-1">
                    <span className="font-mono text-[11px] text-slate-400">
                      ID: {u.id.substring(0, 12)}…
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenPasswordModal(u)}
                      className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3.5 py-2 rounded-lg transition-colors inline-flex items-center gap-1.5"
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
                          d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"
                        />
                      </svg>
                      Ubah Sandi
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* MODAL UBAH KATA SANDI */}
      <Modal
        isOpen={isModalOpen && Boolean(selectedUser)}
        onClose={() => {
          if (!updatingPassword) setIsModalOpen(false);
        }}
        title="Ubah Kata Sandi Pengguna"
        footer={
          <>
            <button
              type="button"
              disabled={updatingPassword}
              onClick={() => setIsModalOpen(false)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              form="updateUserPasswordForm"
              disabled={updatingPassword}
              className="btn-primary"
            >
              {updatingPassword ? 'Menyimpan...' : 'Simpan Sandi'}
            </button>
          </>
        }
      >
        {selectedUser && (
          <form
            id="updateUserPasswordForm"
            onSubmit={handleUpdatePassword}
            className="space-y-4"
          >
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-black text-white shrink-0 shadow-sm bg-gradient-to-br ${getRoleMeta(selectedUser.role).avatarClass}`}
              >
                {getInitial(selectedUser)}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-800 truncate">
                  {selectedUser.full_name || selectedUser.username || 'Pengguna'}
                </div>
                <div className="text-xs text-slate-500 truncate">
                  <span className="font-mono font-semibold text-blue-700">
                    {selectedUser.username || 'belum diset'}
                  </span>{' '}
                  · {(selectedUser.role ?? '—').toUpperCase()}
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="modal-new-password"
                className="label-modern block mb-1.5"
              >
                Kata Sandi Baru *
              </label>
              <div className="relative">
                <input
                  id="modal-new-password"
                  name="newPassword"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (e.target.value.length >= 6) setPasswordTouched(false);
                  }}
                  onBlur={() => {
                    if (newPassword.length > 0) setPasswordTouched(true);
                  }}
                  aria-invalid={passwordInvalid ? 'true' : undefined}
                  aria-describedby="modal-password-help"
                  placeholder="Minimal 6 karakter"
                  className="input-modern pr-11"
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
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded transition-colors"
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
              <p
                id="modal-password-help"
                className={`text-xs mt-1.5 ${
                  passwordInvalid
                    ? 'text-rose-600 font-semibold'
                    : newPassword.length >= 6
                      ? 'text-emerald-600 font-semibold'
                      : 'text-slate-400'
                }`}
              >
                {passwordInvalid
                  ? 'Kata sandi minimal 6 karakter.'
                  : newPassword.length >= 6
                    ? 'Kata sandi memenuhi syarat minimal 6 karakter.'
                    : 'Gunakan minimal 6 karakter untuk keamanan akun.'}
              </p>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
