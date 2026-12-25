import type { LeadStageDto, OpportunityState, StageKind } from '@shakti/contracts';

/** A stage of the lead's pipeline, archived ones too: a lead may still stand at one. */
export interface LineStage {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly kind: StageKind;
  readonly position: number;
  readonly archived: boolean;
}

/** A step of the lead's history, as its timeline keeps it. */
export interface StageStep {
  readonly type: 'stage_moved' | 'reopened' | 'won' | 'lost';
  readonly at: Date;
  /** The stage the lead came to (`toStageId` of a move, `stageId` of the others). */
  readonly stageId: string | null;
  /** The stage a move left. */
  readonly fromStageId: string | null;
}

/**
 * The line of stages of a lead with the day each was reached, from its timeline: the pipeline's
 * open stages in order, then Won or Lost where the lead ended. The enquiry's own day is that of
 * the stage the lead began at. A stage the lead jumped over, or came to before its moves were
 * recorded, has no day. A move back, and opening a lead again, forget the days of the stages now
 * ahead, so the days read in order and are those of the lead's present way.
 */
export function stageLine(
  lead: { state: OpportunityState; stageId: string; createdAt: Date },
  stages: readonly LineStage[],
  steps: readonly StageStep[],
): LeadStageDto[] {
  const byId = new Map(stages.map((s) => [s.id, s]));
  const ended = lead.state === 'won' || lead.state === 'lost';
  const firstOpen = stages.find((s) => s.kind === 'open' && !s.archived);
  const began =
    steps.find((s) => s.type === 'stage_moved')?.fromStageId ??
    (ended || steps.length > 0 ? firstOpen?.id : lead.stageId);

  const days = new Map<string, Date>();
  let at = began === undefined ? undefined : byId.get(began);
  if (at !== undefined) days.set(at.id, lead.createdAt);
  for (const step of steps) {
    const to = step.stageId === null ? undefined : byId.get(step.stageId);
    if (to === undefined) continue;
    if (to.kind === 'open') {
      for (const id of [...days.keys()]) {
        const stage = byId.get(id);
        const ahead = stage === undefined || stage.position >= to.position;
        if (step.type === 'reopened' || stage?.kind !== 'open' || ahead) days.delete(id);
      }
      at = to;
    }
    days.set(to.id, step.at);
  }
  // Where the lead stands is its own row's word, whatever its history left out.
  const standing = byId.get(lead.stageId);
  const reachedTo = ended ? at : standing;

  return stages.flatMap((stage) => {
    const current = stage.id === lead.stageId;
    if (stage.kind === 'open' ? stage.archived && !current : !current) return [];
    const reached =
      current ||
      (stage.kind === 'open' && reachedTo !== undefined && stage.position <= reachedTo.position);
    return [
      {
        id: stage.id,
        key: stage.key,
        name: stage.name,
        kind: stage.kind,
        reached,
        current,
        reachedAt: reached ? (days.get(stage.id)?.toISOString() ?? null) : null,
      },
    ];
  });
}
