// AU1's journey (`e2e/autonomy.spec.ts`), written by the seed on the host as the owner: in the
// company of `AUTONOMY`, the Caller Co-pilot's facts of a lead get a record in the promotion window
// that meets the rule (decided yesterday) and its setting back at Needs approval, so the Executive
// may sign them off; its follow-ups get a setting that went back to asking for approval two days
// ago, after a person undid one. Each seed puts the settings back as they were; the record is
// added only while the window holds fewer decisions than the journey needs.
import { AGENT_PRINCIPAL_IDS, newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import { AUTONOMY } from '../support/users';

const E = AUTONOMY.company.entityId;
const AGENT = 'agent:copilot';
const FACTS = 'crm.lead.qualification.set';
const TASK = 'crm.task.create';

export async function ensureAutonomyJourney(executiveId: string): Promise<void> {
  const copilot = AGENT_PRINCIPAL_IDS[AGENT];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from agent_configs
                where agent = ${AGENT} and entity_id = ${E} and action_type = any(${[FACTS, TASK]})`;
      await tx`insert into agent_configs (id, agent, action_type, entity_id, autonomy, created_by)
               values (${newId()}, ${AGENT}, ${FACTS}, ${E}, 'needs_approval', ${executiveId})`;
      await tx`insert into agent_configs (id, agent, action_type, entity_id, autonomy, demoted_at, demotion_cause, created_by)
               values (${newId()}, ${AGENT}, ${TASK}, ${E}, 'needs_approval',
                       now() - interval '2 days', 'reversed', ${executiveId})`;
      // The record, in the journey's company and in the General Manager's.
      for (const company of [E, AUTONOMY.gmCompany.entityId]) {
        const [held] = await tx<{ n: number }[]>`
          select count(*)::int as n from agent_actions
           where entity_id = ${company} and agent = ${AGENT} and action_type = ${FACTS}
             and autonomy = 'needs_approval' and state in ('approved', 'rejected')
             and decided_at >= now() - interval '80 days'`;
        if ((held?.n ?? 0) >= AUTONOMY.unedited + AUTONOMY.rejected) continue;
        const runId = newId();
        await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
                 values (${runId}, ${company}, ${AGENT}, ${copilot}, 'call_summary', ${FACTS}, 'proposed', 'e2e-autonomy')`;
        for (const [count, state] of [
          [AUTONOMY.unedited, 'approved'],
          [AUTONOMY.rejected, 'rejected'],
        ] as const) {
          await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, decided_by, decided_at, created_by)
                   select gen_random_uuid(), ${company}, ${runId}, ${AGENT}, ${FACTS}, '{}'::jsonb,
                          'needs_approval', ${state}, ${executiveId}, now() - interval '1 day', ${copilot}
                     from generate_series(1, ${count})`;
        }
      }
    }),
  );
}
