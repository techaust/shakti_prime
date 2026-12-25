'use server';

import {
  CheckSalarySheetMonthInput,
  IssueSalarySheetInput,
  ListSalarySheetsInput,
  ListSalarySheetVersionsInput,
  ReadSalarySheetContentInput,
  ReadSalarySheetStaffInput,
  SALARY_SHEET_WARNING_NAMES,
  SALARY_SHEET_CONTENT_TYPE,
  DomainError,
  hasGrant,
  type Principal,
  type SalarySheetCheckDto,
  type SalarySheetContentDto,
  type SalarySheetDto,
  type SalarySheetElsewhereDto,
  type SalarySheetMonthPageDto,
  type SalarySheetVersionsDto,
} from '@shakti/contracts';
import {
  checkSalarySheetMonth as checkQuery,
  executeCommand,
  executeQuery,
  issueSalarySheet as issueCommand,
  listSalarySheets as listQuery,
  listSalarySheetVersions as versionsQuery,
  readSalarySheetContent as contentQuery,
  readSalarySheetStaff as staffQuery,
  recordSalarySheetFile as recordCommand,
  reserveSalarySheetFile as reserveCommand,
  salarySheetKey,
  salarySheetWorkbook,
  SALARY_SHEET_CLAIM_COLUMNS,
  SALARY_SHEET_COLUMNS,
  sha256Hex,
  storeRowFirst,
  type ExecuteOptions,
  type SalarySheetWorkbookText,
} from '@shakti/domain';
import { getTranslations } from 'next-intl/server';
import { currentSession } from '../auth/current-principal';
import { fileStore } from '../files/store';
import { reportUnexpected } from '../log';
import { formatDateTime } from '../screens/format';
import { onBothStaffs, salarySheetFileName } from '../screens/salary-sheets';
import { MONTH_KEYS, monthParts } from '../screens/stock-valuation';
import { toResult, type ActionResult } from './result';
import {
  commandOptions,
  parseInput,
  requestMeta,
  signedIn,
  signedInIn,
  testNow,
  type Schema,
} from './support';

// HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1 points 7 and 12): HR ›
// Salary sheet for the CA, each call in a request narrowed to the company named. Every read and
// write needs hr.export for the company, which the commands, the queries and the row security
// check on their own. Making a version freezes it first (`hr.salary_sheet.issue`); the workbook is
// then built from the frozen lines, put in the file store under the version's own key and recorded
// (`hr.salary_sheet.file.record`). If storing fails the version stands without its file, and the
// month page offers to make the file again from the same frozen lines.

/** The request a call runs in: the company named, and the request's id. */
type RequestScope = Parameters<typeof executeCommand>[1];

/** The caller, the input and the scope of a call narrowed to the company named. */
async function companyCall<I extends { entityId: number }>(schema: Schema<I>, rawInput: unknown) {
  const principal = await signedIn();
  const input = parseInput(schema, rawInput);
  const meta = await requestMeta();
  const scope: RequestScope = { entityIds: [input.entityId], requestId: meta.requestId };
  return { principal, input, meta, scope };
}

/** A company's months over in India, newest first, 12 at a time. */
export async function listSalarySheets(
  rawInput: unknown,
): Promise<ActionResult<SalarySheetMonthPageDto>> {
  return toResult('listSalarySheets', async () => {
    const { principal, input, scope } = await companyCall(ListSalarySheetsInput, rawInput);
    const now = (await testNow()) ?? new Date();
    return executeQuery(principal, scope, (context) => listQuery(context, input, now), {
      name: 'listSalarySheets',
    });
  });
}

/** A month's versions, newest first. */
export async function listSalarySheetVersions(
  rawInput: unknown,
): Promise<ActionResult<SalarySheetVersionsDto>> {
  return toResult('listSalarySheetVersions', async () => {
    const { principal, input, scope } = await companyCall(ListSalarySheetVersionsInput, rawInput);
    return executeQuery(principal, scope, (context) => versionsQuery(context, input), {
      name: 'listSalarySheetVersions',
    });
  });
}

/** The month as it would be made now, 50 people to a page, with what changed since the version. */
export async function checkSalarySheetMonth(
  rawInput: unknown,
): Promise<ActionResult<SalarySheetCheckDto>> {
  return toResult('checkSalarySheetMonth', async () => {
    const { principal, input, scope } = await companyCall(CheckSalarySheetMonthInput, rawInput);
    const now = (await testNow()) ?? new Date();
    return executeQuery(principal, scope, (context) => checkQuery(context, input, now), {
      name: 'checkSalarySheetMonth',
    });
  });
}

/**
 * Who of the month is on the staff of another company the caller views on the same day, among those
 * they make sheets for: each company's people are read as the caller acts there, and only who stands
 * in both is answered, never which other company nor when.
 */
export async function readSalarySheetElsewhere(
  rawInput: unknown,
): Promise<ActionResult<SalarySheetElsewhereDto>> {
  return toResult('readSalarySheetElsewhere', async () => {
    const { principal, input, meta } = await companyCall(ReadSalarySheetStaffInput, rawInput);
    const staffOf = async (entityId: number) => {
      const there = await signedInIn(entityId);
      if (entityId !== input.entityId && !hasGrant(there.permissions, 'hr.export', 'all')) {
        return [];
      }
      const { people } = await executeQuery(
        there,
        { entityIds: [entityId], requestId: meta.requestId },
        (context) => staffQuery(context, { ...input, entityId }),
        { name: 'readSalarySheetElsewhere' },
      );
      return people;
    };
    const here = await staffOf(input.entityId);
    const others = principal.entityIds.filter((id) => id !== input.entityId);
    const both = onBothStaffs(here, (await Promise.all(others.map(staffOf))).flat());
    return {
      count: both.length,
      people: both
        .slice(0, SALARY_SHEET_WARNING_NAMES)
        .map(({ employeeId, name }) => ({ employeeId, name })),
    };
  });
}

/** What making a version or its file answers: the version, and whether its file is stored. */
export interface SalarySheetMadeDto {
  sheet: SalarySheetDto;
  fileStored: boolean;
}

/** The workbook's words, from `salarySheet.file.*`, for one version of a company's sheet. */
async function workbookText(
  content: SalarySheetContentDto,
  companyName: string,
): Promise<{ text: SalarySheetWorkbookText; fileName: string }> {
  const t = await getTranslations('salarySheet.file');
  const months = await getTranslations('stockValuation');
  const monthLabel = (month: string) => {
    const parts = monthParts(month);
    const key = MONTH_KEYS[parts.month - 1] ?? 'january';
    return months('monthLabel', { month: months(`months.${key}`), year: parts.year });
  };
  const monthName = monthLabel(content.sheet.month);
  return {
    text: {
      sheetName: t('sheetName'),
      claimsSheetName: t('claimsSheetName'),
      company: t('company'),
      month: t('month'),
      version: t('version'),
      madeOn: t('madeOn'),
      madeBy: t('madeBy'),
      workingDays: t('workingDays'),
      replaces: (version) => t('replaces', { version }),
      companyName,
      monthName,
      madeOnText: formatDateTime(content.sheet.madeAt),
      madeByName: content.sheet.madeByName ?? '',
      monthLabel,
      noShift: t('noShift'),
      totals: t('totals'),
      columns: Object.fromEntries(
        SALARY_SHEET_COLUMNS.map((c) => [c, t(`columns.${c}`)]),
      ) as SalarySheetWorkbookText['columns'],
      claimColumns: Object.fromEntries(
        SALARY_SHEET_CLAIM_COLUMNS.map((c) => [c, t(`claimColumns.${c}`)]),
      ) as SalarySheetWorkbookText['claimColumns'],
    },
    fileName: salarySheetFileName(
      t('fileName', { company: companyName, month: monthName, version: content.sheet.version }),
    ),
  };
}

/** The company's name as the caller's sign-in knows it. */
async function companyNameOf(entityId: number): Promise<string> {
  const session = await currentSession();
  return session?.access.entities.find((e) => e.entityId === entityId)?.entityName ?? '';
}

/**
 * Builds a version's workbook from its frozen lines, puts it in the store under the version's key
 * (its row first, `storeRowFirst`) and records the stored bytes. The store keeps the first bytes put under a key, so a second try
 * records those. Answers false, with the failure logged, when the file could not be stored: the
 * version stands, and the month page offers to make the file again.
 */
async function storeWorkbook(
  principal: Principal,
  scope: RequestScope,
  options: ExecuteOptions,
  content: SalarySheetContentDto,
): Promise<boolean> {
  try {
    const store = fileStore();
    if (store === undefined) return false;
    const { text, fileName } = await workbookText(
      content,
      await companyNameOf(content.sheet.entityId),
    );
    const bytes = await salarySheetWorkbook(content, text);
    const key = salarySheetKey(content.sheet.entityId, content.sheet.id);
    const file = {
      entityId: content.sheet.entityId,
      sheetId: content.sheet.id,
      bucket: store.bucket,
      name: fileName,
    };
    // The row first, then the bytes: a try that stops half way leaves a row the hourly files sweep
    // finds the bytes by. Nobody here may delete a file, so nothing is dropped when recording fails.
    const result = await storeRowFirst({
      store,
      key,
      bytes,
      contentType: SALARY_SHEET_CONTENT_TYPE,
      reserve: async () => {
        const reserved = await executeCommand(
          principal,
          scope,
          reserveCommand,
          { ...file, size: bytes.length, sha256: sha256Hex(bytes) },
          options,
        );
        return reserved.reservation;
      },
      record: (stored) =>
        executeCommand(
          principal,
          scope,
          recordCommand,
          { ...file, size: stored.length, sha256: sha256Hex(stored) },
          { ...options, fileStore: store },
        ),
    });
    if (result.outcome === 'refused') return false;
    return true;
  } catch (e) {
    reportUnexpected('hr.salary_sheet.file_failed', e, { sheetId: content.sheet.id });
    return false;
  }
}

/**
 * Makes the next version of a company's sheet for a month over (`hr.salary_sheet.issue`), then its
 * workbook. `seenVersion` is the version the page showed (0 for none).
 */
export async function issueSalarySheet(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SalarySheetMadeDto>> {
  return toResult('issueSalarySheet', async () => {
    const { principal, input, meta, scope } = await companyCall(IssueSalarySheetInput, rawInput);
    const content = await executeCommand(
      principal,
      scope,
      issueCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
    // The file's own record is a step of its own: it takes no key of the form's.
    const fileStored = content.sheet.fileStored
      ? true
      : await storeWorkbook(principal, scope, commandOptions(meta), content);
    return { sheet: { ...content.sheet, fileStored }, fileStored };
  });
}

/** Makes a version's workbook again from its frozen lines, when storing it failed the first time. */
export async function makeSalarySheetFile(
  rawInput: unknown,
): Promise<ActionResult<SalarySheetMadeDto>> {
  return toResult('makeSalarySheetFile', async () => {
    const { principal, input, meta, scope } = await companyCall(
      ReadSalarySheetContentInput,
      rawInput,
    );
    const content = await executeQuery(
      principal,
      scope,
      (context) => contentQuery(context, input),
      { name: 'readSalarySheetContent' },
    );
    const fileStored = content.sheet.fileStored
      ? true
      : await storeWorkbook(principal, scope, commandOptions(meta), content);
    if (!fileStored) {
      throw new DomainError('integration_unavailable', 'the salary sheet file was not stored');
    }
    return { sheet: { ...content.sheet, fileStored }, fileStored };
  });
}
