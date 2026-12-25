import type {
  DispositionDto,
  PipelineSettingsDto,
  PipelineSettingsViewDto,
  SavePipelineInput,
  StageExitField,
  StageSettingsDto,
  DispositionNextAction,
  ScoreFactor,
  ScoreRuleDto,
  Segment,
  SystemSizeUnit,
} from '@shakti/contracts';
import { withoutCommas } from '@shakti/ui/commas';
import {
  FIRST_CONTACT_SLA_MAX,
  LOCK_HOURS_MAX,
  PROTECTED_STAGE_KEYS,
  SEGMENTS,
} from './contract-values';

// The pipelines settings page's drafts and the command inputs made from them (docs/03-roadmap-appendix/phase1.md
// §6.6). Pure functions, so the screen and its tests share them. Values are sent as typed; the
// contracts and the commands decide what is wrong and answer with the field it is about.

/** A list with the item at `index` moved one place up (-1) or down (+1); unchanged at an end. */
export function moveItem<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(index, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/** A whole number typed in a box: the number, null when the box is empty, NaN when it is not one. */
export function wholeOrEmpty(text: string): number | null {
  const t = withoutCommas(text);
  if (t === '') return null;
  return t !== undefined && /^-?\d+$/.test(t) ? Number(t) : Number.NaN;
}

/** A decimal typed in a box, as a number; undefined when empty. */
export function decimalOrUndefined(text: string): number | undefined {
  const t = withoutCommas(text);
  if (t === '') return undefined;
  return t !== undefined && /^\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
}

/** Districts typed one per line or separated by commas, each once, trimmed. */
export function districtList(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(/[\n,]/)
    .map((d) => d.trim())
    .filter((d) => {
      const k = d.toLowerCase();
      if (d === '' || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

// --- Rows edited and saved as a set -----------------------------------------------------------

/** How many rows of a list differ from the ones saved: new, gone or changed, and their order. */
export function rowsChanged<T extends { rowId: string }>(
  saved: readonly T[],
  now: readonly T[],
): number {
  const before = new Map(saved.map((r) => [r.rowId, r]));
  const after = new Set(now.map((r) => r.rowId));
  const kept = now.filter((r) => before.has(r.rowId));
  const changed = kept.filter((r) => JSON.stringify(r) !== JSON.stringify(before.get(r.rowId)));
  const moved =
    kept.map((r) => r.rowId).join() !==
    saved
      .filter((r) => after.has(r.rowId))
      .map((r) => r.rowId)
      .join();
  return now.length - kept.length + (saved.length - kept.length) + changed.length + (moved ? 1 : 0);
}

// --- Pipelines and stages --------------------------------------------------------------------

/** A stage as a row of the form: a new one has no id until it is saved. */
export interface StageDraft {
  rowId: string;
  id: string | null;
  key: string | null;
  kind: StageSettingsDto['kind'];
  name: string;
  requiredFields: StageExitField[];
}

/** A pipeline as its form holds it, saved whole (`crm.pipeline.save`). */
export interface PipelineForm {
  name: string;
  firstContactSlaMinutes: string;
  lockHours: string;
  /** The open stages in their order, the new ones among them. */
  stages: StageDraft[];
  /** The stages that go when the form is saved. */
  removed: StageDraft[];
  /** Won and Lost, which stay last. */
  closing: StageDraft[];
}

const stageDraft = (stage: StageSettingsDto, rowId = stage.id): StageDraft => ({
  rowId,
  id: stage.id,
  key: stage.key,
  kind: stage.kind,
  name: stage.name,
  requiredFields: stage.requiredFields,
});

/** The form of a pipeline as it was read. */
export function pipelineForm({ pipeline, stages }: PipelineSettingsViewDto): PipelineForm {
  return {
    name: pipeline.name,
    firstContactSlaMinutes:
      pipeline.firstContactSlaMinutes === null ? '' : String(pipeline.firstContactSlaMinutes),
    lockHours: String(pipeline.lockHours),
    stages: stages.filter((s) => s.kind === 'open').map((s) => stageDraft(s)),
    removed: [],
    closing: stages.filter((s) => s.kind !== 'open').map((s) => stageDraft(s)),
  };
}

/** How many things differ: each name, each stage's needs, each time, each stage, and the order. */
export function pipelineFormChanges(saved: PipelineForm, now: PipelineForm): number {
  const before = new Map([...saved.stages, ...saved.closing].map((s) => [s.rowId, s]));
  let count = 0;
  for (const field of ['name', 'firstContactSlaMinutes', 'lockHours'] as const) {
    if (now[field].trim() !== saved[field]) count += 1;
  }
  for (const stage of [...now.stages, ...now.closing]) {
    const was = before.get(stage.rowId);
    if (was === undefined) {
      count += 1;
      continue;
    }
    if (stage.name.trim() !== was.name) count += 1;
    if (stage.requiredFields.join() !== was.requiredFields.join()) count += 1;
  }
  const order = (form: PipelineForm) =>
    form.stages.map((s) => s.rowId).filter((id) => before.has(id));
  const kept = new Set(order(now));
  const moved = order(saved)
    .filter((id) => kept.has(id))
    .join();
  return count + now.removed.length + (moved === order(now).join() ? 0 : 1);
}

/** Why a stage has to stay, for what the page can know before it is saved; undefined if it may go. */
export function stageStays(
  stage: Pick<StageDraft, 'id' | 'key'>,
  index: number,
  /** Leads by stage id, the ones to follow up later too; null when they cannot be read. */
  leads: Readonly<Record<string, number>> | null,
): { because: 'kept' | 'first' } | { because: 'leads'; count: number } | undefined {
  if (stage.id === null) return undefined;
  const kept: readonly string[] = PROTECTED_STAGE_KEYS;
  if (stage.key !== null && kept.includes(stage.key)) return { because: 'kept' };
  if (index === 0) return { because: 'first' };
  const count = leads?.[stage.id] ?? 0;
  return count === 0 ? undefined : { because: 'leads', count };
}

/** The form with the stage at `index` taken out: a new one is gone, another goes with Save. */
export function withoutStage(form: PipelineForm, index: number): PipelineForm {
  const stage = form.stages[index];
  if (stage === undefined) return form;
  return {
    ...form,
    stages: form.stages.filter((s) => s !== stage),
    removed: stage.id === null ? form.removed : [...form.removed, stage],
  };
}

/** The form with a removed stage back, after the last stage that stood before it in `saved`. */
export function withStageBack(
  saved: PipelineForm,
  form: PipelineForm,
  rowId: string,
): PipelineForm {
  const stage = form.removed.find((s) => s.rowId === rowId);
  if (stage === undefined) return form;
  const order = saved.stages.map((s) => s.rowId);
  const before = new Set(order.slice(0, order.indexOf(rowId)));
  const at = form.stages.findLastIndex((s) => before.has(s.rowId)) + 1;
  return {
    ...form,
    stages: [...form.stages.slice(0, at), stage, ...form.stages.slice(at)],
    removed: form.removed.filter((s) => s !== stage),
  };
}

/** What is wrong with the form before it is sent, by the id of the row or the name of the box. */
export type PipelineProblem = 'nameShort' | 'nameTwice' | 'notMinutes' | 'notHours';

export function pipelineProblems(form: PipelineForm): Map<string, PipelineProblem> {
  const problems = new Map<string, PipelineProblem>();
  const whole = (text: string, max: number) => {
    const n = wholeOrEmpty(text);
    return n !== null && n >= 1 && n <= max;
  };
  if (form.name.trim().length < 2) problems.set('name', 'nameShort');
  const seen = new Set<string>();
  for (const { rowId, name } of [...form.stages, ...form.closing]) {
    const key = name.trim().toLowerCase();
    if (key.length < 2) problems.set(rowId, 'nameShort');
    else if (seen.has(key)) problems.set(rowId, 'nameTwice');
    seen.add(key);
  }
  if (
    form.firstContactSlaMinutes.trim() !== '' &&
    !whole(form.firstContactSlaMinutes, FIRST_CONTACT_SLA_MAX)
  ) {
    problems.set('firstContactSlaMinutes', 'notMinutes');
  }
  if (!whole(form.lockHours, LOCK_HOURS_MAX)) problems.set('lockHours', 'notHours');
  return problems;
}

/**
 * The `crm.pipeline.save` input: the pipeline as it was opened and the rows of the form. The
 * removed stages stand after the ones that stay, so that a stage which was first and is not any
 * more is judged by how the pipeline ends. `rows` names the row of each place, for the refusal
 * that is about one of them (`stages.2.name`).
 */
export function savePipelineInput(
  { pipeline, stages }: PipelineSettingsViewDto,
  form: PipelineForm,
): { input: SavePipelineInput; rows: string[] } {
  const kept = (s: StageDraft) => ({
    removed: false as const,
    id: s.id,
    name: s.name.trim(),
    requiredFields: s.requiredFields,
  });
  return {
    input: {
      pipelineId: pipeline.id,
      opened: {
        name: pipeline.name,
        lockHours: pipeline.lockHours,
        firstContactSlaMinutes: pipeline.firstContactSlaMinutes,
        stages: stages.map(({ id, name, requiredFields }) => ({ id, name, requiredFields })),
      },
      name: form.name.trim(),
      lockHours: wholeOrEmpty(form.lockHours) ?? Number.NaN,
      firstContactSlaMinutes: wholeOrEmpty(form.firstContactSlaMinutes),
      stages: [
        ...form.stages.map(kept),
        ...form.removed.flatMap((s) =>
          s.id === null ? [] : [{ removed: true as const, id: s.id }],
        ),
        ...form.closing.map(kept),
      ],
    },
    rows: [...form.stages, ...form.removed, ...form.closing].map((s) => s.rowId),
  };
}

/** The form as it was stored: each row keeps its place on the page, and a new stage has its id. */
export function savedPipelineForm(sent: PipelineForm, view: PipelineSettingsViewDto): PipelineForm {
  const rows = [...sent.stages, ...sent.closing];
  const stored = pipelineForm(view);
  const named = (list: StageDraft[], from: number) =>
    list.map((s, i) => ({ ...s, rowId: rows[from + i]?.rowId ?? s.rowId }));
  return {
    ...stored,
    stages: named(stored.stages, 0),
    closing: named(stored.closing, sent.stages.length),
  };
}

/** What was typed while the form was being saved, on top of what was stored. */
export function typedOntoPipeline(typed: PipelineForm, stored: PipelineForm): PipelineForm {
  const known = new Map(stored.stages.map((s) => [s.rowId, s]));
  const withId = (s: StageDraft) => ({
    ...s,
    id: known.get(s.rowId)?.id ?? s.id,
    key: known.get(s.rowId)?.key ?? s.key,
  });
  return {
    ...typed,
    stages: typed.stages.map(withId),
    removed: typed.removed.filter((s) => known.has(s.rowId)).map(withId),
  };
}

/** A pipeline's name on these pages: its business line's, with the company when it is one's own. */
export function pipelineLabels<
  P extends Pick<PipelineSettingsDto, 'entityId' | 'segment' | 'name'>,
>(
  pipelines: readonly P[],
  lineName: (segment: Segment) => string,
  /** The words for one company's own: "Farmer pumps, RCREF". */
  ownName: (line: string, entityId: number) => string,
): { pipeline: P; label: string }[] {
  const place = (p: P) => (p.entityId === null ? 0 : SEGMENTS.length) + SEGMENTS.indexOf(p.segment);
  const named = [...pipelines]
    .sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name, 'en'))
    .map((pipeline) => {
      const line = lineName(pipeline.segment);
      const label = pipeline.entityId === null ? line : ownName(line, pipeline.entityId);
      return { pipeline, label };
    });
  // Two pipelines of one line and one company go by their own names.
  return named.map((one) =>
    named.some((other) => other !== one && other.label === one.label)
      ? { ...one, label: one.pipeline.name }
      : one,
  );
}

// --- Call outcomes ----------------------------------------------------------------------------

export interface OutcomeDraft {
  /** A stable id for the row on screen: the stored id, or one made for a new row. */
  rowId: string;
  key: number;
  code?: string | undefined;
  label: string;
  nextAction: DispositionNextAction;
}

export function outcomeDrafts(list: readonly DispositionDto[]): OutcomeDraft[] {
  return list.map((d) => ({
    rowId: d.id,
    key: d.key,
    code: d.code,
    label: d.label,
    nextAction: d.nextAction,
  }));
}

/** The lowest number key from 1 to 9 no row uses; undefined when all nine are taken. */
export function nextFreeKey(drafts: readonly Pick<OutcomeDraft, 'key'>[]): number | undefined {
  const used = new Set(drafts.map((d) => d.key));
  for (let key = 1; key <= 9; key++) if (!used.has(key)) return key;
  return undefined;
}

export type OutcomeProblem = 'labelShort' | 'labelTwice' | 'keyTwice';

/** What is wrong with the call results before they are sent, by row; each says one thing. */
export function outcomeProblems(drafts: readonly OutcomeDraft[]): Map<string, OutcomeProblem> {
  const problems = new Map<string, OutcomeProblem>();
  const keys = new Set<number>();
  const labels = new Set<string>();
  for (const { rowId, key, label } of drafts) {
    const name = label.trim().toLowerCase();
    if (name.length < 2) problems.set(rowId, 'labelShort');
    else if (labels.has(name)) problems.set(rowId, 'labelTwice');
    else if (keys.has(key)) problems.set(rowId, 'keyTwice');
    keys.add(key);
    labels.add(name);
  }
  return problems;
}

/** The rows with the codes they were stored under, which a row keeps when it is saved again. */
export function withCodes(
  drafts: readonly OutcomeDraft[],
  sent: readonly OutcomeDraft[],
  stored: readonly Pick<DispositionDto, 'code'>[],
): OutcomeDraft[] {
  const codes = new Map(sent.map((d, i) => [d.rowId, stored[i]?.code]));
  return drafts.map((d) => ({ ...d, code: codes.get(d.rowId) ?? d.code }));
}

/** The `crm.disposition.set` input for a scope and its rows as on screen. */
export function dispositionsInput(
  scope: { entityId: number | null; segment: Segment | null },
  /** The rows of the list the form was opened on, or last saved as. */
  opened: readonly string[],
  drafts: readonly OutcomeDraft[],
) {
  return {
    ...scope,
    opened: [...opened],
    dispositions: drafts.map((d) => ({
      key: d.key,
      ...(d.code === undefined ? {} : { code: d.code }),
      label: d.label.trim(),
      nextAction: d.nextAction,
    })),
  };
}

// --- Score rules ------------------------------------------------------------------------------

export interface RuleDraft {
  rowId: string;
  factor: ScoreFactor;
  sourceCodes: string[];
  segments: Segment[];
  districts: string;
  unit: SystemSizeUnit;
  min: string;
  max: string;
  points: string;
}

export function emptyRule(rowId: string): RuleDraft {
  return {
    rowId,
    factor: 'source',
    sourceCodes: [],
    segments: [],
    districts: '',
    unit: 'kw',
    min: '',
    max: '',
    points: '10',
  };
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const numberText = (v: unknown): string => (typeof v === 'number' ? String(v) : '');

/** A stored rule as the editor shows it. */
export function ruleDraft(rule: ScoreRuleDto): RuleDraft {
  const m = rule.match;
  const draft = emptyRule(rule.id);
  draft.factor = rule.factor;
  draft.points = String(rule.points);
  switch (rule.factor) {
    case 'source':
      draft.sourceCodes = strings(m.sourceCodes);
      break;
    case 'segment':
      draft.segments = strings(m.segments) as Segment[];
      break;
    case 'district':
      draft.districts = strings(m.districts).join(', ');
      break;
    case 'system_size':
      draft.unit = m.unit === 'hp' ? 'hp' : 'kw';
      draft.min = numberText(m.min);
      draft.max = numberText(m.max);
      break;
    case 'age_days':
      draft.min = numberText(m.minDays);
      draft.max = numberText(m.maxDays);
      break;
  }
  return draft;
}

function withBounds<K extends string>(
  low: K,
  high: K,
  min: number | undefined,
  max: number | undefined,
): Partial<Record<K, number>> {
  return {
    ...(min === undefined ? {} : { [low]: min }),
    ...(max === undefined ? {} : { [high]: max }),
  } as Partial<Record<K, number>>;
}

/** One rule of the `crm.score_rule.set` input, from its row on screen. */
export function ruleInput(d: RuleDraft): { factor: ScoreFactor; match: object; points: number } {
  const points = wholeOrEmpty(d.points) ?? Number.NaN;
  switch (d.factor) {
    case 'source':
      return { factor: d.factor, match: { sourceCodes: d.sourceCodes }, points };
    case 'segment':
      return { factor: d.factor, match: { segments: d.segments }, points };
    case 'district':
      return { factor: d.factor, match: { districts: districtList(d.districts) }, points };
    case 'system_size':
      return {
        factor: d.factor,
        match: {
          unit: d.unit,
          ...withBounds('min', 'max', decimalOrUndefined(d.min), decimalOrUndefined(d.max)),
        },
        points,
      };
    case 'age_days': {
      const min = wholeOrEmpty(d.min) ?? undefined;
      const max = wholeOrEmpty(d.max) ?? undefined;
      return { factor: d.factor, match: withBounds('minDays', 'maxDays', min, max), points };
    }
  }
}

/** The whole `crm.score_rule.set` input for a scope. */
export function scoreRulesInput(
  scope: { entityId: number | null; segment: Segment | null },
  /** The lines the form was opened on, or last saved as. */
  opened: readonly string[],
  drafts: readonly RuleDraft[],
) {
  return { ...scope, opened: [...opened], rules: drafts.map(ruleInput) };
}
