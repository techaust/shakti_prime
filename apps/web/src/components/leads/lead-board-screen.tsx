'use client';

import type {
  BoardLeadDto,
  BoardStagePageDto,
  LeadBoardDto,
  ListBoardLeadsInput,
  OpportunityDto,
  PipelineStageDto,
} from '@shakti/contracts';
import {
  BoardCard,
  BoardColumn,
  Button,
  DeferredMenu,
  StatusBadge,
  toast,
  useFocusTargets,
  useScrolls,
  type BoardLoadMore,
  type DropdownMenuParts,
  type FocusTargets,
  type StatusTone,
} from '@shakti/ui';
import { CallIcon, MoreIcon } from '@shakti/ui/icons';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import {
  lazy,
  Suspense,
  useState,
  type ComponentProps,
  type DragEvent,
  type ReactNode,
} from 'react';
import { useLoadedAhead } from '../calling/loaded-ahead';
import { whenHere } from '../calling/when-here';
import { listBoardStageLeads, moveOpportunityStage } from '../../actions/crm';
import {
  appendStagePage,
  applyChange,
  boardColumns,
  cardActions,
  formatCount,
  moveDecision,
  stageCursor,
  stageTone,
  statesFor,
  type BoardColumn as StageColumn,
  type BoardShow,
  daysSince,
} from '../../screens/lead-board';
import { formatDateTime } from '../../screens/format';
import { leadPageHref } from '../../screens/lead-page';
import { FailureLater } from '../screens/failure-later';
import { useCommand, useQuery } from '../screens/use-command';
import { usePart } from '../screens/use-part';
import { useAnswerWords } from './answer-words';
import type { LeadQuestion } from './lead-questions';
import { useSizeWords } from './size-words';
import { WaitBadge } from './wait-badge';

/** The questions of a card's menu, fetched when one is first asked. */
const loadQuestions = () => import('./lead-questions').then((m) => m.LeadQuestionDialog);
// A lead's qualification details, loaded when a card's menu first opens them.
const loadDetails = () => import('./qualification-card').then((m) => m.QualificationDialog);

/** What a colleague moved between the page and a drop, fetched with the first such answer. */
const loadMoved = whenHere(() => import('./moved-meanwhile'));
/** Why a card did not move. `next/dynamic` would weigh more than what it brings. */
const MovedMeanwhile = lazy(() => loadMoved().then((m) => ({ default: m.MovedMeanwhile })));
const LOADED_AHEAD = [loadMoved];

const STATE_TONE: Record<BoardLeadDto['state'], StatusTone> = {
  open: 'accent',
  nurture: 'info',
  won: 'success',
  lost: 'neutral',
};

/**
 * The leads board (docs/08-design-system.md §6; docs/runs/phase7/vs-customers.md, point 10): one column
 * per stage with its count, and a card for each lead with its place, its size, what it waits for,
 * who has it and its Call, which opens the lead: no phone number is in the board, and a customer who
 * may not be called has no Call and the reason. A card moves by
 * dragging it to another column or through its menu, which also gives out, closes and opens a lead
 * again. Every change goes through the lead's commands; a refusal shows the sentence they answer.
 * Below `md` one column shows at a time, picked above it, and nothing speaks of dragging.
 */
export function LeadBoardScreen({
  initial,
  stages,
  pipelineKey,
  filters,
  show,
  companies,
  can,
}: {
  initial: LeadBoardDto;
  stages: PipelineStageDto[];
  pipelineKey: string;
  /** The search and the person the board was read with. */
  filters: Pick<ListBoardLeadsInput, 'ownerId' | 'q'>;
  show: BoardShow;
  /** The companies' names while several are viewed. */
  companies: Readonly<Record<number, string>> | undefined;
  can: { write: boolean; assign: boolean };
}) {
  const t = useTranslations('leadBoard');
  const common = useTranslations('common');
  const answered = useAnswerWords();
  const states = statesFor(show);
  useLoadedAhead(LOADED_AHEAD);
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
  const { Part: LeadQuestionDialog, ...questions } = usePart(loadQuestions);
  const { Part: QualificationDialog, ...qualification } = usePart(loadDetails);
  const [boardBox, boardScrolls] = useScrolls();
  const returnFocusTo = (lead: BoardLeadDto) => () => [
    actionButtons.get(lead.id),
    columnSections.get(lead.stageId).map(columnHeading),
    columnSections.get(phoneStage ?? '').map(columnHeading),
    boardRegion.get('board'),
  ];

  /** The next page of one stage, after the cards it shows; the board keeps its filter. */
  function loadMore(stageId: string, cursor: string) {
    setLoadingStage(stageId);
    more.load(
      () =>
        listBoardStageLeads({
          ...filters,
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
    // Asked from a card's menu, or by letting a card go on the board.
    questions.open(boardRegion.get('board'), () => {
      setDialog({ kind, lead });
    });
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
      <div className="md:hidden">
        <RadioField
          name="board-stage"
          legend={t('stage')}
          legendHidden
          look="chips"
          value={phoneStage}
          onValueChange={setPhoneStage}
          options={columns.map((c) => ({
            value: c.stage.id,
            label: `${c.stage.name} ${formatCount(c.count)}`,
          }))}
        />
      </div>

      {dropped === undefined || move.failure === undefined ? null : move.failure.asRead ===
        undefined ? (
        <FailureLater failure={move.failure} />
      ) : move.pending ? null : (
        <Suspense fallback={null}>
          {' '}
          <MovedMeanwhile
            name={dropped.customerName}
            stageId={dropped.stageId}
            stageNames={stageNames}
            failure={move.failure}
          />
        </Suspense>
      )}
      {unsold === 0 ? null : (
        <FailureLater failure={{ error: 'win_needs_order', attempt: unsold }} />
      )}
      <FailureLater failure={more.failure} />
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
                company={companies?.[lead.entityId]}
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
                      qualification.open(boardRegion.get('board'), () => {
                        setDetails(lead);
                      });
                    }}
                  />
                }
              />
            ))}
          </Column>
        ))}
      </div>

      {can.write ? <p className="text-text-muted max-md:hidden">{t('dragHint')}</p> : null}

      {details === undefined || QualificationDialog === undefined ? null : (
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
      {dialog === undefined || LeadQuestionDialog === undefined ? null : (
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
 * A lead card: who, where and what size, how long it has stood in its stage, what it waits for and
 * whose it is, with its Call; or why the customer may not be called.
 */
function Card({
  lead,
  showState,
  company,
  draggable,
  onDragStart,
  onDragEnd,
  menu,
}: {
  lead: BoardLeadDto;
  showState: boolean;
  company: string | undefined;
  draggable: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  menu: ReactNode;
}) {
  const t = useTranslations('leadBoard');
  const leads = useTranslations('leads');
  const list = useTranslations('leadsList');
  const size = useSizeWords();
  const [now] = useState(() => new Date());
  const days = daysSince(lead.stageSince, now);
  const href = leadPageHref(lead.entityId, lead.id);
  const place = [lead.village ?? t('villageUnknown'), size(lead.size), company]
    .filter((part) => part !== undefined)
    .join(', ');
  return (
    <BoardCard
      title={
        <Link
          href={href}
          className="hover:underline focus-visible:underline max-md:-my-3 max-md:inline-block max-md:py-3"
        >
          {lead.customerName}
        </Link>
      }
      subtitle={place}
      menu={
        <span className="-mt-1 -mr-1 flex shrink-0">
          {lead.mayCall && lead.callBlock === null ? (
            <Button asChild variant="ghost" size="icon">
              <Link href={href} aria-label={list('callName', { name: lead.customerName })}>
                <CallIcon aria-hidden />
              </Link>
            </Button>
          ) : null}
          {menu}
        </span>
      }
      badge={
        showState ? (
          <StatusBadge tone={STATE_TONE[lead.state]} className="self-start">
            {leads(`state.${lead.state}`)}
          </StatusBadge>
        ) : undefined
      }
      detail={
        <>
          <span suppressHydrationWarning>
            {t('inStage', { count: days, shown: formatCount(days) })}
          </span>
          {/* In the place of Call, as the list says it. */}
          {lead.mayCall && lead.callBlock !== null ? (
            <span className="block">{list(`cannotCall.${lead.callBlock}`)}</span>
          ) : null}
        </>
      }
      age={lead.waitsFor === null ? '' : <WaitBadge wait={lead.waitsFor} />}
      owner={
        lead.ownerName === null ? (
          <span className="text-danger font-medium">{list('nobody')}</span>
        ) : (
          <span className="sr-only">{t('owner', { name: lead.ownerName })}</span>
        )
      }
      ownerName={lead.ownerName ?? undefined}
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
        <Button ref={focusTargets.ref(lead.id)} variant="ghost" size="icon" aria-label={label}>
          <MoreIcon aria-hidden />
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
