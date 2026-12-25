import { UPLOAD_LIMITS } from '@shakti/domain';

/** What a receipt may be, from the server's own limits (`UPLOAD_LIMITS`), for the form to say it. */
export function receiptLimit(): { contentTypes: string[]; maxBytes: number } {
  const found = UPLOAD_LIMITS.expense_receipt;
  if (found === undefined) throw new Error('expense_receipt has no upload limit');
  return { contentTypes: [...found.contentTypes], maxBytes: found.maxBytes };
}
