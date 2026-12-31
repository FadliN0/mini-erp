'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useToast } from '@/components/ui/Alert';
import Modal from '@/components/ui/Modal';
import {
  getUsers,
  toggleUserActiveStatus,
  updateUserPassword,
  updateUserProfile,
  type ManagedUser,
} from './actions';

function fmtUserDateTime(iso: string | null): string {
  if (!iso) return 'Belum pernah';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtUserDate(iso: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getRoleMeta(role: string | null) {
  const r = (role ?? '').toLowerCase();
  if (r === 'superadmin') {
    return {
      label: 'SUPERADMIN',
      badgeClass:
        'bg-purple-100 text-purple-800 border border-purple-200 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1',
      avatarClass: 'from-purple-600 to-indigo-700',
    };
  }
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
    label: (role ?? '-').toUpperCase(),
    badgeClass: 'badge-neutral',
    avatarClass: 'from-slate-400 to-slate-600',
  };
}

export default function UserClient({
  initialUsers,
  currentUserId,
  currentUserRole,
}: {
  initialUsers: ManagedUser[];
  currentUserId: string;
  currentUserRole: string;
}) {
  const isSuperAdmin = currentUserRole === 'superadmin';
  const [users, setUsers] = useState<ManagedUser[]>(initialUsers);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const toast = useToast();

  // Modal Ubah Sandi
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  // Modal Konfirmasi Nonaktifkan / Aktifkan Akun
  const [statusTarget, setStatusTarget] = useState<ManagedUser | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);

  // Modal Edit Profil & Role (Khusus Superadmin)
  const [editTarget, setEditTarget] = useState<ManagedUser | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editRole, setEditRole] = useState('admin');
  const [savingProfile, setSavingProfile] = useState(false);

  const handleOpenEditModal = (user: ManagedUser) => {
    setEditTarget(user);
    setEditFullName(user.full_name ?? '');
    setEditRole((user.role ?? 'admin').toLowerCase());
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingProfile(true);
    const result = await updateUserProfile(editTarget.id, {
      fullName: editFullName,
      role: isSuperAdmin ? editRole : undefined,
    });
    if (result.success) {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === editTarget.id
            ? { ...u, full_name: result.full_name, role: result.role }
            : u,
        ),
      );
      toast.success(result.message, 'Sukses');
      setEditTarget(null);
    } else {
      toast.error(result.error, 'Gagal');
    }
    setSavingProfile(false);
  };

  const fetchUsers = async () => {
    setLoadingUsers(true);
    const result = await getUsers();
    if (result.success && result.data) setUsers(result.data);
    setLoadingUsers(false);
  };

  const handleOpenPasswordModal = (user: ManagedUser) => {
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

  const handleConfirmToggleStatus = async () => {
    if (!statusTarget) return;
    const willDisable = !statusTarget.is_banned;
    setTogglingStatus(true);
    const result = await toggleUserActiveStatus(statusTarget.id, willDisable);
    if (result.success) {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === statusTarget.id ? { ...u, is_banned: result.is_banned } : u,
        ),
      );
      toast.success(result.message, 'Sukses');
      setStatusTarget(null);
    } else {
      toast.error(result.error, 'Gagal');
    }
    setTogglingStatus(false);
  };

  const filteredUsers = users.filter((u) => {
    if (statusFilter === 'active' && u.is_banned) return false;
    if (statusFilter === 'inactive' && !u.is_banned) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.full_name ?? '').toLowerCase().includes(q) ||
      (u.username ?? '').toLowerCase().includes(q) ||
      (u.role ?? '').toLowerCase().includes(q)
    );
  });

  const activeCount = users.filter((u) => !u.is_banned).length;
  const inactiveCount = users.length - activeCount;

  const roleCount = {
    admin: users.filter((u) => u.role?.toLowerCase() === 'admin' && !u.is_banned).length,
    atasan: users.filter((u) => u.role?.toLowerCase() === 'atasan' && !u.is_banned).length,
  };

  const getInitial = (u: ManagedUser) =>
    (u.full_name || u.username || '?').trim().charAt(0).toUpperCase() || '?';

  const passwordInvalid =
    passwordTouched && newPassword.length > 0 && newPassword.length < 6;

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-10 animate-in fade-in duration-500">
      {/* HEADER */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-200">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">
            Manajemen Akun
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Kelola akun pengguna, nama tanda tangan dokumen, dan status akses sistem ({activeCount} aktif{inactiveCount > 0 ? `, ${inactiveCount} nonaktif` : ''}).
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

      {/* KARTU RINGKASAN */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex items-center gap-4 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-black text-slate-800 leading-tight">
              {loadingUsers ? '-' : activeCount}
              {!loadingUsers && inactiveCount > 0 && (
                <span className="text-xs font-bold text-rose-500 ml-2">
                  ({inactiveCount} nonaktif)
                </span>
              )}
            </p>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mt-0.5 truncate">
              Pengguna Aktif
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
              {loadingUsers ? '-' : roleCount.admin}
            </p>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mt-0.5 truncate">
              Admin Aktif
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
              {loadingUsers ? '-' : roleCount.atasan}
            </p>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mt-0.5 truncate">
              Atasan Aktif
            </p>
          </div>
        </div>
      </div>

      {/* PENCARIAN & FILTER STATUS */}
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
            className="w-5 h-5 absolute left-3 top-3.5 text-slate-600"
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

        <select
          aria-label="Filter status akun"
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
          }
          className="input-modern sm:w-44"
        >
          <option value="all">Semua Status</option>
          <option value="active">Aktif Saja</option>
          <option value="inactive">Nonaktif Saja</option>
        </select>

        {(searchQuery || statusFilter !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
            }}
            className="px-4 py-2.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
          >
            Reset
          </button>
        )}
      </div>

      {/* DAFTAR PENGGUNA */}
      {loadingUsers ? (
        <div className="p-10 flex flex-col items-center justify-center gap-4">
          <div className="w-10 h-10 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin" />
          <p className="text-slate-600 font-bold animate-pulse">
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
              : 'Tidak ada akun pada filter status ini.'}
          </p>
        </div>
      ) : (
        <>
          {/* DESKTOP (TABEL >= xl) */}
          <div
            tabIndex={0}
            role="region"
            aria-label="Daftar pengguna sistem"
            className="hidden xl:block card-modern overflow-x-auto custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <table className="w-full text-left text-sm border-collapse min-w-[1040px]">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="p-4 label-modern">Nama Lengkap</th>
                  <th className="p-4 label-modern">Username</th>
                  <th className="p-4 label-modern text-center">Hak Akses</th>
                  <th className="p-4 label-modern text-center">Status</th>
                  <th className="p-4 label-modern text-center">Tanda Tangan</th>
                  <th className="p-4 label-modern">Login Terakhir</th>
                  <th className="p-4 label-modern">Akun Dibuat</th>
                  <th className="p-4 label-modern text-center w-64">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const meta = getRoleMeta(u.role);
                  const isSelf = u.id === currentUserId;

                  return (
                    <tr
                      key={u.id}
                      className={`transition-colors ${
                        u.is_banned
                          ? 'bg-slate-50/70 opacity-75 hover:opacity-100'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-black text-white shrink-0 shadow-sm bg-gradient-to-br ${
                              u.is_banned
                                ? 'from-slate-400 to-slate-500'
                                : meta.avatarClass
                            }`}
                          >
                            {getInitial(u)}
                          </div>
                          <div>
                            <div className="font-bold text-slate-800 flex items-center gap-2">
                              <span
                                className={
                                  u.is_banned ? 'line-through text-slate-500' : ''
                                }
                              >
                                {u.full_name || u.username || (
                                  <span className="text-slate-600 italic font-normal">
                                    Belum diisi
                                  </span>
                                )}
                              </span>
                              {isSelf && (
                                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
                                  Anda
                                </span>
                              )}
                            </div>
                            {!u.full_name && u.username && (
                              <div className="text-[11px] text-slate-600">
                                Nama lengkap belum diset
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-4 font-mono font-bold text-blue-700">
                        {u.username || (
                          <span className="text-slate-600 italic font-sans font-normal">
                            belum diset
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <span className={meta.badgeClass}>{meta.label}</span>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        {u.is_banned ? (
                          <span className="badge-danger">Nonaktif</span>
                        ) : (
                          <span className="badge-success">Aktif</span>
                        )}
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        {u.has_signature ? (
                          <span className="badge-success">Sudah Unggah</span>
                        ) : (
                          <span className="badge-neutral">Belum</span>
                        )}
                      </td>
                      <td className="p-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {fmtUserDateTime(u.last_sign_in_at)}
                      </td>
                      <td className="p-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {fmtUserDate(u.created_at)}
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-2">
                          {isSuperAdmin ||
                          u.role?.toLowerCase() !== 'superadmin' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(u)}
                                className="text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-2 rounded-lg transition-colors whitespace-nowrap"
                              >
                                {isSuperAdmin ? 'Edit Profil' : 'Edit Nama'}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleOpenPasswordModal(u)}
                                className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-2 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <svg
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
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

                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() => setStatusTarget(u)}
                                  className={`text-xs font-bold px-3 py-2 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                                    u.is_banned
                                      ? 'text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100'
                                      : 'text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100'
                                  }`}
                                >
                                  {u.is_banned ? 'Aktifkan' : 'Nonaktifkan'}
                                </button>
                              )}
                            </>
                          ) : (
                            <span className="text-xs font-semibold text-slate-600 italic">
                              Khusus Superadmin
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* MOBILE & TABLET (KARTU < xl) */}
          <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredUsers.map((u) => {
              const meta = getRoleMeta(u.role);
              const isSelf = u.id === currentUserId;

              return (
                <div
                  key={u.id}
                  className={`card-modern p-4 sm:p-5 flex flex-col gap-3 ${
                    u.is_banned ? 'bg-slate-50/70 opacity-80' : ''
                  }`}
                >
                  <div className="flex justify-between items-start gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-black text-white shrink-0 shadow-sm bg-gradient-to-br ${
                          u.is_banned
                            ? 'from-slate-400 to-slate-500'
                            : meta.avatarClass
                        }`}
                      >
                        {getInitial(u)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-bold text-slate-900 flex items-center gap-1.5 min-w-0">
                          <span
                            className={`min-w-0 truncate ${
                              u.is_banned ? 'line-through text-slate-500' : ''
                            }`}
                          >
                            {u.full_name || u.username || (
                              <span className="text-slate-600 italic font-normal">
                                Belum diisi
                              </span>
                            )}
                          </span>
                          {isSelf && (
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                              Anda
                            </span>
                          )}
                        </h3>
                        <p className="font-mono text-xs font-bold text-blue-700 truncate">
                          {u.username || 'belum diset'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={meta.badgeClass}>{meta.label}</span>
                      {u.is_banned ? (
                        <span className="badge-danger">Nonaktif</span>
                      ) : (
                        <span className="badge-success">Aktif</span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs bg-slate-50 rounded-lg p-3 border border-slate-100">
                    <div className="min-w-0">
                      <span className="text-slate-600 block">TTD</span>
                      <span
                        className={
                          u.has_signature
                            ? 'font-bold text-emerald-700'
                            : 'font-semibold text-slate-600'
                        }
                      >
                        {u.has_signature ? 'Sudah Unggah' : 'Belum'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-slate-600 block">Login Terakhir</span>
                      <span className="font-semibold text-slate-800 tabular-nums break-words">
                        {fmtUserDateTime(u.last_sign_in_at)}
                      </span>
                    </div>
                    <div className="min-w-0 col-span-2 sm:col-span-1">
                      <span className="text-slate-600 block">Dibuat</span>
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {fmtUserDate(u.created_at)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-end items-center gap-2 pt-3 border-t border-slate-100 mt-auto">
                    {isSuperAdmin ||
                    u.role?.toLowerCase() !== 'superadmin' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(u)}
                          className="min-h-[44px] sm:min-h-[38px] text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 rounded-lg transition-colors"
                        >
                          {isSuperAdmin ? 'Edit Profil' : 'Edit Nama'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenPasswordModal(u)}
                          className="min-h-[44px] sm:min-h-[38px] text-xs font-bold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3.5 py-2 rounded-lg transition-colors inline-flex items-center gap-1.5"
                        >
                          <svg
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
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

                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => setStatusTarget(u)}
                            className={`min-h-[44px] sm:min-h-[38px] text-xs font-bold px-3.5 py-2 rounded-lg transition-colors ${
                              u.is_banned
                                ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                                : 'text-rose-600 bg-rose-50 hover:bg-rose-100'
                            }`}
                          >
                            {u.is_banned ? 'Aktifkan' : 'Nonaktifkan'}
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="text-xs font-semibold text-slate-600 italic">
                        Khusus Superadmin
                      </span>
                    )}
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
                  · {(selectedUser.role ?? '-').toUpperCase()}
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
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-600 hover:text-slate-700 rounded transition-colors"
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
                      : 'text-slate-600'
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

      {/* MODAL KONFIRMASI NONAKTIFKAN / AKTIFKAN AKUN */}
      <Modal
        isOpen={Boolean(statusTarget)}
        onClose={() => {
          if (!togglingStatus) setStatusTarget(null);
        }}
        title={
          statusTarget?.is_banned
            ? 'Aktifkan Kembali Akun?'
            : 'Nonaktifkan (Void) Akun?'
        }
        footer={
          <>
            <button
              type="button"
              disabled={togglingStatus}
              onClick={() => setStatusTarget(null)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={togglingStatus}
              onClick={handleConfirmToggleStatus}
              className={statusTarget?.is_banned ? 'btn-primary' : 'btn-danger'}
            >
              {togglingStatus
                ? 'Memproses...'
                : statusTarget?.is_banned
                  ? 'Ya, Aktifkan Akun'
                  : 'Ya, Nonaktifkan Akun'}
            </button>
          </>
        }
      >
        {statusTarget && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-black text-white shrink-0 shadow-sm bg-gradient-to-br ${getRoleMeta(statusTarget.role).avatarClass}`}
              >
                {getInitial(statusTarget)}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-800 truncate">
                  {statusTarget.full_name || statusTarget.username || 'Pengguna'}
                </div>
                <div className="text-xs text-slate-500 truncate">
                  <span className="font-mono font-semibold text-blue-700">
                    {statusTarget.username || 'belum diset'}
                  </span>{' '}
                  · {(statusTarget.role ?? '-').toUpperCase()}
                </div>
              </div>
            </div>

            {statusTarget.is_banned ? (
              <p className="text-sm text-slate-600 leading-relaxed">
                Akun ini akan <strong>diaktifkan kembali</strong> sehingga
                pengguna bisa login dan mengakses sistem sesuai hak aksesnya.
              </p>
            ) : (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-900 space-y-1.5 leading-relaxed">
                <p className="font-bold text-rose-800">
                  Akun yang dinonaktifkan langsung diblokir untuk login.
                </p>
                <p className="text-rose-800">
                  Seluruh riwayat dokumen (QO, SO, DO, Invoice, Pembelian), nama
                  pembuat, tanda tangan lama, dan catatan audit log tetap{' '}
                  <strong>utuh</strong>. Anda bisa mengaktifkan akun ini
                  kembali kapan saja.
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>
      {/* MODAL EDIT PROFIL (NAMA LENGKAP UNTUK ATASAN, NAMA + ROLE UNTUK SUPERADMIN) */}
      <Modal
        isOpen={Boolean(editTarget)}
        onClose={() => {
          if (!savingProfile) setEditTarget(null);
        }}
        title={
          isSuperAdmin
            ? 'Edit Nama Lengkap & Role'
            : 'Edit Nama Lengkap Pengguna'
        }
        footer={
          <>
            <button
              type="button"
              disabled={savingProfile}
              onClick={() => setEditTarget(null)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              form="editUserProfileForm"
              disabled={savingProfile}
              className="btn-primary"
            >
              {savingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </>
        }
      >
        {editTarget && (
          <form
            id="editUserProfileForm"
            onSubmit={handleSaveProfile}
            className="space-y-4"
          >
            <div>
              <label htmlFor="edit-user-fullname" className="label-modern">
                Nama Lengkap *
              </label>
              <input
                id="edit-user-fullname"
                type="text"
                required
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                placeholder="Nama lengkap untuk tanda tangan dokumen"
                className="input-modern mt-1"
              />
            </div>

            {isSuperAdmin && (
              <div>
                <label htmlFor="edit-user-role" className="label-modern">
                  Hak Akses (Role) *
                </label>
                <select
                  id="edit-user-role"
                  value={editRole}
                  disabled={editTarget.id === currentUserId}
                  onChange={(e) => setEditRole(e.target.value)}
                  className="input-modern mt-1 font-bold"
                >
                  <option value="admin">Admin Operasional</option>
                  <option value="atasan">Direktur / Atasan</option>
                  <option value="superadmin">Superadmin</option>
                </select>
                {editTarget.id === currentUserId && (
                  <p className="text-xs text-slate-600 mt-1">
                    Role Superadmin milik Anda sendiri tidak dapat diturunkan.
                  </p>
                )}
              </div>
            )}
          </form>
        )}
      </Modal>
    </div>
  );
}
