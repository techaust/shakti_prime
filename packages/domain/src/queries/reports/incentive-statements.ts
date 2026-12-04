import {
  hasGrant,
  INCENTIVE_MONTH_PAGE,
  IncentiveStatementsDto,
  IncentiveStatementsInput,
  REPORT_ROWS_MAX,
  type IncentivePayeeRowDto,
} from '@shakti/contracts';
import { checkPermission, checkPerson } from '../../command/run-command';
import { listIncentiveMonth, listIncentiveMonths } from '../hr/incentives';
import { parseQueryInput } from '../parse-input';
import { capRows, REPORT_ANY_GRANT, requireReport, type ReportCtx } from './shared';

/**
 * Whether the viewer reads every payee's statement: `hr.incentive.read` or `hr.incentive.manage`
 * for every company (the Executive and the HR Admin). Everyone else reads only their own on
 * HR › Incentives, and a library entry listing one row would mislead (RP1b point 6).
 */
export function readsEveryStatement(permissions: ReportCtx['principal']['permissions']): boolean {
  return (REPORT_ANY_GRANT.incentive_statements ?? []).some((g) =>
    hasGrant(permissions, g.permission, g.minScope),
  );
}

/**
 * Incentive statements (RP1b point 6, PRD HR-03, BLUEPRINT §8.10): one company's payees of a
 * closed month, the newest closed month when none is asked for, as HR3's `listIncentiveMonth`
 * answers them, page by page through its keyset up to `REPORT_ROWS_MAX.incentive_statements`
 * payees (one more read tells whether more matched). Each row is HR3's: the payee's kind, name and
 * leaving day, and what their accruals of the month come to. HR3's row security decides every
 * accrual, and its rows carry no phone. `reports.read`, and `hr.incentive.read` or
 * `hr.incentive.manage` for every company; people only (no agent, workers principal or voice
 * session).
 */
export async function readIncentiveStatements(
  ctx: ReportCtx,
  raw: unknown,
): Promise<IncentiveStatementsDto> {
  const input = parseQueryInput(IncentiveStatementsInput, raw, 'reports.incentive_statements');
  requireReport(ctx, input.entityId, 'incentive_statements');
  // Pay is read by people only: a voice session keeps its person's `hr.incentive.read`, and an
  // agent never reads another person's pay.
  checkPerson(ctx.principal, 'reports.incentive_statements');
  if (!readsEveryStatement(ctx.principal.permissions)) {
    checkPermission(ctx.principal, 'hr.incentive.read', 'all');
  }
  const month =
    input.month ??
    (await listIncentiveMonths(ctx, { entityId: input.entityId })).months.at(0)?.month;
  if (month === undefined) {
    return IncentiveStatementsDto.parse({
      report: 'incentive_statements',
      entityId: input.entityId,
      month: null,
      truncated: false,
      rows: [],
    });
  }
  const max = REPORT_ROWS_MAX.incentive_statements;
  const rows: IncentivePayeeRowDto[] = [];
  let cursor: string | null = null;
  do {
    const page = await listIncentiveMonth(ctx, {
      entityId: input.entityId,
      month,
      ...(cursor === null ? {} : { cursor }),
      limit: INCENTIVE_MONTH_PAGE,
    });
    rows.push(...page.rows);
    cursor = page.nextCursor;
  } while (cursor !== null && rows.length <= max);
  const capped = capRows(rows, max);
  return IncentiveStatementsDto.parse({
    report: 'incentive_statements',
    entityId: input.entityId,
    month,
    truncated: capped.truncated,
    rows: capped.rows,
  });
}
