import { z } from 'zod';
import { IdSchema } from '../ids';

/** The kinds of record that open on a page of their own and belong to a company. */
export const RECORD_KINDS = [
  'agentRun',
  'attendanceCheckIn',
  'attendanceCorrection',
  'crew',
  'customer',
  'dispatch',
  'employee',
  'expenseClaim',
  'import',
  'knowledgeFile',
  'lead',
  'leaveRequest',
  'order',
  'paper',
  'priceList',
  'privacyCase',
  'privacyIncident',
  'project',
  'purchaseOrder',
  'quote',
  'serial',
  'stockCount',
  'stockReturn',
  'tallyCheck',
  'tallyRecord',
  'visit',
  'warrantyClaim',
] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

/** Which record is looked for, among those the caller may read. */
export const RecordPlaceInput = z.object({ kind: z.enum(RECORD_KINDS), id: IdSchema }).strict();
export type RecordPlaceInput = z.infer<typeof RecordPlaceInput>;

/** The kinds a notice to whoever looks after a lead opens: its customer, and a quote on it. */
export const LOOKED_AFTER_KINDS = ['customer', 'quote'] as const satisfies readonly RecordKind[];
export type LookedAfterKind = (typeof LOOKED_AFTER_KINDS)[number];
export const LookedAfterInput = z
  .object({ kind: z.enum(LOOKED_AFTER_KINDS), id: IdSchema })
  .strict();

/** The address of a page that showed nothing, as the browser has it. */
export const PageAddressInput = z
  .object({ pathname: z.string().max(512), search: z.string().max(2048) })
  .strict();
export type PageAddressInput = z.infer<typeof PageAddressInput>;
