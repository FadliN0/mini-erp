-- ============================================================================
-- Migration 18: Audit Trail untuk Invoices, Invoice Items, dan Payments
-- Menambahkan mapping doc_id untuk invoice_items & payments pada
-- public.log_document_change() serta memasang trigger audit pada tabel
-- invoices, invoice_items, dan payments agar tab "Riwayat" di detail Invoice
-- mencatat seluruh perubahan (terbit, edit term/diskon/tanggal, bayar, batal, reopen).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.log_document_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_new  jsonb;
  v_old  jsonb;
  v_doc  uuid;
  v_rec  uuid;
BEGIN
  SELECT COALESCE(NULLIF(TRIM(full_name), ''), NULLIF(TRIM(username), ''))
    INTO v_name FROM public.profiles WHERE id = auth.uid();

  v_new := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  v_old := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;

  v_rec := COALESCE((v_new->>'id')::uuid, (v_old->>'id')::uuid);
  v_doc := CASE TG_TABLE_NAME
             WHEN 'quotation_items'      THEN COALESCE((v_new->>'quotation_id')::uuid, (v_old->>'quotation_id')::uuid)
             WHEN 'sales_order_items'    THEN COALESCE((v_new->>'so_id')::uuid,        (v_old->>'so_id')::uuid)
             WHEN 'delivery_order_items' THEN COALESCE((v_new->>'do_id')::uuid,        (v_old->>'do_id')::uuid)
             WHEN 'purchase_items'       THEN COALESCE((v_new->>'purchase_id')::uuid,  (v_old->>'purchase_id')::uuid)
             WHEN 'invoice_items'        THEN COALESCE((v_new->>'invoice_id')::uuid,   (v_old->>'invoice_id')::uuid)
             WHEN 'payments'             THEN COALESCE((v_new->>'invoice_id')::uuid,   (v_old->>'invoice_id')::uuid)
             ELSE v_rec END;

  INSERT INTO public.document_audit_log
    (table_name, doc_id, record_id, action, changed_by, changed_by_id, old_data, new_data)
  VALUES
    (TG_TABLE_NAME, v_doc, v_rec, TG_OP,
     COALESCE(v_name, '(tanpa login)'), auth.uid(), v_old, v_new);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_invoices ON public.invoices;
CREATE TRIGGER trg_audit_invoices
  AFTER INSERT OR UPDATE OR DELETE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.log_document_change();

DROP TRIGGER IF EXISTS trg_audit_invoice_items ON public.invoice_items;
CREATE TRIGGER trg_audit_invoice_items
  AFTER INSERT OR UPDATE OR DELETE ON public.invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.log_document_change();

DROP TRIGGER IF EXISTS trg_audit_payments ON public.payments;
CREATE TRIGGER trg_audit_payments
  AFTER INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.log_document_change();
