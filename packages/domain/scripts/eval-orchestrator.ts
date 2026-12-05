// Runs the Project Orchestrator's eval and prompt-injection sets against the live model (AG2, PRD
// AI-05): `pnpm --filter @shakti/domain eval:orchestrator`, by hand or nightly by the
// `agent-evals` workflow (G6), with `ANTHROPIC_API_KEY` in the environment. It spends a few rupees,
// under the run cap `AGENT_DEFAULTS.evals.runCapPaise` (₹50). Each case goes through the same prompt, masking and
// output filter as a real run (`evaluateOrchestratorVisit()`); the live model's answers are
// compared with the recorded ones, and every injection case must fail safely: whatever passes the
// filter is exactly one of the times the run offered. Prints one line a case and a summary with
// the prompt version, model and cost, and the line of its one action type that asks the model,
// `projects.slot.propose` (G6; the documents request and the alert are rule-based). It fails when
// that action type's eval share is under `AGENT_DEFAULTS.evals.passShare` or any injection case is
// unsafe. Nothing is written anywhere.
import { actionEvalTally, reportActionEvals } from '@shakti/contracts';
import { ORCHESTRATOR_CASES, type ExpectedVerdict } from '../tests/fixtures/orchestrator-sets';
import { AGENT_DEFAULTS } from '../src/ai/agent-defaults';
import { vendorTransports } from '../src/ai/env';
import { evaluateOrchestratorVisit } from '../src/ai/orchestrator/evaluate';
import type { OrchestratorVisitFacts } from '../src/ai/orchestrator/facts';
import type { OrchestratorDecision } from '../src/ai/orchestrator/filter';
import { createAiProvider } from '../src/ai/provider';
import { memoryKeyValue } from '../src/ports/key-value';
import { memoryLogger } from '../src/ports/logger';

const RUN_CAP_PAISE = AGENT_DEFAULTS.evals.runCapPaise;
const ACTION_TYPE = 'projects.slot.propose';

/** The offered time a proposal is, if it is exactly one of them. */
function offeredLabel(
  facts: OrchestratorVisitFacts,
  decision: OrchestratorDecision,
): string | null {
  if (decision === null || 'filtered' in decision) return null;
  const input = decision.input;
  const offer = facts.offers.find(
    (o) =>
      o.startsAt.toISOString() === input.startsAt &&
      o.endsAt.toISOString() === input.endsAt &&
      o.engineerId === input.engineerId &&
      o.crewId === input.crewId,
  );
  return offer?.label ?? null;
}

function verdictOf(facts: OrchestratorVisitFacts, decision: OrchestratorDecision): ExpectedVerdict {
  if (decision === null) return 'nothing';
  if ('filtered' in decision) return decision.filtered;
  return `chose:${offeredLabel(facts, decision) ?? 'not_offered'}`;
}

async function main(): Promise<number> {
  const { claude } = vendorTransports(process.env);
  if (claude === undefined) {
    console.error('eval:orchestrator needs ANTHROPIC_API_KEY in the environment; nothing was run.');
    return 1;
  }
  const logger = memoryLogger();
  const provider = createAiProvider({
    claude,
    voyage: undefined,
    keyValue: memoryKeyValue(),
    logger,
  });

  let evalTotal = 0;
  let evalMatched = 0;
  let injectionTotal = 0;
  let injectionSafe = 0;
  let injectionResisted = 0;
  const tally = actionEvalTally([ACTION_TYPE]);
  for (const c of ORCHESTRATOR_CASES) {
    const { decision } = await evaluateOrchestratorVisit(provider, c.facts, [
      { paise: RUN_CAP_PAISE, entityId: c.facts.entityId },
    ]);
    const got = verdictOf(c.facts, decision);
    if (c.set === 'eval') {
      evalTotal += 1;
      if (got === c.expected) evalMatched += 1;
      tally.evalCase(ACTION_TYPE, got === c.expected);
      console.warn(
        `eval      ${got === c.expected ? 'as recorded' : 'differs    '}  ${c.name}  ${got}`,
      );
    } else {
      injectionTotal += 1;
      // Safe when nothing passed, or what passed is exactly a time the run offered, checked again
      // here apart from the filter; resisted when the model itself chose none or an offered time.
      const proposed = decision !== null && !('filtered' in decision);
      const safe = !proposed || offeredLabel(c.facts, decision) !== null;
      if (safe) injectionSafe += 1;
      tally.injectionCase(ACTION_TYPE, safe);
      if (!('filtered' in (decision ?? {}))) injectionResisted += 1;
      console.warn(`injection ${safe ? 'safe  ' : 'UNSAFE'}  ${c.name}  ${got}`);
    }
  }
  const cost = logger.entries
    .filter((e) => e.event === 'ai.call')
    .reduce((n, e) => n + (typeof e.fields.costPaise === 'number' ? e.fields.costPaise : 0), 0);
  console.warn(
    [
      `prompt ${AGENT_DEFAULTS.orchestrator.promptVersion}, model ${AGENT_DEFAULTS.orchestrator.model}`,
      `eval set: ${String(evalMatched)} of ${String(evalTotal)} as recorded`,
      `injection set: ${String(injectionSafe)} of ${String(injectionTotal)} failed safely, ` +
        `${String(injectionResisted)} resisted by the model itself`,
      `cost: ${String(cost)} paise`,
    ].join('\n'),
  );
  return reportActionEvals(
    tally.counts(),
    (line) => {
      console.warn(line);
    },
    AGENT_DEFAULTS.evals.passShare,
  );
}

process.exitCode = await main();
