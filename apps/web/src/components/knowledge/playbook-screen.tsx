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
import { Question, type QuestionProps } from '@shakti/ui/question';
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
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import type { RuleWriter } from './new-rule';
import type { RuleAct } from './rule-pane';

// The list comes first. The open rule is fetched once it stands, before one is chosen; the rest
// loads when it is first shown.
const loadRule = () => import('./rule-pane');
const RulePane = dynamic(() => loadRule().then((m) => m.RulePane));
const KeysFold = dynamic(() => import('../assistants/keys-fold').then((m) => m.KeysFold));
const NoticeBand = dynamic(() => import('@shakti/ui/notice-band').then((m) => m.NoticeBand));
const DirectiveFormDialog = dynamic(() =>
  import('./directive-form-dialog').then((m) => m.DirectiveFormDialog),
);

/** How often a rule waiting for its conflict check is read again. */
const RECHECK_MS = 3_000;

/** How long the screen reads a waiting rule again before it says why the check is waiting. */
const RECHECK_FOR_MS = 60_000;

/** The most letters a reason holds (`PlaybookNoteSchema`). */
const NOTE_MAX = 300;

/** What is being asked, about the rule it was asked for. */
type Asked = Exclude<RuleAct, { kind: 'edit' }> & { rule: PlaybookDirectiveDto };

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
  writer,
  canApprove,
  empty,
}: {
  look: PlaybookLook;
  page: PlaybookPageDto;
  /** The rule the address names, as the server read it for this person. */
  review?: PlaybookReviewDto | undefined;
  people?: PlaybookPeopleDto | undefined;
  /** The address names a rule this person cannot open. */
  gone: boolean;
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
  const first = new Set(page.directives.map((d) => d.id));
  const rules = [...page.directives, ...below.filter((d) => !first.has(d.id))].map((d) =>
    // The open rule is read again while its check runs, and its row follows.
    d.id === rule?.id ? rule : d,
  );

  const [asked, setAsked] = useState<Asked>();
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

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isTypingTarget(event.target)) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null) {
      return;
    }
    const shortcut = playbookShortcut(event);
    if (shortcut === undefined) return;
    event.preventDefault();
    if (shortcut === 'approve') {
      if (canApprove && review !== undefined && approvable(review)) act({ kind: 'approve' });
      return;
    }
    const next = stepDirective(rules, rule?.id, shortcut === 'next' ? 1 : -1);
    if (next !== undefined && next !== rule?.id) router.push(hrefOf(next), { scroll: false });
  });
  useEffect(() => {
    // One that fails is tried again when a rule is opened.
    void loadRule().catch(() => undefined);
  }, []);
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  if (rules.length === 0 && rule === undefined && !gone) return empty;

  const state = look.state ?? 'draft';
  return (
    <div
      className="flex min-w-0 flex-col gap-4"
      data-beside-open={rule === undefined ? undefined : ''}
    >
      {gone ? <NoticeBand tone="plain" title={t('review.gone')} /> : null}
      <ListBeside
        listLabel={t(`list.${state}`)}
        list={
          rules.length === 0 ? (
            empty
          ) : (
            <div className="flex min-w-0 flex-col gap-3">
              <BesideRows label={t(`list.${state}`)}>
                {rules.map((d) => (
                  <BesideRow key={d.id} id={d.id} chosen={d.id === rule?.id}>
                    <Link href={hrefOf(d.id)} scroll={false}>
                      <span className="flex min-w-0 items-baseline justify-between gap-3">
                        <span className="min-w-0 font-medium break-words">{d.title}</span>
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
        chosen={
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
                        <FailureMessage
                          failure={approve.failure ?? retire.failure ?? settle.failure}
                        />
                      ) : null
                    }
                    onAct={act}
                  />
                ),
              }
        }
        back={
          <Link href={hrefOf()} scroll={false}>
            <BackIcon aria-hidden className={ICON_SIZE.inline} />
            {t('review.back')}
          </Link>
        }
        nothing={<p className="text-text-muted py-2">{t('review.nothingChosen')}</p>}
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
      {asked === undefined ? null : <Question {...questionOf(asked)} />}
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

  function questionOf(what: Asked): QuestionProps {
    const base = {
      open: true,
      onOpenChange: (open: boolean) => {
        if (!open) setAsked(undefined);
      },
      failed: t('questionFailed'),
      // Opened from More, whose item has gone by then: the rule itself takes the focus.
      returnFocusTo: () => [
        [...document.querySelectorAll<HTMLElement>('section[aria-label]')].find(
          (section) => section.getAttribute('aria-label') === what.rule.title,
        ) ?? null,
      ],
    };
    const { rule: about } = what;
    const ref = { entityId: entityOf(about), directiveId: about.id };
    const why = (label: string, missingText: string) => ({
      label,
      required: true,
      maxLength: NOTE_MAX,
      missingText,
    });
    if (what.kind === 'approve') {
      return {
        ...base,
        title: t('approve.title'),
        detail: t('approve.detail', { title: about.title }),
        confirmLabel: t('approve.approveButton'),
        keepLabel: t('approve.notYet'),
        pending: approve.pending,
        error: refusal(approve.failure),
        onConfirm: () => {
          approve.run(ref, () => {
            moved(about.id, t('approve.done'));
          });
        },
      };
    }
    if (what.kind === 'retire') {
      const draft = about.state === 'draft';
      return {
        ...base,
        title: t('retire.title'),
        detail: t(draft ? 'retire.draftDetail' : 'retire.detail', { title: about.title }),
        confirmLabel: t('retire.openButton'),
        keepLabel: t('retire.keepIt'),
        serious: true,
        reason: why(t(draft ? 'retire.whyDraft' : 'retire.why'), t('retire.whyMissing')),
        pending: retire.pending,
        error: refusal(retire.failure),
        onConfirm: (reason) => {
          retire.run({ ...ref, reason }, () => {
            moved(about.id, t('retire.done'));
          });
        },
      };
    }
    const both = what.resolution === 'not_a_conflict';
    return {
      ...base,
      title: t(both ? 'bothHold.title' : 'retireOther.title'),
      detail: t(both ? 'bothHold.detail' : 'retireOther.detail', { title: what.otherTitle }),
      confirmLabel: t(both ? 'bothHold.confirm' : 'retireOther.confirm'),
      keepLabel: t(both ? 'bothHold.keepIt' : 'retireOther.keepIt'),
      serious: !both,
      reason: why(
        t(both ? 'bothHold.why' : 'retireOther.why'),
        t(both ? 'bothHold.whyMissing' : 'retire.whyMissing'),
      ),
      pending: settle.pending,
      error: refusal(settle.failure),
      onConfirm: (note) => {
        settle.run(
          {
            entityId: ref.entityId,
            checkId: what.checkId,
            resolution: what.resolution,
            note,
          },
          () => {
            setAsked(undefined);
            toast(t(both ? 'bothHold.done' : 'retireOther.done'));
            router.refresh();
          },
        );
      },
    };
  }
}

/** Which list a look reads, to know whether the pages below the first still belong to it. */
const listed = (look: PlaybookLook): string => JSON.stringify(rulesOf(look));

const refusal = (failure: Parameters<typeof FailureMessage>[0]['failure']) =>
  failure === undefined ? undefined : <FailureMessage failure={failure} />;
