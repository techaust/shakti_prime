'use client';

import type {
  PlaybookCheckWait,
  PlaybookDirectiveDto,
  PlaybookPageDto,
  PlaybookPeopleDto,
  PlaybookReviewDto,
} from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { BackIcon, ICON_SIZE } from '@shakti/ui/icons';
import { ListBeside } from '@shakti/ui/list-beside';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import {
  approveDirective,
  listPlaybook,
  playbookCheckWait,
  recheckPlaybookReview,
  resolveConflict,
  retireDirective,
} from '../../actions/playbook';
import { isTypingTarget } from '../../screens/calling';
import { formatDate } from '../../screens/format';
import {
  approvable,
  playbookHref,
  playbookShortcut,
  rulesOf,
  stepDirective,
  type PlaybookLook,
} from '../../screens/playbook';
import { useEarly } from '../assistants/early';
import { firstInSight, FIRST_ROW, FirstOpen } from '../assistants/first-open';
import { useRowInSight } from '../assistants/row-in-sight';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import type { RuleWriter } from './new-rule';
import type { RuleAct } from './rule-pane';
import type { AskedOfRule, RuleAnswer } from './rule-question';

// The list comes first. The open rule, its questions and its form are fetched once it stands; the
// rest loads when it is first shown.
const loadRule = () => import('./rule-pane');
const RulePane = dynamic(() => loadRule().then((m) => m.RulePane));
const loadQuestion = () => import('./rule-question');
const RuleQuestion = dynamic(() => loadQuestion().then((m) => m.RuleQuestion));
const KeysFold = dynamic(() => import('../assistants/keys-fold').then((m) => m.KeysFold));
const NoticeBand = dynamic(() => import('@shakti/ui/notice-band').then((m) => m.NoticeBand));
const loadForm = () => import('./directive-form-dialog');
const DirectiveFormDialog = dynamic(() => loadForm().then((m) => m.DirectiveFormDialog));
const EARLY = [loadRule, loadQuestion, loadForm];

/** How often a rule waiting for its conflict check is read again. */
const RECHECK_MS = 3_000;

/** How long the screen reads a waiting rule again before it says why the check is waiting. */
const RECHECK_FOR_MS = 60_000;

/**
 * `/knowledge/playbook` (docs/03-roadmap-appendix/phase2.md §5.4): the rules of one state beside
 * the one that is open, which the address names. Approving, retiring and settling a clash each ask
 * once, since staff and the assistants follow the answer at once. J and K move through the list and A
 * asks whether to approve the rule that is open (WCAG 2.2, 2.1.4); none while a box or a question
 * has the keyboard.
 */
export function PlaybookScreen({
  look,
  page,
  review: opened,
  people,
  gone,
  ruleFailure,
  writer,
  canApprove,
  empty,
}: {
  look: PlaybookLook;
  page: PlaybookPageDto;
  /**
   * The rule the address names, as the server read it for this person; with none named, the first
   * of the list, which stands beside it only where there is room.
   */
  review?: PlaybookReviewDto | undefined;
  people?: PlaybookPeopleDto | undefined;
  /** The address names a rule this person cannot open. */
  gone: boolean;
  /** Why the rule the address names could not be read, when it was not refused. */
  ruleFailure?: CommandFailure | undefined;
  writer: RuleWriter;
  canApprove: boolean;
  /** What stands here when the list has no rule. */
  empty: ReactNode;
}) {
  const t = useTranslations('playbook');
  const common = useTranslations('common');
  const router = useRouter();

  // The pages read below the first, which the server reads again with each address.
  const [read, setRead] = useState(page);
  const [below, setBelow] = useState<PlaybookDirectiveDto[]>([]);
  const [cursor, setCursor] = useState(page.nextCursor);
  const [belowOf, setBelowOf] = useState(listed(look));
  if (read !== page) {
    setRead(page);
    if (belowOf !== listed(look) || below.length === 0) {
      setBelowOf(listed(look));
      setBelow([]);
      setCursor(page.nextCursor);
    }
  }
  const more = useQuery<PlaybookPageDto>();

  const [seen, setSeen] = useState(opened);
  const [review, setReview] = useState(opened);
  if (seen !== opened) {
    setSeen(opened);
    setReview(opened);
  }
  const rule = review?.directive;
  const named = look.rule !== undefined;
  useRowInSight(named ? rule?.id : undefined);
  const first = new Set(page.directives.map((d) => d.id));
  const rules = [...page.directives, ...below.filter((d) => !first.has(d.id))].map((d) =>
    // The open rule is read again while its check runs, and its row follows.
    d.id === rule?.id ? rule : d,
  );

  const [asked, setAsked] = useState<AskedOfRule>();
  const [editing, setEditing] = useState<PlaybookDirectiveDto>();
  const approve = useCommand(approveDirective, rule?.id);
  const retire = useCommand(retireDirective, rule?.id);
  const settle = useCommand(resolveConflict, rule?.id);
  const names = new Map(writer.companies.map((c) => [c.id, c.name]));

  // Why the check of a rule is still waiting, kept with the rule it was asked for.
  const [waited, setWaited] = useState<{ id: string; wait: PlaybookCheckWait }>();
  const { load: recheck } = useQuery<PlaybookReviewDto>();
  const checkingId = rule?.state === 'draft' && rule.checkedAt === null ? rule.id : undefined;
  useEffect(() => {
    if (checkingId === undefined) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - started >= RECHECK_FOR_MS) {
        window.clearInterval(timer);
        void playbookCheckWait().then((answer) => {
          setWaited({ id: checkingId, wait: answer.ok ? answer.data : 'running' });
        });
        return;
      }
      recheck(
        () => recheckPlaybookReview({ directiveId: checkingId }),
        (found) => {
          setReview((shown) => (shown?.directive.id === found.directive.id ? found : shown));
        },
      );
    }, RECHECK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [checkingId, recheck]);

  const hrefOf = (id?: string) => playbookHref({ ...look, state: look.state ?? 'draft', rule: id });
  const entityOf = (d: PlaybookDirectiveDto) => d.entityId ?? writer.companies[0]?.id ?? 0;

  /** A rule that has left this list: back to the others, the list read again. */
  function moved(id: string, said: string) {
    setAsked(undefined);
    setBelow((all) => all.filter((d) => d.id !== id));
    toast(said);
    router.replace(hrefOf(), { scroll: false });
    router.refresh();
  }

  function act(what: RuleAct) {
    if (rule === undefined) return;
    if (what.kind === 'edit') setEditing(rule);
    else setAsked({ ...what, rule });
  }

  /** What was asked, answered: one command, which the question waits for. */
  function answer(about: PlaybookDirectiveDto, given: RuleAnswer) {
    const ref = { entityId: entityOf(about), directiveId: about.id };
    if (given.kind === 'approve') {
      approve.run({ ...ref, seen: given.seen }, () => {
        moved(about.id, t('approve.done'));
      });
    } else if (given.kind === 'retire') {
      retire.run({ ...ref, reason: given.reason, seen: given.seen }, () => {
        moved(about.id, t('retire.done'));
      });
    } else {
      const { checkId, resolution, note, seen: read } = given;
      settle.run({ entityId: ref.entityId, checkId, resolution, note, seen: read }, () => {
        setAsked(undefined);
        toast(t(resolution === 'not_a_conflict' ? 'bothHold.done' : 'retireOther.done'));
        router.refresh();
      });
    }
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isTypingTarget(event.target)) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null) {
      return;
    }
    const shortcut = playbookShortcut(event);
    if (shortcut === undefined) return;
    event.preventDefault();
    // A rule nobody chose is open only where it is in sight.
    const inSight = named || firstInSight(document);
    if (shortcut === 'approve') {
      if (inSight && canApprove && review !== undefined && approvable(review))
        act({ kind: 'approve' });
      return;
    }
    const next = stepDirective(rules, inSight ? rule?.id : undefined, shortcut === 'next' ? 1 : -1);
    if (next !== undefined && next !== look.rule) router.push(hrefOf(next), { scroll: false });
  });
  useEarly(EARLY);
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  if (rules.length === 0 && rule === undefined && !gone && ruleFailure === undefined) return empty;

  const state = look.state ?? 'draft';
  const pane =
    review === undefined
      ? null
      : {
          id: review.directive.id,
          label: review.directive.title,
          body: (
            <RulePane
              review={review}
              people={people}
              companyName={
                review.directive.entityId === null
                  ? undefined
                  : names.get(review.directive.entityId)
              }
              checkWait={waited?.id === checkingId ? waited?.wait : undefined}
              canApprove={canApprove}
              failure={
                asked === undefined ? (
                  <FailureMessage failure={approve.failure ?? retire.failure ?? settle.failure} />
                ) : null
              }
              onAct={act}
            />
          ),
        };
  return (
    <div
      className="flex min-w-0 flex-col gap-4"
      data-beside-open={named && rule !== undefined ? '' : undefined}
    >
      {gone ? <NoticeBand tone="plain" title={t('review.gone')} /> : null}
      <FailureMessage failure={ruleFailure} />
      <ListBeside
        listLabel={t(`list.${state}`)}
        list={
          rules.length === 0 ? (
            empty
          ) : (
            <div className={`flex min-w-0 flex-col gap-3 ${FIRST_ROW}`}>
              <BesideRows label={t(`list.${state}`)}>
                {rules.map((d) => (
                  <BesideRow key={d.id} id={d.id} chosen={named && d.id === rule?.id}>
                    <Link
                      href={hrefOf(d.id)}
                      scroll={false}
                      data-first={!named && d.id === rule?.id ? '' : undefined}
                    >
                      <span className="flex min-w-0 flex-wrap items-baseline gap-x-3">
                        <span className="min-w-0 flex-[1_1_7rem] font-medium break-words">
                          {d.title}
                        </span>
                        <time
                          dateTime={d.createdAt}
                          className="text-text-muted text-caption shrink-0 tabular-nums"
                        >
                          {formatDate(d.createdAt)}
                        </time>
                      </span>
                      <span className="text-text-muted text-body-dense">
                        {d.state === 'draft'
                          ? t(
                              d.checkedAt === null
                                ? 'list.checking'
                                : d.conflictsWith.length > 0
                                  ? 'list.clash'
                                  : 'list.ready',
                            )
                          : d.entityId === null
                            ? t('list.everyCompany')
                            : (names.get(d.entityId) ?? t('list.everyCompany'))}
                      </span>
                    </Link>
                  </BesideRow>
                ))}
              </BesideRows>
              <FailureMessage failure={more.failure} />
              {cursor === null ? null : (
                <Button
                  variant="secondary"
                  className="self-start"
                  pending={more.pending}
                  onClick={() => {
                    more.load(
                      () => listPlaybook({ ...rulesOf(look), cursor }),
                      (next) => {
                        setBelow((all) => [...all, ...next.directives]);
                        setCursor(next.nextCursor);
                      },
                    );
                  }}
                >
                  {common('loadMore')}
                </Button>
              )}
            </div>
          )
        }
        chosen={named ? pane : null}
        back={
          <Link href={hrefOf()} scroll={false}>
            <BackIcon aria-hidden className={ICON_SIZE.inline} />
            {t('review.back')}
          </Link>
        }
        nothing={
          pane === null ? (
            <p className="text-text-muted py-2">{t('review.nothingChosen')}</p>
          ) : (
            <FirstOpen label={pane.label}>{pane.body}</FirstOpen>
          )
        }
      />
      {rules.length < 2 ? null : (
        <KeysFold
          title={t('keys.heading')}
          keys={[
            { says: t('keys.next'), keys: ['J'] },
            { says: t('keys.previous'), keys: ['K'] },
            ...(canApprove ? [{ says: t('keys.toApprove'), keys: ['A'] }] : []),
          ]}
        />
      )}
      {asked === undefined ? null : (
        <RuleQuestion
          asked={asked}
          pending={approve.pending || retire.pending || settle.pending}
          failure={
            { approve: approve.failure, retire: retire.failure, settle: settle.failure }[asked.kind]
          }
          onAnswer={(given) => {
            answer(asked.rule, given);
          }}
          onClose={() => {
            setAsked(undefined);
            // A colleague worded it anew: the page shows the rule as it is now.
            const refused = approve.failure ?? retire.failure ?? settle.failure;
            if (refused?.asRead !== undefined) router.refresh();
          }}
        />
      )}
      {editing === undefined ? null : (
        <DirectiveFormDialog
          directive={editing}
          {...writer}
          onClose={() => {
            setEditing(undefined);
          }}
          onSaved={() => {
            setEditing(undefined);
            toast(t('form.done'));
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** Which list a look reads, to know whether the pages below the first still belong to it. */
const listed = (look: PlaybookLook): string => JSON.stringify(rulesOf(look));
