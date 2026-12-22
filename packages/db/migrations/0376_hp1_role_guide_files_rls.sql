-- HP1 a role's one-page guide through the render worker (docs/03-roadmap-appendix/phase7.md §4;
-- ADR 0009). The guide prints only its own words, with no record or customer of the company, so it
-- is a `role_guide` file stored only by the worker (files.process) and read by every principal of
-- its company, as a logo is. The function is its latest definition (F3's `survey_photo`,
-- `signature` and `arrival_photo`, after J10's `discom_pack_pdf`, J6's `qc_photo`, F4's
-- `attendance_selfie` and `expense_receipt`, D2's `challan_pdf` and J3's `customer_document`) with
-- the one purpose added; packages/domain/src/files/purposes.ts mirrors it and a test compares the
-- two.
create or replace function app.file_purpose_grant(p_purpose text, p_access text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case p_access
    when 'write' then case p_purpose
      when 'import' then 'imports.write:entity'
      when 'quote_pdf' then 'files.process:entity'
      when 'signed_quote' then 'sales.quote.send:own'
      when 'entity_logo' then 'admin.entities.write:all'
      when 'letterhead' then 'admin.entities.write:all'
      when 'print_proof' then 'files.process:entity'
      when 'knowledge' then 'knowledge.vault.write:all'
      when 'consent_evidence' then 'crm.account.write:own'
      when 'vendor_quote' then 'procurement.rate.read:entity'
      when 'label_sheet' then 'files.process:entity'
      when 'proforma_pdf' then 'files.process:entity'
      when 'purchase_order_pdf' then 'files.process:entity'
      when 'customer_document' then 'documents.write:own'
      when 'arrival_photo' then 'inventory.dispatch.arrive:own'
      when 'challan_pdf' then 'files.process:entity'
      when 'attendance_selfie' then 'hr.attendance.record:own'
      when 'expense_receipt' then 'finance.expense.submit:own'
      when 'qc_photo' then 'projects.write:own'
      when 'discom_pack_pdf' then 'files.process:entity'
      when 'survey_photo' then 'projects.write:own'
      when 'signature' then 'projects.write:own'
      when 'role_guide' then 'files.process:entity'
    end
    when 'read' then case p_purpose
      when 'import' then 'imports.write'
      when 'quote_pdf' then 'crm.lead.read'
      when 'signed_quote' then 'crm.lead.read'
      when 'entity_logo' then 'company'
      when 'letterhead' then 'company'
      when 'print_proof' then 'admin.entities.write'
      when 'consent_evidence' then 'crm.account.write'
      when 'vendor_quote' then 'procurement.rate.read'
      when 'label_sheet' then 'inventory.stock.move'
      when 'proforma_pdf' then 'finance.read'
      when 'purchase_order_pdf' then 'procurement.rate.read'
      when 'arrival_photo' then 'inventory.stock.read'
      when 'challan_pdf' then 'inventory.stock.read'
      when 'attendance_selfie' then 'hr.attendance.record'
      when 'expense_receipt' then 'finance.expense.submit'
      when 'qc_photo' then 'projects.read'
      when 'survey_photo' then 'projects.read'
      when 'signature' then 'projects.read'
      when 'role_guide' then 'company'
    end
  end
$$;
