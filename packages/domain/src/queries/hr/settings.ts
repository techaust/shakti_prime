import { DomainError, ShiftPeopleDto } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';

/**
 * What HR's settings pages show beside their lists (docs/03-roadmap-appendix/phase5.md §5). For
 * HR and the Executive alone, who keep those settings; row security holds every row to the
 * companies of the request.
 */

type QueryContext = Pick<RequestContext, 'tx' | 'principal'>;

/**
 * HR › Shifts: the people on the staff by the shift they work, and those with none. With one
 * company chosen a shift of the whole group counts that company's people only. People who left are
 * not counted. The people are read once, so the counts are of one moment; a read that fails
 * throws, and never answers 0.
 */
export async function countShiftPeople(ctx: QueryContext): Promise<ShiftPeopleDto> {
  checkPermission(ctx.principal, 'hr.employee.write', 'all');
  const [found] = (await ctx.tx.execute(sql`
    with worked as (
      select e.shift_id, count(*)::int as people
        from employees e
       where app.on_staff(e.left_on)
       group by e.shift_id)
    select coalesce((select jsonb_agg(jsonb_build_object(
                              'shiftId', s.id, 'people', coalesce(w.people, 0)) order by s.id)
                       from shifts s
                       left join worked w on w.shift_id = s.id), '[]'::jsonb) as shifts,
           coalesce((select w.people from worked w where w.shift_id is null), 0)
             as "withoutShift"`)) as unknown as ShiftPeopleDto[];
  if (found === undefined) throw new DomainError('internal', 'the shifts were not counted');
  return ShiftPeopleDto.parse({ shifts: found.shifts, withoutShift: found.withoutShift });
}
