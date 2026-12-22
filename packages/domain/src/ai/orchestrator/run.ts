import {
  ORCHESTRATOR_ACTION_TYPES,
  type AgentRunDto,
  type OrchestratorProposalKind,
} from '@shakti/contracts';
import { executeQuery } from '../../command/execute';
import { istDay } from '../../projects/schedule';
import { AGENT_DEFAULTS } from '../agent-defaults';
import type { SpendCap } from '../provider';
import { agentPrincipal, runAgentStep, type AgentStepDeps } from '../runtime';
import {
  findCandidates,
  offeredTimes,
  readCandidateFacts,
  visitFacts,
  type CandidateFacts,
  type Candidates,
} from './candidates';
import type { OfferedTime } from './facts';
import { filterOrchestratorAnswer } from './filter';
import { buildOrchestratorPrompt } from './prompt';

// The Project Orchestrator (AG2, docs/03-roadmap-appendix/phase6.md §5; BLUEPRINT §9.3 agent 5):
// one run per project, started by `projects.project.drafted` (its first step),
// `projects.project.milestone_completed` (the next step) or the daily scan. It reads the project
// as itself, finds the proposals its records call for (`findCandidates()`), asks the model only
// about a visit (whether the step needs one, and which offered time), and records each proposal as
// one step of the agent runtime (`runAgentStep()`), so Shadow, the Inbox, the promotion report,
// the kill switches and the traces apply to all three. A step is keyed by its event, or by the
// day in India and the project for the scan, and the action type, so a redelivery or a second scan
// that day records nothing twice. The agent writes nothing itself.

export const ORCHESTRATOR_PURPOSE = 'project_orchestration';

export interface OrchestratorTrigger {
  entityId: number;
  projectId: string;
  /** The outbox event that started the run; undefined for the daily scan. */
  eventId?: string;
  /** The daily scan's day in India (`YYYY-MM-DD`) its steps are keyed by; today when left out. */
  day?: string;
}

export interface OrchestratorResult {
  runs: Partial<Record<OrchestratorProposalKind, AgentRunDto>>;
}

/** The step key's event part for the daily scan: one run a project a day in India. */
export const scanEventId = (projectId: string, day: string): string =>
  `orchestrator-scan:${day}:${projectId}`;

/** The Orchestrator's own daily cap in the company, beside the settings' caps. */
const ceilings = (entityId: number): SpendCap[] => [
  { paise: AGENT_DEFAULTS.orchestrator.companyDailyCapPaise, entityId },
];

/** Runs the Orchestrator on one project and records what it proposes, kind by kind. */
export async function runOrchestrator(
  trigger: OrchestratorTrigger,
  deps: AgentStepDeps,
): Promise<OrchestratorResult> {
  const now = (deps.now ?? (() => new Date()))();
  const principal = agentPrincipal('agent:orchestrator', trigger.entityId);
  const read = await executeQuery(
    principal,
    { entityIds: [trigger.entityId] },
    async (
      ctx,
    ): Promise<{ candidates: Candidates; offers: OfferedTime[]; facts?: CandidateFacts }> => {
      const facts = await readCandidateFacts(ctx, trigger.entityId, trigger.projectId);
      if (facts === undefined) return { candidates: {}, offers: [] };
      const candidates = findCandidates(facts, now);
      const offers =
        candidates.visit === undefined
          ? []
          : await offeredTimes(ctx, trigger.entityId, trigger.projectId, now);
      return { candidates, offers, facts };
    },
    // `app.documents_request_check()` answers `app_user` only.
    { name: 'agents.orchestrator.candidates', pool: 'app_user' },
  );
  const { candidates, offers, facts } = read;
  if (facts === undefined) return { runs: {} };
  const eventId = trigger.eventId ?? scanEventId(trigger.projectId, trigger.day ?? istDay(now));
  const subject = { type: 'project' as const, id: trigger.projectId };
  const base = {
    agent: 'agent:orchestrator' as const,
    entityId: trigger.entityId,
    eventId,
    purpose: ORCHESTRATOR_PURPOSE,
    subject,
    ceilings: ceilings(trigger.entityId),
  };
  const owner = facts.project.ownerId === null ? {} : { assigneeId: facts.project.ownerId };
  const runs: OrchestratorResult['runs'] = {};

  const visit = candidates.visit;
  if (visit !== undefined && offers.length > 0) {
    const visitInput = visitFacts(facts.project, visit, offers);
    runs.visit = await runAgentStep(
      {
        ...base,
        actionType: ORCHESTRATOR_ACTION_TYPES.visit,
        decide: async (model) => {
          const prompt = buildOrchestratorPrompt(visitInput);
          const d = AGENT_DEFAULTS.orchestrator;
          const reply = await model.complete({
            model: d.model,
            effort: d.effort,
            system: prompt.system,
            question: prompt.question,
            untrusted: prompt.untrusted,
            maxTokens: prompt.maxTokens,
            totalTimeoutMs: d.totalTimeoutMs,
          });
          return filterOrchestratorAnswer(reply.text, visitInput);
        },
      },
      deps,
    );
  }

  // Rule-based: no model call, the same runtime path.
  const documents = candidates.documents;
  if (documents !== undefined) {
    runs.documents = await runAgentStep(
      {
        ...base,
        actionType: ORCHESTRATOR_ACTION_TYPES.documents,
        decide: () =>
          Promise.resolve({
            input: {
              entityId: trigger.entityId,
              projectId: trigger.projectId,
              stepKey: documents.stepKey,
            },
            subjectType: 'project' as const,
            subjectId: trigger.projectId,
            ...owner,
          }),
      },
      deps,
    );
  }

  // The alert is for the company's inbox, never the owner it is about.
  const sla = candidates.sla;
  if (sla !== undefined) {
    runs.sla = await runAgentStep(
      {
        ...base,
        actionType: ORCHESTRATOR_ACTION_TYPES.sla,
        decide: () =>
          Promise.resolve({
            input: {
              entityId: trigger.entityId,
              projectId: trigger.projectId,
              milestoneId: sla.milestoneId,
            },
            subjectType: 'project' as const,
            subjectId: trigger.projectId,
          }),
      },
      deps,
    );
  }
  return { runs };
}
