import type {
  ExpenseCategory,
  ExpenseClaimDto,
  ExpenseLineDto,
  UpdateExpenseClaimInput,
} from '@shakti/contracts';
import { clientId } from '../../screens/client-id';
import { moneyFromTyped } from '../../screens/typed-money';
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

/** The spends as the claim's commands take them, and as the office has them (`seen`). */
export type OfficeLines = NonNullable<UpdateExpenseClaimInput['seen']>['lines'];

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
export const editLine = (
  line: Pick<ExpenseLineDto, keyof EditLine>,
  id: string = line.id,
): EditLine => ({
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

/**
 * How many things the form holds that its last save, or its opening, did not: each spend changed,
 * added or taken off, and another company.
 */
export function claimChanges(
  last: Pick<Editing, 'entityId' | 'lines'>,
  now: Pick<Editing, 'entityId' | 'lines'>,
): number {
  const before = new Map(last.lines.map((l) => [l.id, JSON.stringify(l)]));
  const kept = new Set(now.lines.map((l) => l.id));
  return (
    (last.entityId === now.entityId ? 0 : 1) +
    now.lines.filter((l) => before.get(l.id) !== JSON.stringify(l)).length +
    last.lines.filter((l) => !kept.has(l.id)).length
  );
}

/**
 * The spends that are the same in both, which a notice of what changed counts and does not repeat.
 */
export function sameSpends(a: OfficeLines, b: OfficeLines): ReadonlySet<string> {
  // The parts in one order, whoever wrote them.
  const said = (line: OfficeLines[number]) => JSON.stringify(Object.entries(editLine(line)));
  const inB = new Map(b.map((line) => [line.id, said(line)]));
  return new Set(a.flatMap((line) => (inB.get(line.id) === said(line) ? [line.id] : [])));
}

/**
 * The sum of the amounts typed so far, as `740.00`, for the foot of a form nothing has saved yet.
 * An amount not finished counts for nothing. The claim's own total comes from the server.
 */
export function typedTotal(lines: readonly Pick<EditLine, 'amount'>[]): string {
  const paise = lines.reduce(
    (sum, l) => sum + BigInt((moneyFromTyped(l.amount) ?? '0.00').replace('.', '')),
    0n,
  );
  const digits = paise.toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** What a spend still lacks. */
export type SpendProblem = 'amount' | 'spentOn' | 'description' | 'receipt';

/** Everything a spend lacks to be saved, and to be sent the photo of its bill too. */
export function spendProblems(line: EditLine, sending: boolean): SpendProblem[] {
  const amount = moneyFromTyped(line.amount);
  const problems: [SpendProblem, boolean][] = [
    ['amount', amount === undefined || /^0+\.00$/.test(amount)],
    ['spentOn', line.spentOn === ''],
    ['description', line.description.trim().length < 2],
    ['receipt', sending && line.receiptFileId === null],
  ];
  return problems.flatMap(([name, missing]) => (missing ? [name] : []));
}
