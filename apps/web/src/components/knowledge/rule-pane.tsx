'use client';

import type {
  PlaybookCheckWait,
  PlaybookOtherDto,
  PlaybookPeopleDto,
  PlaybookResolution,
  PlaybookReviewDto,
} from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Fold } from '@shakti/ui/fold';
import { ChangeIcon, CloseIcon, DoneIcon, ICON_SIZE } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDate } from '../../screens/format';
import { fileHref } from '../../screens/knowledge';
import { approvable, openPairs } from '../../screens/playbook';
import { apart } from '../assistants/apart';
import { BesideHead, roomForBar } from '../assistants/beside-head';
import { PageMore } from '../shell/page-more';

/** What the rule's buttons ask for. */
export type RuleAct =
  | { kind: 'approve' }
  | { kind: 'edit' }
  | { kind: 'retire' }
  | {
      kind: 'settle';
      checkId: string;
      /** The approved rule it stands beside, as the page showed it. */
      other: PlaybookOtherDto;
      resolution: PlaybookResolution;
    };

/**
 * One rule of the Playbook beside the list: what it waits for at the top, the rule, the approved
 * rules it was compared with beside it, and where it comes from. A clash stands first, with the
 * two ways out of it for an Executive; anyone else reads who decides.
 */
export function RulePane({
  review,
  people,
  companyName,
  checkWait,
  canApprove,
  failure,
  onAct,
}: {
  review: PlaybookReviewDto;
  people: PlaybookPeopleDto | undefined;
  /** The name of the rule's company; undefined for every company. */
  companyName: string | undefined;
  /** Why the check is still waiting, once the screen has read it again for a minute. */
  checkWait: PlaybookCheckWait | undefined;
  canApprove: boolean;
  /** What the last press was refused for. */
  failure: ReactNode;
  onAct: (act: RuleAct) => void;
}) {
  const t = useTranslations('playbook');
  const d = review.directive;
  const draft = d.state === 'draft';
  const mayRetire = draft || (d.state === 'approved' && canApprove);
  const retire = () => {
    onAct({ kind: 'retire' });
  };
  return (
    <div className={`flex min-w-0 flex-col gap-6 ${mayRetire ? roomForBar : ''}`}>
      <BesideHead
        title={d.title}
        {...(draft
          ? {
              actions: (
                <>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      onAct({ kind: 'edit' });
                    }}
                  >
                    <ChangeIcon aria-hidden />
                    {t('edit.openButton')}
                  </Button>
                  {canApprove && approvable(review) ? (
                    <Button
                      onClick={() => {
                        onAct({ kind: 'approve' });
                      }}
                    >
                      {t('approve.approveButton')}
                    </Button>
                  ) : null}
                  <PageMore
                    label={t('review.more', { title: d.title })}
                    items={[
                      {
                        id: 'retire',
                        label: t('retire.openButton'),
                        icon: <CloseIcon aria-hidden />,
                        serious: true,
                        onSelect: retire,
                      },
                    ]}
                  />
                </>
              ),
            }
          : mayRetire
            ? {
                actions: (
                  <Button variant="secondary" onClick={retire}>
                    {t('retire.openButton')}
                  </Button>
                ),
              }
            : {})}
      />
      {failure}
      <Waits review={review} checkWait={checkWait} canApprove={canApprove} onAct={onAct} />
      <Section level={3} title={t('review.rule')}>
        <Words>{d.text}</Words>
      </Section>
      {draft ? <Beside review={review} /> : null}
      <Section level={3} title={t('review.about')}>
        <div className="max-w-md">
          <Facts items={useFactsOf(review, people, companyName)} />
        </div>
        {review.source === null ? null : (
          <Fold title={t('review.passage')}>
            <p className="break-words whitespace-pre-line">
              {review.source.text ?? t('review.passageGone')}
            </p>
          </Fold>
        )}
      </Section>
    </div>
  );
}

/** A rule's own words, as text. */
function Words({ children }: { children: string }) {
  return (
    <p className="bg-surface-2 max-w-form rounded-lg px-4 py-3 break-words whitespace-pre-line">
      {children}
    </p>
  );
}

/** What a draft waits for: its check, a clash to settle, or an Executive. */
function Waits({
  review,
  checkWait,
  canApprove,
  onAct,
}: {
  review: PlaybookReviewDto;
  checkWait: PlaybookCheckWait | undefined;
  canApprove: boolean;
  onAct: (act: RuleAct) => void;
}) {
  const t = useTranslations('playbook');
  const d = review.directive;
  if (d.state !== 'draft') return null;
  if (d.checkedAt === null) {
    return (
      <div role="status">
        {checkWait === undefined ? (
          <WaitBand
            tone="others"
            title={t('band.checking.title')}
            detail={t('band.checking.detail')}
          />
        ) : (
          <WaitBand
            tone="others"
            title={t('band.waiting.title')}
            detail={t(`band.waiting.${checkWait}`)}
          />
        )}
      </div>
    );
  }
  const waiting = openPairs(review);
  const [first] = waiting;
  if (first === undefined) {
    return canApprove ? null : (
      <WaitBand tone="others" title={t('band.ready')} who={t('band.executiveApproves')} />
    );
  }
  const { check, other } = first;
  const more = waiting.length - 1;
  const settle = (resolution: PlaybookResolution, words: string, beside: PlaybookOtherDto) => (
    <Button
      variant="secondary"
      onClick={() => {
        onAct({ kind: 'settle', checkId: check.id, other: beside, resolution });
      }}
    >
      {words}
    </Button>
  );
  return (
    <WaitBand
      tone={canApprove && other !== null ? 'you' : 'others'}
      title={t(
        check.label === 'conflict'
          ? 'band.conflict'
          : check.label === 'overlap'
            ? 'band.overlap'
            : 'band.unsure',
      )}
      detail={
        <>
          {other === null
            ? t('review.otherHidden')
            : t.rich('band.detail', { title: other.title, ...apart })}
          {more === 0 ? '' : ` ${t('band.others', { count: more })}`}
        </>
      }
      {...(other === null
        ? {}
        : canApprove
          ? {
              action: (
                <>
                  {settle('other_retired', t('retireOther.openButton'), other)}
                  {settle('not_a_conflict', t('bothHold.openButton'), other)}
                </>
              ),
            }
          : { who: t('band.executiveSettles') })}
    />
  );
}

/** The approved rules a draft was compared with, each with what the check said and how it ended. */
function Beside({ review }: { review: PlaybookReviewDto }) {
  const t = useTranslations('playbook.review');
  const kinds = useTranslations('playbook.type');
  const follows = useTranslations('playbook.audience');
  // Before the check has run, the band at the top says so.
  if (review.directive.checkedAt === null) return null;
  return (
    <Section level={3} title={t('beside')}>
      {review.pairs.length === 0 ? (
        <p className="flex items-center gap-2">
          <DoneIcon aria-hidden className={`${ICON_SIZE.inline} text-success shrink-0`} />
          {t('clear')}
        </p>
      ) : (
        <ul className="flex flex-col gap-5">
          {review.pairs.map(({ check, other }) => (
            <li key={check.id} className="flex min-w-0 flex-col gap-1.5">
              {other === null ? (
                <p className="text-text-muted">{t('otherHidden')}</p>
              ) : (
                <>
                  <p className="font-medium break-words">{other.title}</p>
                  <p className="text-text-muted text-body-dense">
                    {`${kinds(other.type)}. ${follows(other.audience)}`}
                  </p>
                  <Words>{other.text}</Words>
                </>
              )}
              <p className="text-text-muted break-words">
                {t(`label.${check.label ?? 'unsure'}`)}
                {check.reason === null ? '' : ` ${check.reason}`}
              </p>
              {check.resolution === null ? null : (
                <p className="text-text-muted break-words">
                  {t(`settled.${check.resolution}`, { note: check.resolutionNote ?? '' })}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** What is known about a rule, each line there only when it has something to say. */
function useFactsOf(
  { directive: d, source }: PlaybookReviewDto,
  people: PlaybookPeopleDto | undefined,
  companyName: string | undefined,
) {
  const t = useTranslations('playbook');
  const byOn = (name: string | null | undefined, on: string) =>
    // The names were not read: the day alone, never that nobody knows the person.
    people === undefined ? (
      <time dateTime={on}>{formatDate(on)}</time>
    ) : (
      t.rich('review.byOn', {
        name: name ?? t('review.someone'),
        date: () => <time dateTime={on}>{formatDate(on)}</time>,
      })
    );
  return [
    { id: 'for', label: t('review.for'), value: companyName ?? t('list.everyCompany') },
    { id: 'who', label: t('review.who'), value: t(`audience.${d.audience}`) },
    { id: 'kind', label: t('review.kind'), value: t(`type.${d.type}`) },
    {
      id: 'from',
      label: t('review.from'),
      value:
        source === null ? (
          t('review.notFromFile')
        ) : (
          <Link
            href={fileHref(
              source.knowledgeFileId,
              // A part that has gone is no place to open the file at.
              source.position === null || source.text === null ? undefined : source.position + 1,
            )}
            className="text-accent-text underline-offset-4 hover:underline"
          >
            {source.position === null || source.text === null
              ? source.title
              : t.rich('review.fromPart', {
                  title: source.title,
                  part: source.position + 1,
                  ...apart,
                })}
          </Link>
        ),
    },
    { id: 'by', label: t('review.writtenBy'), value: byOn(people?.writtenByName, d.createdAt) },
    ...(d.approvedAt === null
      ? []
      : [
          {
            id: 'approved',
            label: t('review.approvedBy'),
            value: byOn(people?.approvedByName, d.approvedAt),
          },
        ]),
    ...(d.retiredAt === null
      ? []
      : [
          {
            id: 'retired',
            label: t('review.retiredOn'),
            numeric: true,
            value: <time dateTime={d.retiredAt}>{formatDate(d.retiredAt)}</time>,
          },
          ...(d.retiredReason === null
            ? []
            : [{ id: 'why', label: t('review.why'), value: d.retiredReason }]),
        ]),
  ];
}
