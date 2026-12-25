import {
  DomainError,
  DownloadSalarySheetInput,
  FileReservationSchema,
  IssueSalarySheetInput,
  newId,
  RecordSalarySheetFileInput,
  ReserveFileDto,
  ReserveSalarySheetFileInput,
  SALARY_SHEET_CONTENT_TYPE,
  SalarySheetAsRead,
  SalarySheetContentDto,
  SalarySheetDownloadDto,
  SalarySheetFileDto,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, eq, sql } from 'drizzle-orm';
import { assertAsRead, markOf } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { uploadKey } from '../../files/limits';
import { assertBytesStored } from '../../files/row-first';
import { salarySheetMonthClosed } from '../../hr/salary-sheet';
import { monthEndOf } from '../../queries/finance/stock-valuation';
import { readSalarySheetContent, salarySheetMonth } from '../../queries/hr/salary-sheets';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1, question 9 (a), PRD
 * HR-04). A holder of `hr.export` for the company (the Executive, Accounts and the HR Admin) makes
 * a company's sheet for a month over in India as a version that is never changed, records the
 * workbook the BOS made of it, and downloads it. A correction is the next version with its reason.
 * People only; no event (no worker reads one). The audit rows carry ids, the company, the month,
 * the version and counts, never an amount, a name or any reason but the version's own.
 */

/** The stored workbook of a version: its file id is the version's own id, so its key is fixed. */
export function salarySheetKey(entityId: number, sheetId: string): string {
  return uploadKey(entityId, 'salary_sheet', sheetId, SALARY_SHEET_CONTENT_TYPE);
}

const s = schema.salarySheets;

/** A version of the company's, under its read policy, or not found. */
async function sheetOf(tx: RequestTx, entityId: number, sheetId: string) {
  const [row] = await tx
    .select({ id: s.id, monthEnd: s.monthEnd, version: s.version, fileId: s.fileId })
    .from(s)
    .where(and(eq(s.id, sheetId), eq(s.entityId, entityId)));
  if (row === undefined) {
    throw new DomainError('not_found', `salary sheet ${sheetId} not found`, {
      reason: 'salary_sheet_missing',
    });
  }
  return row;
}

/**
 * `hr.salary_sheet.issue`: the next version of a company's sheet for a month over in India, frozen
 * in one transaction by `app.salary_sheet_issue()`. The days come from HR2's classifier through
 * `salarySheetMonth()`; the database checks that the lines name exactly the month's people, each
 * once, and that their money equals the ledgers', takes the month's reimbursement runs, and refuses
 * a version made since `seenVersion`; days or money corrected since the check was read (`seen`)
 * are read first. Answers the version in full, from which the web layer builds
 * its workbook.
 */
export const issueSalarySheet = defineCommand({
  name: 'hr.salary_sheet.issue',
  permission: 'hr.export',
  minScope: 'all',
  peopleOnly: true,
  input: IssueSalarySheetInput,
  output: SalarySheetContentDto,
  auditFields: ['monthEnd', 'version', 'sheetReason', 'peopleCount', 'runCount', 'claimCount'],
  constraintReasons: {
    salary_sheets_version_unique: 'salary_sheet_changed',
    salary_sheet_changed: 'salary_sheet_changed',
    salary_sheet_month_open: 'salary_sheet_month_open',
    salary_sheet_payee_not_on_staff: 'salary_sheet_payee_not_on_staff',
    salary_sheet_people_differ: 'salary_sheet_inputs_changed',
    salary_sheet_money_differs: 'salary_sheet_inputs_changed',
    salary_sheet_runs_reimbursement_unique: 'salary_sheet_inputs_changed',
  },
  // One word of 43 letters and digits for the month's rows, compared whole.
  unmaskedFields: ['seen.figures'],
  auditInput: (input) => ({ ...input, seen: undefined }),
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const monthEnd = monthEndOf(input.month);
    if (!salarySheetMonthClosed(monthEnd, ctx.now)) {
      throw new DomainError('validation_failed', `month ${input.month} is not over`, {
        reason: 'salary_sheet_month_open',
      });
    }
    if (input.seenVersion > 0 && input.reason === undefined) {
      throw new DomainError('validation_failed', 'a later version says why', {
        reason: 'salary_sheet_reason_needed',
      });
    }
    const month = await salarySheetMonth(ctx, input.entityId, input.month, ctx.now);
    await assertAsRead(ctx, {
      seen: input.seen,
      now: { figures: markOf(month.lines) },
      dto: SalarySheetAsRead,
      // Days, leave, incentives and claims are changed by many people: no one of them is named.
      by: {},
    });
    if (month.warnings.payeesNotOnStaff.length > 0) {
      throw new DomainError('validation_failed', 'a payee of the month is not on the staff list', {
        reason: 'salary_sheet_payee_not_on_staff',
      });
    }
    const reason = input.seenVersion > 0 ? (input.reason ?? null) : null;
    const [made] = (await ctx.tx.execute(sql`
      select app.salary_sheet_issue(${input.entityId}::smallint, ${monthEnd}::date,
                                    ${input.seenVersion}::integer, ${reason}::text,
                                    ${JSON.stringify(month.lines)}::jsonb) as id`)) as unknown as {
      id: string;
    }[];
    if (made === undefined) throw new DomainError('internal', 'salary sheet issue gave no id');
    const [runs] = (await ctx.tx.execute(sql`
      select count(*)::int as n from salary_sheet_runs where sheet_id = ${made.id}::uuid`)) as unknown as {
      n: number;
    }[];
    const content = await readSalarySheetContent(ctx, {
      entityId: input.entityId,
      sheetId: made.id,
    });
    ctx.audit({
      aggregateType: 'salary_sheet',
      aggregateId: made.id,
      entityId: input.entityId,
      before: null,
      after: {
        monthEnd,
        version: content.sheet.version,
        sheetReason: content.sheet.reason,
        peopleCount: content.sheet.peopleCount,
        runCount: runs?.n ?? 0,
        claimCount: content.claims.length,
      },
    });
    return content;
  },
});

/**
 * `hr.salary_sheet.file.reserve`: the row of a version's workbook, `pending`, before its bytes are
 * stored (`app.salary_sheet_reserve_file()`), so a workbook of everyone's pay inputs never lies in
 * the store with no row to find it by. A try that stopped is taken up again, a day later too: the
 * file has the version's id. `recorded` when the version has its file already.
 */
export const reserveSalarySheetFile = defineCommand({
  name: 'hr.salary_sheet.file.reserve',
  permission: 'hr.export',
  minScope: 'all',
  peopleOnly: true,
  input: ReserveSalarySheetFileInput,
  output: ReserveFileDto,
  auditFields: [],
  auditWhen: 'changed',
  constraintReasons: {
    salary_sheet_file_recorded: 'salary_sheet_file_recorded',
    salary_sheet_file_key: 'salary_sheet_file_recorded',
  },
  // The bytes' SHA-256 is a long hexadecimal number by design (64 characters).
  unmaskedFields: ['sha256'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const sheet = await sheetOf(ctx.tx, input.entityId, input.sheetId);
    const [row] = (await ctx.tx.execute(sql`
      select app.salary_sheet_reserve_file(${sheet.id}::uuid, ${input.bucket},
                                           ${salarySheetKey(input.entityId, sheet.id)}, ${input.name},
                                           ${input.size}::integer, ${input.sha256}) as reservation`)) as unknown as {
      reservation: string;
    }[];
    return { fileId: sheet.id, reservation: FileReservationSchema.parse(row?.reservation) };
  },
});

/**
 * `hr.salary_sheet.file.record`: the workbook the web layer built of a version and stored under
 * the version's key, recorded once with the stored bytes' size and SHA-256 through
 * `app.salary_sheet_attach_file()`, as the render worker records a PDF. The same file again answers
 * unchanged; another file for a version that has one is refused.
 */
export const recordSalarySheetFile = defineCommand({
  name: 'hr.salary_sheet.file.record',
  permission: 'hr.export',
  minScope: 'all',
  peopleOnly: true,
  input: RecordSalarySheetFileInput,
  output: SalarySheetFileDto,
  auditFields: ['monthEnd', 'version', 'fileStored'],
  constraintReasons: {
    salary_sheet_file_recorded: 'salary_sheet_file_recorded',
    salary_sheet_file_key: 'salary_sheet_file_recorded',
  },
  // The stored bytes' SHA-256 is a long hexadecimal number by design (64 characters).
  unmaskedFields: ['sha256'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const sheet = await sheetOf(ctx.tx, input.entityId, input.sheetId);
    const key = salarySheetKey(input.entityId, sheet.id);
    const [row] = (await ctx.tx.execute(sql`
      select app.salary_sheet_attach_file(${sheet.id}::uuid, ${sheet.id}::uuid, ${input.bucket},
                                          ${key}, ${input.name}, ${input.size}::integer,
                                          ${input.sha256}) as recorded`)) as unknown as {
      recorded: boolean;
    }[];
    const recorded = row?.recorded === true;
    if (recorded) {
      await assertBytesStored(ctx, { ...input, key });
      ctx.audit({
        aggregateType: 'salary_sheet',
        aggregateId: sheet.id,
        entityId: input.entityId,
        before: { monthEnd: sheet.monthEnd, version: sheet.version, fileStored: false },
        after: { monthEnd: sheet.monthEnd, version: sheet.version, fileStored: true },
      });
    }
    return { sheetId: sheet.id, fileId: sheet.id, key, recorded };
  },
});

/**
 * `hr.salary_sheet.download`: the key of a version's stored workbook, which the route reads from
 * the store and answers as an attachment. A command so that every download is on the audit trail
 * with the version, the company and the month.
 */
export const downloadSalarySheet = defineCommand({
  name: 'hr.salary_sheet.download',
  permission: 'hr.export',
  minScope: 'all',
  peopleOnly: true,
  input: DownloadSalarySheetInput,
  output: SalarySheetDownloadDto,
  auditFields: ['monthEnd', 'version'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const sheet = await sheetOf(ctx.tx, input.entityId, input.sheetId);
    // The address's month must be the version's: another month's address answers nothing, and
    // nothing goes on the trail.
    if (sheet.monthEnd !== monthEndOf(input.month)) {
      throw new DomainError('not_found', `salary sheet ${sheet.id} is not of ${input.month}`, {
        reason: 'salary_sheet_missing',
      });
    }
    const f = schema.files;
    const [file] =
      sheet.fileId === null
        ? []
        : await ctx.tx
            .select({ key: f.key, name: f.name, status: f.status, deletedAt: f.deletedAt })
            .from(f)
            .where(and(eq(f.id, sheet.fileId), eq(f.entityId, input.entityId)));
    if (file?.status !== 'ready' || file.deletedAt !== null) {
      throw new DomainError('conflict', `salary sheet ${sheet.id} has no stored file`, {
        reason: 'salary_sheet_file_missing',
      });
    }
    ctx.audit({
      aggregateType: 'salary_sheet_download',
      aggregateId: newId(),
      entityId: input.entityId,
      after: { sheetId: sheet.id, monthEnd: sheet.monthEnd, version: sheet.version },
    });
    return {
      sheetId: sheet.id,
      key: file.key,
      name: file.name,
      contentType: SALARY_SHEET_CONTENT_TYPE,
    };
  },
});
