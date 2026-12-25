'use client';

import type {
  BoardLeadDto,
  BoardStagePageDto,
  LeadBoardDto,
  OpportunityDto,
  PipelineStageDto,
} from '@shakti/contracts';
import {
  BoardCard,
  BoardColumn,
  Button,
  DeferredMenu,
  Field,
  Select,
  StatusBadge,
  toast,
  useFocusTargets,
  useScrolls,
  type BoardLoadMore,
  type DropdownMenuParts,
  type FocusTargets,
  type StatusTone,
} from '@shakti/ui';
import { Ellipsis } from 'lucide-react';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ComponentProps, type DragEvent, type ReactNode } from 'react';
import { listBoardStageLeads, moveOpportunityStage } from '../../actions/crm';
import {
  appendStagePage,
  applyChange,
  BOARD_SHOW,
  boardColumns,
  boardHref,
  cardActions,
  daysSince,
  formatCount,
  moveDecision,
  stageCursor,
  stageTone,
  statesFor,
  type BoardColumn as StageColumn,
  type BoardShow,
} from '../../screens/lead-board';
import { customerHref } from '../../screens/customers';
import { formatDateTime } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { useAnswerWords } from './answer-words';
import type { LeadQuestion } from './lead-questions';

/** The questions of a card's menu, fetched when one is first asked. */
const LeadQuestionDialog = dynamic(() =>
  import('./lead-questions').then((m) => m.LeadQuestionDialog),
);
// A lead's qualification details, loaded when a card's menu first opens them.
const QualificationDialog = dynamic(() =>
  import('./qualification-card').then((m) => m.QualificationDialog),
);

/** What a colleague moved between the page and a drop, fetched with the first such answer. */
const MovedMeanwhile = dynamic(() => import('./moved-meanwhile').then((m) => m.MovedMeanwhile));

const STATE_TONE: Record<BoardLeadDto['state'], StatusTone> = {
  open: 'accent',
  nurture: 'info',
  won: 'success',
  lost: 'neutral',
};

/**
 * The leads board (docs/08-design-system.md §6): one column per stage in stage order with its colour bar and
 * count, cards with the customer, village, age, owner and SLA dot. A card moves by dragging it to
 * another column or through its menu, which also parks, reopens, closes and assigns the lead. Every
 * change goes through the opportunity actions; a refusal shows the sentence the command answers.
 * Below `md` one column shows at a time, picked with the stage switcher.
 */
export function LeadBoardScreen({
  initial,
  stages,
  pipelines,
  pipelineKey,
  companies,
  entityId,
  show,
  can,
}: {
  initial: LeadBoardDto;
  stages: PipelineStageDto[];
  pipelines: { key: string; name: string }[];
  pipelineKey: string;
  /** The companies to choose from; the picker shows only when there is more than one. */
  companies: { id: number; name: string }[];
  entityId: number | undefined;
  show: BoardShow;
  can: { write: boolean; assign: boolean };
}) {
  const t = useTranslations('leadBoard');
  const common = useTranslations('common');
  const answered = useAnswerWords();
  const router = useRouter();
  // One clock for every card's age, read when the board opens.
  const [now] = useState(() => new Date());
  const states = statesFor(show);
  const [board, setBoard] = useState(initial);
  const [dialog, setDialog] = useState<{ kind: LeadQuestion; lead: BoardLeadDto } | undefined>();
  const [details, setDetails] = useState<BoardLeadDto | undefined>();
  const [dragging, setDragging] = useState<string | undefined>();
  const [over, setOver] = useState<string | undefined>();
  // The card that was dropped last, as the board showed it then: what became of it is said here.
  const [dropped, setDropped] = useState<BoardLeadDto>();
  // A lead dropped on Won before anything was sold: why, and how many times, so it is read again.
  const [unsold, setUnsold] = useState(0);
  const move = useCommand(moveOpportunityStage);
  const more = useQuery<BoardStagePageDto>();
  const [loadingStage, setLoadingStage] = useState<string | undefined>();
  const columns = boardColumns(stages, board, states);
  const [phoneStage, setPhoneStage] = useState(() => columns[0]?.stage.id);
  const stageNames = new Map(stages.map((s) => [s.id, s.name]));
  // Where focus goes when a card's dialog closes: the card's Actions button where it now shows,
  // else the heading of the column it was opened from, else the board (docs/08-design-system.md §6, Dialog).
  const actionButtons = useFocusTargets<string>();
  const columnSections = useFocusTargets<string>();
  const boardRegion = useFocusTargets<'board'>();
  const [boardBox, boardScrolls] = useScrolls();
  const returnFocusTo = (lead: BoardLeadDto) => () => [
    actionButtons.get(lead.id),
    columnSections.get(lead.stageId).map(columnHeading),
    columnSections.get(phoneStage ?? '').map(columnHeading),
    boardRegion.get('board'),
  ];

  function go(change: { entityId?: number; pipelineKey?: string; show?: BoardShow }) {
    router.push(
      boardHref({
        entityId: change.entityId ?? entityId,
        pipelineKey: change.pipelineKey ?? pipelineKey,
        show: change.show ?? show,
      }),
    );
  }

  /** The next page of one stage, after the cards it shows; the board keeps its filter. */
  function loadMore(stageId: string, cursor: string) {
    setLoadingStage(stageId);
    more.load(
      () =>
        listBoardStageLeads({
          ...(entityId === undefined ? {} : { entityId }),
          pipelineKey,
          states,
          stageId,
          cursor,
        }),
      (page) => {
        setBoard((b) => appendStagePage(b, page));
      },
    );
  }

  function changed(result: OpportunityDto, ownerName?: string) {
    setBoard((b) => applyChange(b, result, states, ownerName));
  }

  function open(kind: LeadQuestion, lead: BoardLeadDto) {
    setDropped(undefined);
    setUnsold(0);
    setDialog({ kind, lead });
  }

  function close() {
    setDialog(undefined);
  }

  function drop(stage: PipelineStageDto) {
    const lead = board.items.find((l) => l.id === dragging);
    setDragging(undefined);
    setOver(undefined);
    if (lead === undefined || move.pending) return;
    const decision = moveDecision(lead, stage);
    if (decision === 'win' || decision === 'lose') {
      open(decision, lead);
      return;
    }
    if (decision === 'none') return;
    if (decision === 'unsold') {
      setDropped(undefined);
      setUnsold((times) => times + 1);
      return;
    }
    setUnsold(0);
    setDropped(lead);
    move.run(
      {
        entityId: lead.entityId,
        opportunityId: lead.id,
        stageId: stage.id,
        seen: { stageId: lead.stageId },
      },
      (result) => {
        changed(result);
        toast.success(t('moveDialog.done', { name: lead.customerName, stage: stage.name }));
      },
      {
        // A colleague moved it on: its card goes where the lead is, to be dragged from there.
        onFailed: ({ asRead }) => {
          const stageId = asRead?.now.stageId;
          if (typeof stageId !== 'string') return;
          setBoard((b) =>
            applyChange(b, { ...lead, stageId, updatedAt: asRead?.at ?? lead.updatedAt }, states),
          );
        },
      },
    );
  }

  function dropZone(
    stage: PipelineStageDto,
  ): Pick<ComponentProps<'section'>, 'onDragOver' | 'onDragLeave' | 'onDrop'> {
    if (!can.write) return {};
    return {
      onDragOver: (e: DragEvent<HTMLElement>) => {
        if (dragging === undefined) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setOver(stage.id);
      },
      onDragLeave: (e: DragEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(undefined);
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        drop(stage);
      },
    };
  }

  const done = (message: string) => (result: OpportunityDto, ownerName?: string) => {
    changed(result, ownerName);
    close();
    toast.success(message);
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div
        role="group"
        aria-label={t('filters')}
        className="grid gap-3 sm:grid-cols-2 md:flex md:flex-wrap md:items-end"
      >
        {companies.length > 1 ? (
          <Field id="board-company" label={t('company')} className="md:w-56">
            <Select
              value={entityId === undefined ? '' : String(entityId)}
              onChange={(e) => {
                go({ entityId: Number(e.target.value) });
              }}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field id="board-pipeline" label={t('pipeline')} className="md:w-56">
          <Select
            value={pipelineKey}
            onChange={(e) => {
              go({ pipelineKey: e.target.value });
            }}
          >
            {pipelines.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="board-show" label={t('show')} className="md:w-56">
          <Select
            value={show}
            onChange={(e) => {
              go({ show: e.target.value as BoardShow });
            }}
          >
            {BOARD_SHOW.map((s) => (
              <option key={s} value={s}>
                {t(`showOption.${s}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="board-stage" label={t('stage')} className="md:hidden">
          <Select
            value={phoneStage ?? ''}
            onChange={(e) => {
              setPhoneStage(e.target.value);
            }}
          >
            {columns.map((c) => (
              <option key={c.stage.id} value={c.stage.id}>
                {t('stageOption', {
                  stage: c.stage.name,
                  count: c.count,
                  shown: formatCount(c.count),
                })}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {dropped === undefined || move.failure === undefined ? null : move.failure.asRead ===
        undefined ? (
        <FailureMessage failure={move.failure} />
      ) : move.pending ? null : (
        <MovedMeanwhile
          name={dropped.customerName}
          stageId={dropped.stageId}
          stageNames={stageNames}
          failure={move.failure}
        />
      )}
      {unsold === 0 ? null : (
        <FailureMessage failure={{ error: 'win_needs_order', attempt: unsold }} />
      )}
      <FailureMessage failure={more.failure} />
      <p role="status" className="sr-only">
        {move.pending ? t('moving') : ''}
      </p>

      <div
        ref={(el) => {
          boardRegion.ref('board')(el);
          boardBox(el);
        }}
        // A board that scrolls sideways takes focus, so the keyboard can scroll it (WCAG 2.1.1);
        // on a phone, where the stages stack, it is focused only by the screen itself.
        role="region"
        aria-label={t('stages')}
        tabIndex={boardScrolls ? 0 : -1}
        className="focus-visible:outline-focus flex items-start gap-3 overflow-x-auto rounded-md pb-2 focus-visible:outline-2 focus-visible:outline-offset-2 max-md:block max-md:overflow-visible"
        aria-busy={move.pending}
      >
        {columns.map((column) => (
          <Column
            key={column.stage.id}
            column={column}
            cursor={stageCursor(board, column.stage.id)}
            loading={more.pending && loadingStage === column.stage.id}
            onLoadMore={loadMore}
            hiddenOnPhone={column.stage.id !== phoneStage}
            over={over === column.stage.id}
            dropZone={dropZone(column.stage)}
            sectionRef={columnSections.ref(column.stage.id)}
          >
            {column.cards.map((lead) => (
              <Card
                key={lead.id}
                lead={lead}
                showState={show !== 'open'}
                now={now}
                draggable={can.write && lead.state === 'open' && !move.pending}
                onDragStart={() => {
                  setDragging(lead.id);
                }}
                onDragEnd={() => {
                  setDragging(undefined);
                  setOver(undefined);
                }}
                menu={
                  <CardMenu
                    lead={lead}
                    can={can}
                    label={common('rowActions', { name: lead.customerName })}
                    focusTargets={actionButtons}
                    onOpen={(kind) => {
                      open(kind, lead);
                    }}
                    onDetails={() => {
                      setDetails(lead);
                    }}
                  />
                }
              />
            ))}
          </Column>
        ))}
      </div>

      {details === undefined ? null : (
        <QualificationDialog
          entityId={details.entityId}
          opportunityId={details.id}
          name={details.customerName}
          canWrite={can.write}
          closeLabel={common('close')}
          returnFocusTo={returnFocusTo(details)}
          onClose={() => {
            setDetails(undefined);
          }}
        />
      )}
      {dialog === undefined ? null : (
        <LeadQuestionDialog
          question={dialog.kind}
          lead={{
            ...dialog.lead,
            opportunityId: dialog.lead.id,
            owner:
              dialog.lead.ownerId === null
                ? null
                : { id: dialog.lead.ownerId, name: dialog.lead.ownerName },
          }}
          stages={stages}
          returnFocusTo={returnFocusTo(dialog.lead)}
          onCancel={close}
          onAnswered={(answer) => {
            // A card's menu sets no call back, whose answer is the only one without the lead.
            if (!('lead' in answer)) return;
            const { stageId } = answer.lead;
            const message = answered(
              answer,
              dialog.lead,
              stageNames.get(stageId) ?? '',
              formatDateTime,
            );
            done(message)(answer.lead, answer.question === 'give' ? answer.ownerName : undefined);
          }}
        />
      )}
    </div>
  );
}

/**
 * One stage: its colour bar, name and count, then its cards, and "Load more" while it holds more
 * than it shows; a drop target when the caller writes.
 */
function Column({
  column,
  cursor,
  loading,
  onLoadMore,
  hiddenOnPhone,
  over,
  dropZone,
  sectionRef,
  children,
}: {
  column: StageColumn;
  /** Where the stage continues, while it holds more cards than it shows. */
  cursor: string | undefined;
  loading: boolean;
  onLoadMore: (stageId: string, cursor: string) => void;
  hiddenOnPhone: boolean;
  over: boolean;
  dropZone: Pick<ComponentProps<'section'>, 'onDragOver' | 'onDragLeave' | 'onDrop'>;
  /** Files the column, so focus can go to its heading when a card has left it. */
  sectionRef: ComponentProps<'section'>['ref'];
  children: ReactNode;
}) {
  const t = useTranslations('leadBoard');
  const common = useTranslations('common');
  const { stage, count, cards } = column;
  const loadMore: BoardLoadMore | undefined =
    cursor === undefined
      ? undefined
      : {
          label: common('loadMore'),
          accessibleLabel: t('loadMoreIn', { stage: stage.name }),
          status: t('partial', {
            count,
            shown: formatCount(cards.length),
            total: formatCount(count),
          }),
          pending: loading,
          onLoadMore: () => {
            onLoadMore(stage.id, cursor);
          },
        };
  return (
    <BoardColumn
      title={stage.name}
      tone={stageTone(stage)}
      count={t('count', { count, shown: formatCount(count) })}
      emptyLabel={t('emptyColumn')}
      hiddenOnPhone={hiddenOnPhone}
      highlighted={over}
      loadMore={loadMore}
      ref={sectionRef}
      {...dropZone}
    >
      {cards.length === 0 ? null : children}
    </BoardColumn>
  );
}

/**
 * A lead card: customer, village, the size of its newest sizing and how long it has been in its
 * stage, age, owner and the SLA dot when a rule covers the lead.
 */
function Card({
  lead,
  showState,
  now,
  draggable,
  onDragStart,
  onDragEnd,
  menu,
}: {
  lead: BoardLeadDto;
  showState: boolean;
  now: Date;
  draggable: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  menu: ReactNode;
}) {
  const t = useTranslations('leadBoard');
  const leads = useTranslations('leads');
  const days = daysSince(lead.stateChangedAt, now);
  const inStage = daysSince(lead.stageSince, now);
  const size =
    lead.size === null
      ? null
      : lead.size.hp !== null
        ? t('size.hp', { hp: formatCount(lead.size.hp) })
        : lead.size.kwp !== null
          ? t('size.kwp', { kwp: formatCount(lead.size.kwp) })
          : null;
  const ageKey = lead.state === 'open' ? 'open' : lead.state === 'nurture' ? 'nurture' : 'closed';
  return (
    <BoardCard
      title={
        <Link
          href={customerHref(lead.accountId, lead.entityId)}
          className="hover:underline focus-visible:underline"
        >
          {lead.customerName}
        </Link>
      }
      subtitle={lead.village ?? t('villageUnknown')}
      detail={
        <>
          {size === null ? null : <>{size} · </>}
          <time dateTime={lead.stageSince}>
            {t('inStage', { count: inStage, shown: formatCount(inStage) })}
          </time>
        </>
      }
      menu={menu}
      badge={
        showState ? (
          <StatusBadge tone={STATE_TONE[lead.state]} className="self-start">
            {leads(`state.${lead.state}`)}
          </StatusBadge>
        ) : undefined
      }
      age={
        // Since when the lead is in this state, as a time for assistive technology.
        <time dateTime={lead.stateChangedAt}>
          {t(`age.${ageKey}`, { count: days, shown: formatCount(days) })}
        </time>
      }
      owner={lead.ownerName === null ? t('noOwner') : t('owner', { name: lead.ownerName })}
      ownerName={lead.ownerName ?? undefined}
      sla={lead.sla === null ? undefined : { tone: lead.sla, label: t(`sla.${lead.sla}`) }}
      dragId={draggable ? lead.id : undefined}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    />
  );
}

/** The card's menu: the moves that apply to the lead's status and the caller's permissions. */
function CardMenu({
  lead,
  can,
  label,
  focusTargets,
  onOpen,
  onDetails,
}: {
  lead: BoardLeadDto;
  can: { write: boolean; assign: boolean };
  label: string;
  /** Files the Actions button, so focus comes back to it when the dialog closes. */
  focusTargets: FocusTargets<string>;
  onOpen: (kind: LeadQuestion) => void;
  /** Opens the lead's qualification details, which anyone who sees the card may read. */
  onDetails: () => void;
}) {
  const t = useTranslations('leadBoard');
  const common = useTranslations('common');
  const qualification = useTranslations('qualification');
  const actions = cardActions(lead, can);
  const item = (menu: DropdownMenuParts, kind: LeadQuestion, text: string) => (
    <menu.DropdownMenuItem
      onSelect={() => {
        onOpen(kind);
      }}
    >
      {text}
    </menu.DropdownMenuItem>
  );
  return (
    // Not modal, so the dialog it opens takes focus cleanly when the menu closes.
    <DeferredMenu
      modal={false}
      failed={common('openFailed')}
      trigger={
        <Button
          ref={focusTargets.ref(lead.id)}
          variant="ghost"
          size="icon"
          aria-label={label}
          className="-mt-1 -mr-1 shrink-0"
        >
          <Ellipsis aria-hidden />
        </Button>
      }
    >
      {(menu) => (
        <>
          <menu.DropdownMenuItem onSelect={onDetails}>
            {qualification('show')}
          </menu.DropdownMenuItem>
          {actions.move ? item(menu, 'move', t('menuMove')) : null}
          {actions.assign ? item(menu, 'give', t('menuAssign')) : null}
          {actions.nurture ? item(menu, 'later', t('menuNurture')) : null}
          {actions.reopen ? item(menu, 'reopen', t('menuReopen')) : null}
          {actions.win || actions.lose ? <menu.DropdownMenuSeparator /> : null}
          {actions.win ? item(menu, 'win', t('menuWin')) : null}
          {actions.lose ? item(menu, 'lose', t('menuLost')) : null}
        </>
      )}
    </DeferredMenu>
  );
}

/** A column's heading, named by the column's `aria-labelledby`; it takes focus (`tabIndex -1`). */
function columnHeading(section: HTMLElement): HTMLElement | null {
  const id = section.getAttribute('aria-labelledby');
  return id === null ? null : document.getElementById(id);
}
