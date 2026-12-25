// The leads board's arithmetic (docs/08-design-system.md §6, Kanban board): which columns show, which cards sit
// in each, what a drop means and how a finished change moves a card. No command runs here; the
// screen calls the opportunity actions and the database decides.

import type {
  BoardLeadDto,
  BoardStagePageDto,
  LeadBoardDto,
  OpportunityDto,
  OpportunityState,
  PipelineDto,
  PipelineStageDto,
} from '@shakti/contracts';
import type { BoardStageTone } from '@shakti/ui';
import type { Route } from 'next';

/** What the board's filter offers: open leads by default, or one of the other statuses, or all. */
export const BOARD_SHOW = ['open', 'nurture', 'won', 'lost', 'all'] as const;
export type BoardShow = (typeof BOARD_SHOW)[number];

/** The filter named in the address, or open leads when it names nothing the board knows. */
export function boardShowFrom(value: string | undefined): BoardShow {
  return BOARD_SHOW.find((s) => s === value) ?? 'open';
}

/** The statuses a filter asks the board for. */
export function statesFor(show: BoardShow): OpportunityState[] {
  return show === 'all' ? ['open', 'nurture', 'won', 'lost'] : [show];
}

const BOARD_PARAMS = ['kind', 'q', 'with', 'show'] as const;
type BoardQuery = Readonly<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** The kind of work the address names (`kind`; `pipeline` in an older link), if it names one. */
export function kindAsked(query: BoardQuery): string | undefined {
  return first(query.kind) ?? first(query.pipeline);
}

/**
 * The kind of work the board shows: the one asked for when there is one of it, else the first that
 * holds a lead (B1), else the first.
 */
export function kindShown<K extends { key: string; count: number }>(
  kinds: readonly K[],
  asked: string | undefined,
): K | undefined {
  return (
    kinds.find((kind) => kind.key === asked) ?? kinds.find((kind) => kind.count > 0) ?? kinds[0]
  );
}

/** The board of another kind of work, with its search and filters kept. */
export function boardHref(query: BoardQuery, kind: string): Route {
  const params = new URLSearchParams();
  for (const name of BOARD_PARAMS) {
    const value = name === 'kind' ? kind : (first(query[name]) ?? '');
    if (value !== '') params.set(name, value);
  }
  return `/leads/board?${params.toString()}` as Route;
}

const STAGE_TONES: readonly BoardStageTone[] = [
  'new',
  'contacted',
  'qualified',
  'quoted',
  'won',
  'lost',
];

/**
 * The colour of a stage's bar (docs/08-design-system.md §2.4): the six stage tokens by the stage's key; a stage
 * an Executive added later takes the colour of its kind (an open stage the colour of New).
 */
export function stageTone(stage: Pick<PipelineStageDto, 'key' | 'kind'>): BoardStageTone {
  return STAGE_TONES.find((t) => t === stage.key) ?? (stage.kind === 'open' ? 'new' : stage.kind);
}

export interface BoardColumn {
  stage: PipelineStageDto;
  /** Every lead in the stage under the filter, including those past the cards shown. */
  count: number;
  cards: BoardLeadDto[];
}

/**
 * The columns in stage order: every open stage, the won and lost stages when the filter asks for
 * those statuses, and any other stage that holds a lead. Cards keep the board's order (newest
 * change first).
 */
export function boardColumns(
  stages: readonly PipelineStageDto[],
  board: Pick<LeadBoardDto, 'counts' | 'items'>,
  states: readonly OpportunityState[],
): BoardColumn[] {
  const counts = new Map(board.counts.map((c) => [c.stageId, c.count]));
  return stages
    .filter(
      (stage) =>
        stage.kind === 'open' ||
        states.includes(stage.kind) ||
        (counts.get(stage.id) ?? 0) > 0 ||
        board.items.some((l) => l.stageId === stage.id),
    )
    .map((stage) => {
      const cards = board.items.filter((l) => l.stageId === stage.id);
      return { stage, count: Math.max(counts.get(stage.id) ?? 0, cards.length), cards };
    });
}

/** What dropping a card on a column asks for; `unsold` is a win that cannot be asked for yet. */
export type MoveDecision = 'none' | 'move' | 'win' | 'unsold' | 'lose';

/**
 * A drop on the lead's own column does nothing; on the won or lost column it asks to close the
 * lead that way (a stage move never closes one), but a lead nothing was sold to is not asked about
 * a win it would be refused; on another open stage it moves the lead. Whether the lead may go there is the command's to decide, and its refusal is shown as the sentence.
 */
export function moveDecision(
  lead: Pick<BoardLeadDto, 'stageId' | 'sold'>,
  target: Pick<PipelineStageDto, 'id' | 'kind'>,
): MoveDecision {
  if (lead.stageId === target.id) return 'none';
  if (target.kind === 'won') return lead.sold ? 'win' : 'unsold';
  if (target.kind === 'lost') return 'lose';
  return 'move';
}

/** The actions a card's menu offers for the lead's status and the caller's permissions. */
export interface CardActions {
  move: boolean;
  assign: boolean;
  nurture: boolean;
  reopen: boolean;
  win: boolean;
  lose: boolean;
}

export function cardActions(
  lead: Pick<BoardLeadDto, 'state' | 'sold'>,
  can: { write: boolean; assign: boolean },
): CardActions {
  const { state } = lead;
  const open = state === 'open';
  return {
    move: can.write && open,
    assign: can.assign && can.write && open,
    nurture: can.write && open,
    reopen: can.write && (state === 'nurture' || state === 'lost'),
    // Only once a quote of it is accepted or an order confirmed: the win is refused before that.
    win: can.write && open && lead.sold,
    lose: can.write && (open || state === 'nurture'),
  };
}

/**
 * The board after a command changed one lead: the card takes its new stage (and its time in the
 * stage starts again), status and owner and
 * goes first (it is now the newest change); the counts follow it. A lead whose new status the
 * filter does not show leaves the board.
 */
export function applyChange(
  board: LeadBoardDto,
  changed: Pick<
    OpportunityDto,
    'id' | 'stageId' | 'state' | 'ownerId' | 'stateChangedAt' | 'updatedAt'
  >,
  states: readonly OpportunityState[],
  ownerName?: string,
): LeadBoardDto {
  const before = board.items.find((l) => l.id === changed.id);
  if (before === undefined) return board;
  const after: BoardLeadDto = {
    ...before,
    stageId: changed.stageId,
    state: changed.state,
    ownerId: changed.ownerId,
    ownerName: changed.ownerId === before.ownerId ? before.ownerName : (ownerName ?? null),
    // What it waited for may be done: nothing is said until the board is read again.
    waitsFor: null,
    stateChangedAt: changed.stateChangedAt,
    // A move to another stage starts its time in the stage at the change.
    stageSince: changed.stageId === before.stageId ? before.stageSince : changed.updatedAt,
    updatedAt: changed.updatedAt,
  };
  const stays = states.includes(after.state);
  const counts = new Map(board.counts.map((c) => [c.stageId, c.count]));
  counts.set(before.stageId, Math.max((counts.get(before.stageId) ?? 1) - 1, 0));
  if (stays) counts.set(after.stageId, (counts.get(after.stageId) ?? 0) + 1);
  const others = board.items.filter((l) => l.id !== changed.id);
  return {
    ...board,
    counts: [...counts].map(([stageId, count]) => ({ stageId, count })),
    items: stays ? [after, ...others] : others,
  };
}

/** Where a stage's "Load more" continues from, or undefined when the board shows all its cards. */
export function stageCursor(
  board: Pick<LeadBoardDto, 'more'>,
  stageId: string,
): string | undefined {
  return board.more.find((m) => m.stageId === stageId)?.cursor;
}

/**
 * The board after one more page of a stage: its cards go after those already shown (they are
 * older), a card already on the board is not shown twice (it moved there while the page was on
 * its way), and the stage continues from the page's cursor, or has no more.
 */
export function appendStagePage(board: LeadBoardDto, page: BoardStagePageDto): LeadBoardDto {
  const shown = new Set(board.items.map((l) => l.id));
  const more = board.more.filter((m) => m.stageId !== page.stageId);
  if (page.nextCursor !== null) more.push({ stageId: page.stageId, cursor: page.nextCursor });
  return {
    ...board,
    items: [...board.items, ...page.items.filter((l) => !shown.has(l.id))],
    more,
  };
}

const DAY_MS = 86_400_000;

/** Whole days from `since` to `now`; never negative, so a clock a little ahead reads 0. */
export function daysSince(since: string, now: Date): number {
  return Math.max(Math.floor((now.getTime() - Date.parse(since)) / DAY_MS), 0);
}

export { formatCount } from './format';

/**
 * The open stages to choose from in a filter, each once however many kinds of work have it, in the
 * order the first of them has them.
 */
export function stageChoices(
  pipelines: readonly Pick<PipelineDto, 'stages'>[],
): { value: string; label: string }[] {
  const stages = new Map<string, string>();
  for (const stage of pipelines.flatMap((p) => p.stages)) {
    if (stage.kind === 'open' && !stages.has(stage.key)) stages.set(stage.key, stage.name);
  }
  return [...stages].map(([value, label]) => ({ value, label }));
}
