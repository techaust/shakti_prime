import {
  CmcRemindersDto,
  CmcStateSchema,
  DomainError,
  RemindCmcInput,
  type CmcState,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { istDay } from '../../projects/schedule';
import { transition } from '../../state-machines/define-machine';
import { cmcMachine, type CmcEvent } from '../../state-machines/machines/cmc';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireEntity } from '../crm/opportunity-shared';

/** The most terms one batch looks at, in one transaction. */
export const CMC_REMIND_BATCH = 200;

/** The move the daily run made, by its event. */
const EVENT_OF: Partial<Record<CmcState, CmcEvent>> = { due: 'fall_due', expired: 'expire' };

interface RunRow {
  cmc_id: string;
  project_id: string;
  ends_on: string;
  from_state: string;
  to_state: string;
  remind_year: number | null;
  is_last: boolean;
}

/**
 * `projects.cmc.remind` (J11, docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-07): the platform's
 * daily run over a company's live CMC terms (`app.cmc_reminders_run()`,
 * `projects.reminders.process`), one batch after another, in J9's reminders run after the visit
 * reminders. On today in India it makes the moves due (`fall_due`, `expire`, catching up after a
 * missed day) through the `cmc` machine, and raises `projects.cmc.reminder_due` for each year of
 * maintenance that starts within the reminder days, or the contract's end, once per term and
 * year, recorded under the row's lock. The General Managers are told by the notify worker; the
 * customer gets no message. A run that changed nothing leaves no audit row. The platform's alone.
 */
export const remindCmc = defineCommand({
  name: 'projects.cmc.remind',
  permission: 'projects.reminders.process',
  minScope: 'all',
  input: RemindCmcInput,
  output: CmcRemindersDto,
  auditFields: ['cmcState', 'cmcRemindedYear'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const today = istDay(ctx.now);
    const days = WORKSHOP_DEFAULTS.projects.handover.cmc.reminderDaysBefore;
    const rows = (await ctx.tx.execute(sql`
      select cmc_id::text as cmc_id, project_id::text as project_id, ends_on::text as ends_on,
             from_state, to_state, remind_year, is_last
        from app.cmc_reminders_run(${input.entityId}::smallint, ${today}::date, ${days}::int,
                                   ${input.after}::uuid, ${CMC_REMIND_BATCH}::int)`)) as unknown as RunRow[];
    let moved = 0;
    let reminded = 0;
    for (const row of rows) {
      const from = CmcStateSchema.parse(row.from_state);
      const to = CmcStateSchema.parse(row.to_state);
      if (to !== from) {
        const event = EVENT_OF[to];
        if (event === undefined) {
          throw new DomainError('internal', `the daily run moved a CMC to ${to}`);
        }
        transition(
          cmcMachine,
          { state: from, endsOn: row.ends_on, today, reminderDaysBefore: days },
          event,
          { actor: { kind: 'system', job: 'projects.cmc.remind' }, now: ctx.now, params: {} },
        );
        moved += 1;
      }
      if (to !== from || row.remind_year !== null) {
        ctx.audit({
          aggregateType: 'cmc',
          aggregateId: row.cmc_id,
          entityId: input.entityId,
          before: { cmcState: from },
          after: {
            cmcState: to,
            ...(row.remind_year === null ? {} : { cmcRemindedYear: row.remind_year }),
          },
        });
      }
      if (row.remind_year !== null) {
        reminded += 1;
        ctx.emit({
          type: 'projects.cmc.reminder_due',
          entityId: input.entityId,
          aggregateType: 'project',
          aggregateId: row.project_id,
          payload: { cmcId: row.cmc_id, year: row.remind_year, last: row.is_last },
        });
      }
    }
    const last = rows.at(-1);
    return {
      moved,
      reminded,
      next: rows.length < CMC_REMIND_BATCH || last === undefined ? null : last.cmc_id,
    };
  },
});
