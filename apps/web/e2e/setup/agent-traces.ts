// The agent traces journey's run (`e2e/agent-traces.spec.ts`, G6 point 10), written by the seed on
// the host: in the snapshot company, one run of the Sizing & Quote agent through the agent runtime
// (`runAgentStep()`: its settings, spending caps, masking and trace) with the fake transport
// answering, so no model is called. The run's own check refuses the answer, so it writes only the
// run and its trace. The step's event id is fixed, so a second seed finds the run already recorded
// and changes nothing. The agent's spending limit in the company is set for the run and removed after,
// so the agent stays as the rest of the journeys expect it.
import {
  createAiProvider,
  fakeModelTransport,
  fakeReply,
  memoryKeyValue,
  memoryLogger,
  runAgentStep,
  SIZING_PURPOSE,
} from '@shakti/domain';
import { asMigrator } from '@shakti/db/testing';
import { AGENT_TRACES } from '../agent-traces-fixtures';

const E = AGENT_TRACES.company.entityId;
const AGENT = 'agent:sizing';
const ACTION_TYPE = 'sales.quote.create';

/** The journey's fixed ids: `01a6c0de-0000-7000-8000-0000000001NN`. */
const id = (n: number) => `01a6c0de-0000-7000-8000-0000000001${n.toString(16).padStart(2, '0')}`;
const IDS = { event: id(1), cap: id(2) } as const;

export async function ensureAgentTracesJourney(executiveId: string): Promise<void> {
  // A spending limit is set per agent, for every kind of its work.
  await asMigrator(async (m) => {
    await m`delete from agent_configs where agent = ${AGENT} and entity_id = ${E}
              and action_type is null`;
    await m`insert into agent_configs (id, agent, action_type, entity_id, daily_spend_cap_paise,
                                       enabled, created_by)
            values (${IDS.cap}, ${AGENT}, null, ${E}, 100000, true, ${executiveId})`;
  });
  try {
    const logger = memoryLogger();
    const run = await runAgentStep(
      {
        agent: AGENT,
        entityId: E,
        eventId: IDS.event,
        purpose: SIZING_PURPOSE,
        actionType: ACTION_TYPE,
        decide: async (model) => {
          await model.complete({ system: AGENT_TRACES.system, question: AGENT_TRACES.question });
          return { filtered: 'quantity_out_of_bounds' };
        },
      },
      {
        provider: createAiProvider({
          claude: fakeModelTransport([fakeReply(AGENT_TRACES.answer)]),
          voyage: undefined,
          keyValue: memoryKeyValue(),
          logger,
        }),
        logger,
      },
    );
    if (run.outcome !== 'filtered') {
      throw new Error(`the agent traces run ended ${run.outcome}, not refused by its checks`);
    }
  } finally {
    await asMigrator((m) => m`delete from agent_configs where id = ${IDS.cap}`);
  }
}
