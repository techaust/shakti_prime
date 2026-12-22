import { CmcRenewedDto, CmcStateSchema, DomainError, RenewCmcInput } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { istDay } from '../../projects/schedule';
import { cmcDtoOf, readCmcRow } from '../../queries/projects/cmc-register';
import { transition } from '../../state-machines/define-machine';
import { cmcMachine } from '../../state-machines/machines/cmc';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireEntity } from '../crm/opportunity-shared';
import { personActor } from './project-shared';

/** What a renewal records of each term: its state, and the next term's years and dates. */
export const CMC_RENEW_AUDIT_FIELDS = ['cmcState', 'cmcYears', 'cmcStartsOn', 'cmcEndsOn'] as const;

/**
 * `projects.cmc.renew` (J11, docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-07): a person who
 * writes the company's projects renews a CMC term that is due or has expired, for 1 to 5 years,
 * through the `cmc` machine's `renew`. `app.renew_cmc()` marks the term renewed and opens the next,
 * from the day after the old end when due, or from today in India when expired. No price is
 * recorded: a CMC's value is a sales matter. People only.
 */
export const renewCmc = defineCommand({
  name: 'projects.cmc.renew',
  permission: 'projects.write',
  minScope: 'entity',
  peopleOnly: true,
  input: RenewCmcInput,
  output: CmcRenewedDto,
  auditFields: [...CMC_RENEW_AUDIT_FIELDS],
  constraintReasons: {
    cmc_not_renewable: 'cmc_transition_not_allowed',
    cmc_register_project_live_unique: 'concurrent_change',
  },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const old = await readCmcRow(ctx.tx, input.entityId, input.cmcId);
    if (old === undefined) {
      throw new DomainError('not_found', 'CMC not found', { reason: 'cmc_missing' });
    }
    const today = istDay(ctx.now);
    transition(
      cmcMachine,
      {
        state: CmcStateSchema.parse(old.state),
        endsOn: old.endsOn,
        today,
        reminderDaysBefore: WORKSHOP_DEFAULTS.projects.handover.cmc.reminderDaysBefore,
      },
      'renew',
      { actor: personActor(ctx), now: ctx.now, params: { years: input.years } },
    );
    const rows = (await ctx.tx.execute(
      sql`select app.renew_cmc(${old.id}::uuid, ${input.years}::int, ${today}::date) as next`,
    )) as unknown as { next: string }[];
    const nextId = rows[0]?.next;
    const renewed = await readCmcRow(ctx.tx, input.entityId, old.id);
    const next =
      nextId === undefined ? undefined : await readCmcRow(ctx.tx, input.entityId, nextId);
    if (renewed === undefined || next === undefined) {
      throw new DomainError('internal', 'the renewal answered no term');
    }
    ctx.audit({
      aggregateType: 'cmc',
      aggregateId: old.id,
      entityId: old.entityId,
      before: { cmcState: old.state },
      after: { cmcState: renewed.state },
    });
    ctx.audit({
      aggregateType: 'cmc',
      aggregateId: next.id,
      entityId: next.entityId,
      after: {
        cmcState: next.state,
        cmcYears: next.termYears,
        cmcStartsOn: next.startsOn,
        cmcEndsOn: next.endsOn,
        renewedFromId: old.id,
      },
    });
    return { renewed: cmcDtoOf(renewed), next: cmcDtoOf(next) };
  },
});
