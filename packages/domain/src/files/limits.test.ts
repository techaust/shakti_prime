import {
  FilePresignRequest,
  IMPORT_LIMITS,
  MAX_UPLOAD_BYTES,
  newId,
  WHATSAPP_RECORDING_TYPES,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { assertFileKey } from '../ports/file-store';
import { UPLOAD_LIMITS, uploadKey, uploadLimitProblem } from './limits';
import { UPLOADABLE_PURPOSES } from './purposes';

describe('upload limits', () => {
  it('has limits for every purpose a person may upload', () => {
    for (const purpose of UPLOADABLE_PURPOSES) expect(UPLOAD_LIMITS[purpose]).toBeDefined();
  });

  it('never allows more than the contract’s largest upload', () => {
    for (const limit of Object.values(UPLOAD_LIMITS)) {
      expect(limit.maxBytes).toBeLessThanOrEqual(MAX_UPLOAD_BYTES);
    }
  });

  it('takes a file of exactly the largest size and refuses one byte more', () => {
    const max = UPLOAD_LIMITS.entity_logo?.maxBytes ?? 0;
    expect(uploadLimitProblem('entity_logo', 'image/png', max)).toBeUndefined();
    expect(uploadLimitProblem('entity_logo', 'image/png', max + 1)).toBe('file_too_large');
  });

  it('refuses a type the purpose does not take', () => {
    expect(uploadLimitProblem('entity_logo', 'application/pdf', 10)).toBe('file_type_not_allowed');
    expect(uploadLimitProblem('quote_pdf', 'image/jpeg', 10)).toBe('file_type_not_allowed');
    expect(uploadLimitProblem('signed_quote', 'image/svg+xml', 10)).toBe('file_type_not_allowed');
    expect(uploadLimitProblem('import', 'application/pdf', 10)).toBe('file_type_not_allowed');
    expect(uploadLimitProblem('entity_logo', 'text/csv', 10)).toBe('file_type_not_allowed');
  });

  it('takes an import file as a CSV or a workbook up to the import limit', () => {
    const max = IMPORT_LIMITS.maxFileBytes;
    expect(uploadLimitProblem('import', 'text/csv', max)).toBeUndefined();
    const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    expect(uploadLimitProblem('import', xlsx, 10)).toBeUndefined();
    expect(uploadLimitProblem('import', 'text/csv', max + 1)).toBe('file_too_large');
    expect(uploadKey(1, 'import', newId(), 'text/csv')).toMatch(/^1\/import\/[0-9a-f-]+\.csv$/);
  });

  it('takes a vault file as a photo, a PDF, a Word document or a workbook, never a CSV', () => {
    const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    for (const type of ['image/jpeg', 'application/pdf', docx, xlsx]) {
      expect(uploadLimitProblem('knowledge', type, 10)).toBeUndefined();
    }
    expect(uploadLimitProblem('knowledge', 'text/csv', 10)).toBe('file_type_not_allowed');
    expect(uploadLimitProblem('import', docx, 10)).toBe('file_type_not_allowed');
    expect(uploadKey(1, 'knowledge', newId(), docx)).toMatch(/^1\/knowledge\/[0-9a-f-]+\.docx$/);
  });

  it('takes a vault recording as a WAV of up to 25 MB, every other vault file up to 15 MB', () => {
    const mb = 1024 * 1024;
    expect(uploadLimitProblem('knowledge', 'audio/wav', 25 * mb)).toBeUndefined();
    expect(uploadLimitProblem('knowledge', 'audio/wav', 25 * mb + 1)).toBe('file_too_large');
    expect(uploadLimitProblem('knowledge', 'application/pdf', 15 * mb + 1)).toBe('file_too_large');
    for (const type of ['audio/mpeg', 'audio/mp4', 'audio/ogg']) {
      expect(uploadLimitProblem('knowledge', type, 10)).toBe('file_type_not_allowed');
    }
    expect(uploadLimitProblem('consent_evidence', 'audio/wav', 10)).toBe('file_type_not_allowed');
    expect(uploadKey(1, 'knowledge', newId(), 'audio/wav')).toMatch(
      /^1\/knowledge\/[0-9a-f-]+\.wav$/,
    );
  });

  it('keeps a customer’s WhatsApp sound or video of up to 16 MB, for that purpose and no upload', () => {
    const mb = 1024 * 1024;
    for (const type of WHATSAPP_RECORDING_TYPES) {
      expect(uploadLimitProblem('whatsapp_media', type, 16 * mb)).toBeUndefined();
      expect(uploadLimitProblem('whatsapp_media', type, 16 * mb + 1)).toBe('file_too_large');
      for (const purpose of UPLOADABLE_PURPOSES) {
        expect(uploadLimitProblem(purpose, type, 10)).toBe('file_type_not_allowed');
      }
      const presign = { entityId: 1, purpose: 'whatsapp_media', name: 'a', contentType: type };
      expect(
        FilePresignRequest.safeParse({ ...presign, size: 1, sha256: 'a'.repeat(64) }).success,
      ).toBe(false);
    }
    expect(uploadLimitProblem('whatsapp_media', 'image/webp', 15 * mb + 1)).toBe('file_too_large');
    for (const type of ['audio/wav', 'video/quicktime', 'video/webm', 'image/gif']) {
      expect(uploadLimitProblem('whatsapp_media', type, 10)).toBe('file_type_not_allowed');
    }
    expect(uploadKey(1, 'whatsapp_media', newId(), 'audio/ogg')).toMatch(
      /^1\/whatsapp_media\/[0-9a-f-]+\.ogg$/,
    );
  });

  it('makes a safe key per company, purpose and file', () => {
    const id = newId();
    const key = uploadKey(3, 'letterhead', id, 'image/webp');
    expect(key).toBe(`3/letterhead/${id}.webp`);
    expect(() => {
      assertFileKey(key);
    }).not.toThrow();
  });
});
