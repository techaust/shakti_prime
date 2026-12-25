import { z } from 'zod';
import { FileNameSchema, FileSha256Schema } from '../api/files';
import { MoneySchema, SignedMoneySchema } from '../catalogue/enums';
import { StockCheckMonthSchema } from '../finance/stock-valuation';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';

// HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1, question 9 (a), PRD
// HR-04): a company's month of salary inputs per employee, each once: the days from HR2's
// classifier, the time beyond the shift, the incentives released less withdrawn in the month and
// the claims reimbursed by the runs the sheet takes. PF, ESI, TDS and pay are the CA's: the sheet
// carries no pay figure, no loss-of-pay rule and no overtime rule. Made, read and downloaded with
// `hr.export` alone; never a phone, a selfie, a position, a reason of a request or a claim, a
// claim's line, a partner, a rate or a slab.

/** A calendar month, `2026-10`, stored as its last day. */
export const SalarySheetMonthSchema = StockCheckMonthSchema;
export type SalarySheetMonth = z.infer<typeof SalarySheetMonthSchema>;

/** Why a version after the first replaces the one before it. */
export const SALARY_SHEET_REASON_MIN = 3;
export const SALARY_SHEET_REASON_MAX = 300;

/** The people a page of a check or a version shows, by name. */
export const SALARY_SHEET_PAGE_SIZE = 50;

/** The months the list shows at first, newest first; more on demand. */
export const SALARY_SHEET_MONTHS_PAGE = 12;

/** The sheet's file: an Excel workbook. */
export const SALARY_SHEET_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' as const;

const CursorSchema = z.string().min(1).max(400).nullable().default(null);

/** A number of days in halves. */
const DaysSchema = z.number().min(0).max(9999).nullable();

/**
 * One person's row of a month, as a check works it out now or as a version froze it. The day
 * figures are null for a person paid in the month who was not employed in it.
 */
export const SalarySheetLineDto = z
  .object({
    employeeId: IdSchema,
    name: z.string().min(1),
    office: z.string().nullable(),
    /** The day they joined or left, when it falls in the month. */
    joinedOn: CalendarDateSchema.nullable(),
    leftOn: CalendarDateSchema.nullable(),
    /** False when the person has no shift set (HR1's working day stood in). */
    hasShift: z.boolean(),
    /** Employed on at least one day of the month. */
    employed: z.boolean(),
    /** The month's days within employment that are neither a weekly day off nor a holiday. */
    scheduledDays: DaysSchema,
    /** Present and late days, a half day counting 0.5. */
    daysPresent: DaysSchema,
    lateDays: DaysSchema,
    halfDays: DaysSchema,
    absentDays: DaysSchema,
    paidLeaveDays: DaysSchema,
    unpaidLeaveDays: DaysSchema,
    holidays: DaysSchema,
    weeklyOffDays: DaysSchema,
    /** Days with a check-in still waiting for review. */
    undecidedDays: DaysSchema,
    /** Days off (weekly, holiday or leave) the person worked on. */
    dayOffWorkedDays: DaysSchema,
    /** Minutes beyond the shift on working days, and every minute worked on a weekly day off or a
     * holiday; none on a day of leave. */
    extraMinutes: z.number().int().min(0).nullable(),
    /** Incentives released less withdrawn in the month; negative when more was taken back. */
    incentiveAmount: SignedMoneySchema,
    claimCount: z.number().int().min(0),
    reimbursedAmount: MoneySchema,
  })
  .strict();
export type SalarySheetLineDto = z.infer<typeof SalarySheetLineDto>;

/** One claim a sheet takes, once: never its lines, categories, receipts or reason. */
export const SalarySheetClaimDto = z
  .object({
    claimId: IdSchema,
    employeeId: IdSchema,
    name: z.string().min(1),
    submittedOn: CalendarDateSchema,
    approvedOn: CalendarDateSchema,
    /** The month of the reimbursement run that paid it. */
    runMonth: SalarySheetMonthSchema,
    total: MoneySchema,
  })
  .strict();
export type SalarySheetClaimDto = z.infer<typeof SalarySheetClaimDto>;

/** One version of a company's sheet for a month. */
export const SalarySheetDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    month: SalarySheetMonthSchema,
    version: z.number().int().min(1),
    /** Why it replaces the version before it; null on the first. */
    reason: z.string().nullable(),
    peopleCount: z.number().int().min(0),
    /** True once its workbook is stored; until then the month page offers to make it again. */
    fileStored: z.boolean(),
    madeAt: z.iso.datetime(),
    madeByName: z.string().nullable(),
  })
  .strict();
export type SalarySheetDto = z.infer<typeof SalarySheetDto>;

/** A version in full, as its workbook is built: every line by name, and every claim it takes. */
export const SalarySheetContentDto = z
  .object({
    sheet: SalarySheetDto,
    lines: z.array(SalarySheetLineDto),
    claims: z.array(SalarySheetClaimDto),
  })
  .strict();
export type SalarySheetContentDto = z.infer<typeof SalarySheetContentDto>;

/**
 * One word for every person's row of a month as it would be made now (`markOf()`): the check
 * answers it, and the sheet made from that check is held to it. The rows are too many to send back.
 */
const SheetFigures = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/** The month as the check showed it to whoever makes the sheet. */
export const SalarySheetAsRead = z.object({ figures: SheetFigures });
export type SalarySheetAsRead = z.infer<typeof SalarySheetAsRead>;

/**
 * `hr.salary_sheet.issue`: the next version of a company's sheet for a month over in India.
 * `seenVersion` is the version the person last saw (0 for none); a later version made meanwhile
 * refuses theirs. Every version after the first says why it replaces the one before.
 */
export const IssueSalarySheetInput = z
  .object({
    entityId: EntityIdSchema,
    month: SalarySheetMonthSchema,
    seenVersion: z.number().int().min(0),
    reason: z.string().trim().min(SALARY_SHEET_REASON_MIN).max(SALARY_SHEET_REASON_MAX).optional(),
    seen: SalarySheetAsRead.strict(),
  })
  .strict();
export type IssueSalarySheetInput = z.input<typeof IssueSalarySheetInput>;

/**
 * `hr.salary_sheet.file.reserve`: the row of a version's workbook, before its bytes are stored
 * under the version's own key. Answers whether to go on (`ReserveFileDto`).
 */
export const ReserveSalarySheetFileInput = z
  .object({
    entityId: EntityIdSchema,
    sheetId: IdSchema,
    bucket: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,62}$/),
    name: FileNameSchema,
    size: z.number().int().min(1),
    sha256: FileSha256Schema,
  })
  .strict();
export type ReserveSalarySheetFileInput = z.input<typeof ReserveSalarySheetFileInput>;

/**
 * `hr.salary_sheet.file.record`: the workbook of a version, stored under the version's own key,
 * recorded once with the stored bytes' size and SHA-256.
 */
export const RecordSalarySheetFileInput = z
  .object({
    entityId: EntityIdSchema,
    sheetId: IdSchema,
    bucket: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,62}$/),
    name: FileNameSchema,
    size: z.number().int().min(1),
    sha256: FileSha256Schema,
  })
  .strict();
export type RecordSalarySheetFileInput = z.input<typeof RecordSalarySheetFileInput>;

export const SalarySheetFileDto = z
  .object({
    sheetId: IdSchema,
    fileId: IdSchema,
    key: z.string().min(1),
    /** False when the same file was recorded already. */
    recorded: z.boolean(),
  })
  .strict();
export type SalarySheetFileDto = z.infer<typeof SalarySheetFileDto>;

/**
 * `hr.salary_sheet.download`: a version's stored workbook, by its key. `month` is the month the
 * address names; a version of another month is not found.
 */
export const DownloadSalarySheetInput = z
  .object({ entityId: EntityIdSchema, month: SalarySheetMonthSchema, sheetId: IdSchema })
  .strict();
export type DownloadSalarySheetInput = z.input<typeof DownloadSalarySheetInput>;

export const SalarySheetDownloadDto = z
  .object({
    sheetId: IdSchema,
    key: z.string().min(1),
    name: z.string().min(1),
    contentType: z.literal(SALARY_SHEET_CONTENT_TYPE),
  })
  .strict();
export type SalarySheetDownloadDto = z.infer<typeof SalarySheetDownloadDto>;

// The reads (packages/domain/src/queries/hr/salary-sheets.ts), each with hr.export for the company.

/**
 * A payee of the month's incentives whose sign-in no staff record of the company is linked to, by
 * sign-in name. `employeeId` is the one record of the month in that name that has no sign-in, which
 * is where theirs belongs; null when there is none, or more than one.
 */
export const SalarySheetPayeeDto = z
  .object({ userId: IdSchema, name: z.string(), employeeId: IdSchema.nullable() })
  .strict();
export type SalarySheetPayeeDto = z.infer<typeof SalarySheetPayeeDto>;

/** The most people each warning names; its count covers everyone. */
export const SALARY_SHEET_WARNING_NAMES = 50;

/** A person a warning is about. */
export const SalarySheetWarningPersonDto = z
  .object({ employeeId: IdSchema, name: z.string() })
  .strict();
export type SalarySheetWarningPersonDto = z.infer<typeof SalarySheetWarningPersonDto>;

const WarningPeople = z.array(SalarySheetWarningPersonDto).max(SALARY_SHEET_WARNING_NAMES);

/** A person something of the month waits for a decision of. */
export const SalarySheetWaitingPersonDto = SalarySheetWarningPersonDto.extend({
  /** All that waits is the viewer's own, or asked for by them: somebody else decides it. */
  forOthers: z.boolean(),
}).strict();
export type SalarySheetWaitingPersonDto = z.infer<typeof SalarySheetWaitingPersonDto>;

const WaitingPeople = z.array(SalarySheetWaitingPersonDto).max(SALARY_SHEET_WARNING_NAMES);

/**
 * What to look at before making the sheet; only a payee with no staff record refuses it. What waits
 * is all that may still change the sheet: check-ins, check-outs and corrections not decided on any
 * day of the month, a day off or of leave too, and leave asked for in it.
 */
export const SalarySheetWarningsDto = z
  .object({
    /** People with a check-in or check-out of the month still waiting for review. */
    undecidedPeople: z.number().int().min(0),
    /** People employed in the month with no shift set. */
    noShiftPeople: z.number().int().min(0),
    /** People who asked to correct a day of the month, still waiting for a decision. */
    waitingPeople: z.number().int().min(0),
    /** Their requests, which may be several for one person. */
    waitingRegularisations: z.number().int().min(0),
    /** People who asked for leave on days of the month, still waiting for an answer. */
    leaveAskedPeople: z.number().int().min(0),
    payeesNotOnStaff: z.array(SalarySheetPayeeDto),
    /** The people the counts above are about, each once, by name. */
    undecided: z
      .array(
        SalarySheetWaitingPersonDto.extend({
          /** Every day of theirs that waits counts as it stands; false when one shows as not decided. */
          counted: z.boolean(),
        }).strict(),
      )
      .max(SALARY_SHEET_WARNING_NAMES),
    noShift: WarningPeople,
    waiting: WaitingPeople,
    leaveAsked: WaitingPeople,
  })
  .strict();
export type SalarySheetWarningsDto = z.infer<typeof SalarySheetWarningsDto>;

/** `checkSalarySheetMonth`: the month as it would be made now, a page of 50 by name. */
export const CheckSalarySheetMonthInput = z
  .object({ entityId: EntityIdSchema, month: SalarySheetMonthSchema, cursor: CursorSchema })
  .strict();
export type CheckSalarySheetMonthInput = z.input<typeof CheckSalarySheetMonthInput>;

export const SalarySheetCheckLineDto = SalarySheetLineDto.extend({
  /** True when the figures differ from the current version's (or the person is not on it). */
  changed: z.boolean(),
  /** The other months whose claims this sheet takes, paid with them after their own sheet. */
  claimMonths: z.array(SalarySheetMonthSchema),
}).strict();
export type SalarySheetCheckLineDto = z.infer<typeof SalarySheetCheckLineDto>;

export const SalarySheetCheckDto = z
  .object({
    entityId: EntityIdSchema,
    month: SalarySheetMonthSchema,
    /** The current version, 0 when none is made. */
    currentVersion: z.number().int().min(0),
    /** False while the month is still running in India. */
    monthOver: z.boolean(),
    peopleCount: z.number().int().min(0),
    /** People whose figures differ from the current version, or who are on one side alone. */
    changedCount: z.number().int().min(0),
    /** What the whole month comes to, over everybody and not the page alone. */
    totals: z.object({ incentives: SignedMoneySchema, claims: MoneySchema }).strict(),
    /** Of every person's row, on whichever page: what `hr.salary_sheet.issue` is sent as read. */
    figures: SheetFigures,
    warnings: SalarySheetWarningsDto,
    lines: z.array(SalarySheetCheckLineDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type SalarySheetCheckDto = z.infer<typeof SalarySheetCheckDto>;

/** The people employed by a company in a month, for finding who is on another company's staff too. */
export const ReadSalarySheetStaffInput = z
  .object({ entityId: EntityIdSchema, month: SalarySheetMonthSchema })
  .strict();
export type ReadSalarySheetStaffInput = z.input<typeof ReadSalarySheetStaffInput>;

export const SalarySheetStaffDto = z
  .object({
    /**
     * Those with a sign-in, by name: the sign-in is what two companies' records share. `from` and
     * `to` are the first and the last of the month's days on which they are on this staff.
     */
    people: z.array(
      SalarySheetWarningPersonDto.extend({
        userId: IdSchema,
        from: CalendarDateSchema,
        to: CalendarDateSchema,
      }).strict(),
    ),
  })
  .strict();
export type SalarySheetStaffDto = z.infer<typeof SalarySheetStaffDto>;
export type SalarySheetStaffPerson = SalarySheetStaffDto['people'][number];

/**
 * Who of a month is on the staff of another company the viewer makes sheets for on the same day: a
 * day worked there counts as a day absent here.
 */
export const SalarySheetElsewhereDto = z
  .object({ count: z.number().int().min(0), people: WarningPeople })
  .strict();
export type SalarySheetElsewhereDto = z.infer<typeof SalarySheetElsewhereDto>;

/** `listSalarySheets`: a company's months over, newest first, each with its current version. */
export const ListSalarySheetsInput = z
  .object({ entityId: EntityIdSchema, cursor: CursorSchema })
  .strict();
export type ListSalarySheetsInput = z.input<typeof ListSalarySheetsInput>;

export const SalarySheetMonthDto = z
  .object({ month: SalarySheetMonthSchema, current: SalarySheetDto.nullable() })
  .strict();
export type SalarySheetMonthDto = z.infer<typeof SalarySheetMonthDto>;

export const SalarySheetMonthPageDto = z
  .object({ items: z.array(SalarySheetMonthDto), nextCursor: z.string().nullable() })
  .strict();
export type SalarySheetMonthPageDto = z.infer<typeof SalarySheetMonthPageDto>;

/** A month's versions, newest first; empty when none is made. */
export const ListSalarySheetVersionsInput = z
  .object({ entityId: EntityIdSchema, month: SalarySheetMonthSchema })
  .strict();
export type ListSalarySheetVersionsInput = z.input<typeof ListSalarySheetVersionsInput>;

export const SalarySheetVersionsDto = z
  .object({ month: SalarySheetMonthSchema, versions: z.array(SalarySheetDto) })
  .strict();
export type SalarySheetVersionsDto = z.infer<typeof SalarySheetVersionsDto>;

/** `readSalarySheet`: one version, its header and a page of 50 lines by name. */
export const ReadSalarySheetInput = z
  .object({ entityId: EntityIdSchema, sheetId: IdSchema, cursor: CursorSchema })
  .strict();
export type ReadSalarySheetInput = z.input<typeof ReadSalarySheetInput>;

export const SalarySheetPageDto = z
  .object({
    sheet: SalarySheetDto,
    lines: z.array(SalarySheetLineDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type SalarySheetPageDto = z.infer<typeof SalarySheetPageDto>;

/** `readSalarySheetContent`: a version in full, to build its workbook again. */
export const ReadSalarySheetContentInput = z
  .object({ entityId: EntityIdSchema, sheetId: IdSchema })
  .strict();
export type ReadSalarySheetContentInput = z.input<typeof ReadSalarySheetContentInput>;
