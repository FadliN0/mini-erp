-- Tambah role 'superadmin' pada CHECK constraint public.profiles
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (lower(role) IN ('admin', 'atasan', 'superadmin'));

-- Promosikan akun superadmin pemilik
UPDATE public.profiles
   SET role = 'superadmin'
 WHERE username = 'fadli.super';
