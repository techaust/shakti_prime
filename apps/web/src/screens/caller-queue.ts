import type { PipelineForm, StageDraft } from './pipeline-settings';

/** The stage a caller hands a lead over in. Callers get the leads in the stages before it. */
const QUALIFIED = 'qualified';
export const isQualified = (stage: Pick<StageDraft, 'key'>) => stage.key === QUALIFIED;

/** Stages whose leads change sides, with how many open leads they hold; null when not known. */
export interface QueueMove {
  stages: string[];
  leads: number | null;
}

/** What saving a pipeline's form does to the callers' queue (`queries/calls/call-queue.ts`). */
export interface QueueChange {
  leaves: QueueMove | undefined;
  joins: QueueMove | undefined;
  /** New leads start in the first stage: callers lose them, or get them again. */
  newLeads: 'lost' | 'back' | undefined;
}

/** The open stages callers work, by row: those before Qualified, or all where there is none. */
function calledStages(stages: readonly StageDraft[]): Set<string> {
  const at = stages.findIndex(isQualified);
  return new Set((at === -1 ? stages : stages.slice(0, at)).map((s) => s.rowId));
}

/**
 * What the form does to the callers' queue: the stages that end up on the other side of Qualified,
 * and whether a new lead still comes to a caller. Undefined when nothing of it changes, as when a
 * stage is renamed or added, or two on one side change places.
 */
export function queueChange(
  saved: PipelineForm,
  now: PipelineForm,
  /** Open leads by stage id; null when they cannot be read. */
  openLeads: Readonly<Record<string, number>> | null,
): QueueChange | undefined {
  const before = calledStages(saved.stages);
  const after = calledStages(now.stages);
  const known = new Set(saved.stages.map((s) => s.rowId));
  const move = (crossed: (row: string) => boolean): QueueMove | undefined => {
    const stages = now.stages.filter(
      (s) => known.has(s.rowId) && !isQualified(s) && crossed(s.rowId),
    );
    if (stages.length === 0) return undefined;
    return {
      stages: stages.map((s) => s.name.trim()),
      leads:
        openLeads === null
          ? null
          : stages.reduce((sum, s) => sum + (s.id === null ? 0 : (openLeads[s.id] ?? 0)), 0),
    };
  };
  const leaves = move((row) => before.has(row) && !after.has(row));
  const joins = move((row) => !before.has(row) && after.has(row));
  const had = before.size > 0;
  const has = after.size > 0;
  const newLeads = had === has ? undefined : has ? 'back' : 'lost';
  return leaves === undefined && joins === undefined && newLeads === undefined
    ? undefined
    : { leaves, joins, newLeads };
}
