import { MY_EXPENSES_LIMIT, MyExpensesDto, type ExpenseCategory } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { onStaffSql } from '../../hr/on-staff';
import { whoDecides } from '../../hr/who-decides';

type QueryContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * My expenses on the web (docs/03-roadmap-appendix/phase4.md §8.5): the caller's own claims in the
 * request's companies, newest first, each with its lines, read under the caller's own row security
 * (the claims' policy shows the Executive everyone's, so the read names the caller's own employee
 * records itself); the companies where the caller is on the staff list; the live jobs they run or
 * are on; and the number of each job a listed claim names, whatever its state, so an old claim
 * still says what it was for. `(employee_id, created_at desc, id)` serves the list.
 */
export async function getMyExpenses(ctx: QueryContext): Promise<MyExpensesDto> {
  const e = schema.employees;
  const own = await ctx.tx
    .select({ id: e.id, entityId: e.entityId })
    .from(e)
    .where(
      and(
        eq(e.userId, ctx.principal.id),
        onStaffSql(e.leftOn),
        inArray(e.entityId, [...ctx.entityIds]),
      ),
    );
  const c = schema.expenseClaims;
  const claims =
    own.length === 0
      ? []
      : await ctx.tx
          .select()
          .from(c)
          .where(
            inArray(
              c.employeeId,
              own.map((o) => o.id),
            ),
          )
          .orderBy(desc(c.createdAt), desc(c.id))
          .limit(MY_EXPENSES_LIMIT);
  const [toPay] = await ctx.tx
    .select({
      claims: sql<number>`count(*)::int`,
      total: sql<string>`coalesce(sum(${c.total}), 0)::numeric(14,2)::text`,
    })
    .from(c)
    .where(
      and(
        inArray(
          c.employeeId,
          own.map((o) => o.id),
        ),
        eq(c.state, 'approved'),
      ),
    );
  const l = schema.expenseLines;
  const lines =
    claims.length === 0
      ? []
      : await ctx.tx
          .select()
          .from(l)
          .where(
            inArray(
              l.claimId,
              claims.map((claim) => claim.id),
            ),
          )
          .orderBy(asc(l.spentOn), asc(l.id));
  const projects = (await ctx.tx.execute(sql`
    select p.id, p.entity_id::int as entity_id, p.project_no
      from public.projects p
     where p.id in (select a.project_id from public.project_assignments a
                     where a.person_id = (select app.user_id())
                    union all
                    select o.id from public.projects o where o.owner_id = (select app.user_id()))
       and p.state in ('active', 'on_hold')
     order by p.project_no
     limit 200`)) as unknown as { id: string; entity_id: number; project_no: string }[];
  const claimed = [...new Set(lines.flatMap((l) => (l.projectId === null ? [] : [l.projectId])))];
  const job = schema.projects;
  const claimedProjects =
    claimed.length === 0
      ? []
      : await ctx.tx
          .select({ id: job.id, entityId: job.entityId, projectNo: job.projectNo })
          .from(job)
          .where(inArray(job.id, claimed))
          .orderBy(asc(job.projectNo));
  const deciders = await whoDecides(
    ctx.tx,
    'finance.expense.approve',
    own.map((o) => o.id),
  );
  return MyExpensesDto.parse({
    claims: claims.map((claim) => ({
      id: claim.id,
      entityId: claim.entityId,
      employeeId: claim.employeeId,
      state: claim.state,
      total: claim.total,
      submittedAt: claim.submittedAt?.toISOString() ?? null,
      createdAt: claim.createdAt.toISOString(),
      updatedAt: claim.updatedAt.toISOString(),
      lines: lines
        .filter((line) => line.claimId === claim.id)
        .map((line) => ({
          id: line.id,
          category: line.category as ExpenseCategory,
          spentOn: line.spentOn,
          amount: line.amount,
          description: line.description,
          receiptFileId: line.receiptFileId,
          projectId: line.projectId,
          overLimit: line.overLimit,
        })),
    })),
    companies: [...new Set(own.map((o) => o.entityId))].sort((a, b) => a - b),
    projects: projects.map((p) => ({ id: p.id, entityId: p.entity_id, projectNo: p.project_no })),
    claimedProjects,
    // FN5 (docs/03-roadmap-appendix/phase5.md §8.1): each step's day and a rejection's reason.
    progress: claims
      .filter((claim) => claim.state !== 'draft')
      .map((claim) => ({
        claimId: claim.id,
        managerApprovedAt: claim.managerApprovedAt?.toISOString() ?? null,
        approvedAt: claim.approvedAt?.toISOString() ?? null,
        rejectedAt: claim.rejectedAt?.toISOString() ?? null,
        rejectionReason: claim.rejectionReason,
        reimbursedAt: claim.reimbursedAt?.toISOString() ?? null,
      })),
    toPay: toPay ?? { claims: 0, total: '0.00' },
    goesTo: own.map((o) => ({
      entityId: o.entityId,
      names: (deciders.get(o.id) ?? []).map((d) => d.name),
    })),
  });
}
