import { FILE_PURPOSES } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  FILE_PURPOSE_RULES,
  filePurposeGrant,
  UPLOADABLE_PURPOSES,
  uploadPermission,
} from './purposes';

describe('file purposes', () => {
  it('has a rule for every purpose', () => {
    expect(Object.keys(FILE_PURPOSE_RULES).sort()).toEqual([...FILE_PURPOSES].sort());
  });

  it('opens the upload flow to the purposes with a writer, an import file and the vault among them', () => {
    expect([...UPLOADABLE_PURPOSES].sort()).toEqual(
      [
        'consent_evidence',
        // J3: a customer's document, for a customer the uploader may file for.
        'customer_document',
        'entity_logo',
        'import',
        'knowledge',
        'letterhead',
        'print_proof',
        'proforma_pdf',
        'quote_pdf',
        'signed_quote',
        'vendor_quote',
        'label_sheet',
        'package_label_sheet',
        'qc_photo',
        'purchase_order_pdf',
        // HP1: a role's one-page guide (the render worker's, as the other printed files).
        'role_guide',
        // F4: a check-in's selfie and an expense line's receipt.
        'attendance_selfie',
        'expense_receipt',
        'arrival_photo',
        'challan_pdf',
        // J11: a project's handover kit.
        'handover_kit_pdf',
        // F3: a survey's photo and the customer's signature at handover.
        'survey_photo',
        'signature',
        // J10: a gate's DISCOM pack, stored by the render worker.
        'discom_pack_pdf',
      ].sort(),
    );
    expect(uploadPermission.of({ purpose: 'import' })).toEqual({
      permission: 'imports.write',
      minScope: 'entity',
    });
    expect(uploadPermission.of({ purpose: 'knowledge' })).toEqual({
      permission: 'knowledge.vault.write',
      minScope: 'all',
    });
    expect(uploadPermission.of({ purpose: 'job_photo' })).toBeNull();
    expect(uploadPermission.of({ purpose: 'entity_logo' })).toEqual({
      permission: 'admin.entities.write',
      minScope: 'all',
    });
  });

  it('lists every permission an upload can need', () => {
    expect([...uploadPermission.keys].sort()).toEqual(
      [
        'admin.entities.write',
        'crm.account.write',
        'documents.write',
        'files.process',
        'finance.expense.submit',
        'hr.attendance.record',
        'imports.write',
        'inventory.dispatch.arrive',
        'knowledge.vault.write',
        'procurement.rate.read',
        'projects.write',
        'sales.quote.send',
      ].sort(),
    );
  });

  it('answers in the shape of app.file_purpose_grant()', () => {
    expect(filePurposeGrant('import', 'write')).toBe('imports.write:entity');
    expect(filePurposeGrant('import', 'read')).toBe('imports.write');
    expect(filePurposeGrant('letterhead', 'read')).toBe('company');
    expect(filePurposeGrant('knowledge', 'write')).toBe('knowledge.vault.write:all');
    // A vault file is read with its vault entry, by sensitivity (files_knowledge_read), never by
    // the general rule.
    expect(filePurposeGrant('knowledge', 'read')).toBeNull();
    // J3: a customer document is uploaded with documents.write and read with its document, a
    // sensitive one only with documents.sensitive.read (files_customer_document_read).
    expect(filePurposeGrant('customer_document', 'write')).toBe('documents.write:own');
    expect(filePurposeGrant('customer_document', 'read')).toBeNull();
  });
});
