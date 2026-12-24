import type { ExpenseCategory, ExpenseClaimDto, ExpenseLineDto } from '@shakti/contracts';
import { clientId } from '../../screens/client-id';
import { istDay } from '../../screens/ist';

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

export const newLine = (): EditLine => ({
  id: clientId(),
  category: 'travel',
  spentOn: istDay(new Date()),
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

/** What a refusal may name of a spend: its receipt or its job. */
export type SpendPart = 'receiptFileId' | 'projectId';
const REFUSED_PART = /^lines\.(\d+)\.(receiptFileId|projectId)$/;

/**
 * The spend a refusal is about: its `field` counts the spends in the order they were sent, which
 * the form may have changed since.
 */
export function refusedSpend(
  field: string | undefined,
  sent: readonly EditLine[],
): { line: EditLine; part: SpendPart } | undefined {
  const [, place, part] = REFUSED_PART.exec(field ?? '') ?? [];
  const line = sent[Number(place)];
  return line === undefined ? undefined : { line, part: part as SpendPart };
}

/** A spend's receipt or job as it is now: another value is another name, and so is another spend. */
export const partName = (line: EditLine, part: SpendPart): string =>
  `spend.${line.id}.${part}.${line[part] ?? ''}`;

/** Whether a failure's field is a spend's, named by `partName`. */
export const namesSpend = (field: string | undefined): boolean =>
  field?.startsWith('spend.') === true;

/**
 * The other claim of the person's that holds a receipt of `claim` now, if one does: a claim not
 * turned down keeps its receipts, so the spends of `claim` are asked for there already.
 */
export function claimHolding(
  claim: ExpenseClaimDto,
  claims: readonly ExpenseClaimDto[],
): ExpenseClaimDto | undefined {
  const receipts = new Set(claim.lines.flatMap((l) => l.receiptFileId ?? []));
  return claims.find(
    (c) =>
      c.id !== claim.id &&
      c.state !== 'rejected' &&
      c.lines.some((l) => l.receiptFileId !== null && receipts.has(l.receiptFileId)),
  );
}

/** Whether the form holds something its last save, or its opening, did not. */
export const claimChanged = (
  last: Pick<Editing, 'entityId' | 'lines'>,
  now: Pick<Editing, 'entityId' | 'lines'>,
): boolean =>
  JSON.stringify([last.entityId, last.lines]) !== JSON.stringify([now.entityId, now.lines]);
