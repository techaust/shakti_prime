import type { ExpenseCategory, ExpenseLineDto } from '@shakti/contracts';
import { clientId } from '../../screens/client-id';

/** A company the person may claim in, by name. */
export interface ExpenseCompany {
  id: number;
  name: string;
}

/** A spend as the form holds it. */
export interface EditLine {
  id: string;
  category: ExpenseCategory;
  spentOn: string;
  amount: string;
  description: string;
  projectId: string | null;
  receiptFileId: string | null;
}

/** The claim in the form. */
export interface Editing {
  id: string;
  entityId: number;
  /** Whether the claim is saved already, so the next save changes it. */
  known: boolean;
  lines: EditLine[];
}

const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

export const newLine = (): EditLine => ({
  id: clientId(),
  category: 'travel',
  spentOn: today(),
  amount: '',
  description: '',
  projectId: null,
  receiptFileId: null,
});

/** A saved spend as the form holds it, under `id`: its own, or a new one for a copy. */
export const editLine = (line: ExpenseLineDto, id: string): EditLine => ({
  id,
  category: line.category,
  spentOn: line.spentOn,
  amount: line.amount,
  description: line.description,
  projectId: line.projectId,
  receiptFileId: line.receiptFileId,
});
