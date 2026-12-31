'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/Alert';
import { saveSignaturePath, deleteSignature } from './actions';

const MAX_SIGNATURE_BYTES = 500 * 1024;
const ALLOWED_TYPES = ['image/png', 'image/jpeg'];

type ProfileClientProps = {
  userId: string;
  fullName: string | null;
  username: string | null;
  role: string | null;
  initialSignaturePath: string | null;
  initialSignatureUrl: string | null;
};

function validateSignatureFile(file: File | null): string | null {
  if (!file) {
    return 'Silakan pilih file gambar tanda tangan terlebih dahulu.';
  }
  if (!ALLOWED_TYPES.includes(file.type)) {
    return 'Format file tidak didukung. Gunakan file PNG atau JPG.';
  }
  if (file.size > MAX_SIGNATURE_BYTES) {
    return 'Ukuran file terlalu besar. Maksimal 500 KB.';
  }
  return null;
}

export default function ProfileClient({
  userId,
  fullName,
  username,
  role,
  initialSignaturePath,
  initialSignatureUrl,
}: ProfileClientProps) {
  const router = useRouter();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [signaturePath, setSignaturePath] = useState<string | null>(initialSignaturePath);
  const [signatureUrl, setSignatureUrl] = useState<string | null>(initialSignatureUrl);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  const clearLocalPreview = () => {
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setLocalPreviewUrl(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    clearLocalPreview();

    if (!file) {
      setSelectedFile(null);
      setFileError(null);
      return;
    }

    const validationError = validateSignatureFile(file);
    if (validationError) {
      setSelectedFile(null);
      setFileError(validationError);
      return;
    }

    setFileError(null);
    setSelectedFile(file);
    setLocalPreviewUrl(URL.createObjectURL(file));
  };

  const handleUpload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const validationError = validateSignatureFile(selectedFile);
    if (validationError || !selectedFile) {
      setFileError(validationError);
      fileInputRef.current?.focus();
      return;
    }

    setUploading(true);
    try {
      const path = `${userId}/${Date.now()}.png`;

      const { error: uploadError } = await supabase.storage
        .from('signatures')
        .upload(path, selectedFile, {
          contentType: selectedFile.type,
          upsert: false,
        });

      if (uploadError) {
        toast.error(`Gagal mengunggah file tanda tangan: ${uploadError.message}`, 'Gagal Upload');
        return;
      }

      const result = await saveSignaturePath(path);
      if (!result.success) {
        await supabase.storage.from('signatures').remove([path]);
        toast.error(`Gagal menyimpan tanda tangan: ${result.error}`, 'Error');
        return;
      }

      setSignaturePath(path);
      if (result.signatureUrl) {
        setSignatureUrl(result.signatureUrl);
      }
      clearLocalPreview();
      setSelectedFile(null);
      setFileError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }

      toast.success('Tanda tangan berhasil diunggah dan disimpan.', 'Sukses');
      router.refresh();
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!signaturePath && !signatureUrl) return;

    setDeleting(true);
    try {
      const result = await deleteSignature();
      if (!result.success) {
        toast.error(`Gagal menghapus tanda tangan: ${result.error}`, 'Error');
        return;
      }

      setSignaturePath(null);
      setSignatureUrl(null);
      clearLocalPreview();
      setSelectedFile(null);
      setFileError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }

      toast.success('Tanda tangan berhasil dihapus.', 'Sukses');
      router.refresh();
    } finally {
      setDeleting(false);
    }
  };

  const roleLabel =
    role?.toLowerCase() === 'superadmin'
      ? 'Superadmin'
      : role?.toLowerCase() === 'atasan'
        ? 'Direktur / Atasan'
        : role?.toLowerCase() === 'admin'
          ? 'Admin Operasional'
          : role || '-';

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-10">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Profil Saya</h1>
        <p className="text-sm text-slate-600">
          Informasi akun dan pengaturan tanda tangan digital untuk dokumen penawaran (Quotation).
        </p>
      </div>

      {/* Informasi Akun (Read-Only) */}
      <section
        aria-labelledby="account-info-heading"
        className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm"
      >
        <div className="border-b pb-4 mb-6">
          <h2 id="account-info-heading" className="text-lg font-bold text-slate-800">
            Informasi Akun
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <div className="min-w-0">
            <span className="block text-xs font-bold text-gray-500 uppercase">
              Nama Lengkap
            </span>
            <p className="mt-1 p-3 rounded-xl bg-gray-50 border border-gray-200 font-semibold text-gray-800 break-words">
              {fullName || <span className="text-slate-600 italic font-normal">Belum diisi</span>}
            </p>
          </div>

          <div className="min-w-0">
            <span className="block text-xs font-bold text-gray-500 uppercase">
              Username
            </span>
            <p className="mt-1 p-3 rounded-xl bg-gray-50 border border-gray-200 font-semibold text-gray-800 break-words">
              {username || <span className="text-slate-600 italic font-normal">Belum diset</span>}
            </p>
          </div>

          <div className="min-w-0 sm:col-span-2 lg:col-span-1">
            <span className="block text-xs font-bold text-gray-500 uppercase">
              Hak Akses (Role)
            </span>
            <p className="mt-1 p-3 rounded-xl bg-gray-50 border border-gray-200 font-semibold text-gray-800 break-words">
              {roleLabel}
            </p>
          </div>
        </div>
      </section>

      {/* Pengaturan Tanda Tangan */}
      <section
        aria-labelledby="signature-form-heading"
        className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm space-y-6"
      >
        <div className="border-b pb-4">
          <h2 id="signature-form-heading" className="text-lg font-bold text-slate-800">
            Tanda Tangan Dokumen
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            Tanda tangan ini akan ditampilkan bersama stempel perusahaan pada kolom &ldquo;Quote by&rdquo; saat Quotation dicetak (status Sent). Mengganti tanda tangan tidak akan mengubah dokumen lama yang sudah dikirim.
          </p>
        </div>

        {/* Preview Tanda Tangan Saat Ini */}
        <div>
          <span className="block text-xs font-bold text-gray-500 uppercase mb-2">
            Tanda Tangan Saat Ini
          </span>
          <div className="h-32 rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 flex items-center justify-center p-4">
            {signatureUrl ? (
              <Image
                src={signatureUrl}
                alt="Tanda tangan saat ini"
                width={240}
                height={96}
                unoptimized
                className="h-24 w-auto max-w-full object-contain"
              />
            ) : signaturePath ? (
              <p className="text-sm text-amber-700 italic text-center">
                File tanda tangan tersimpan tidak dapat dimuat. Silakan hapus atau unggah ulang.
              </p>
            ) : (
              <p className="text-sm text-slate-600 italic">
                Belum ada tanda tangan yang diunggah.
              </p>
            )}
          </div>
        </div>

        {/* Form Upload Tanda Tangan */}
        <form
          onSubmit={handleUpload}
          aria-labelledby="signature-form-heading"
          noValidate
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="signature-file"
              className="block text-xs font-bold text-gray-500 uppercase mb-1"
            >
              Pilih File Tanda Tangan Baru
            </label>
            <input
              ref={fileInputRef}
              id="signature-file"
              name="signature"
              type="file"
              accept="image/png,image/jpeg"
              onChange={handleFileChange}
              aria-invalid={fileError ? 'true' : undefined}
              aria-describedby={fileError ? 'signature-help signature-error' : 'signature-help'}
              className="w-full min-h-[44px] border-2 border-slate-200 p-2 rounded-xl text-sm text-slate-800 file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-600 transition-colors"
            />
            <p id="signature-help" className="text-xs text-slate-600 mt-1.5">
              Format yang didukung: PNG atau JPG (disarankan PNG latar transparan). Ukuran maksimal 500 KB.
            </p>
            {fileError && (
              <p
                id="signature-error"
                role="alert"
                className="text-xs font-semibold text-red-600 mt-1.5"
              >
                {fileError}
              </p>
            )}
          </div>

          {localPreviewUrl && (
            <div>
              <span className="block text-xs font-bold text-blue-600 uppercase mb-1.5">
                Pratinjau File Baru (Belum Disimpan)
              </span>
              <div className="h-28 rounded-xl border border-blue-200 bg-blue-50/40 flex items-center justify-center p-3">
                <Image
                  src={localPreviewUrl}
                  alt="Pratinjau tanda tangan baru"
                  width={200}
                  height={80}
                  unoptimized
                  className="h-20 w-auto max-w-full object-contain"
                />
              </div>
            </div>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3">
            {signatureUrl || signaturePath ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting || uploading}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl font-bold text-sm text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {deleting ? 'Menghapus...' : 'Hapus Tanda Tangan'}
              </button>
            ) : (
              <div className="hidden sm:block" />
            )}

            <button
              type="submit"
              disabled={uploading || deleting}
              className="w-full sm:w-auto min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white px-6 py-2.5 rounded-xl font-bold text-sm shadow-sm transition-all disabled:bg-blue-300 disabled:shadow-none whitespace-nowrap"
            >
              {uploading ? 'Mengunggah...' : 'Upload Tanda Tangan'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
