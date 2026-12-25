'use client';

import type { CustomerMergePreviewDto, DuplicatePairDto } from '@shakti/contracts';
import { Button, cn, toast } from '@shakti/ui';
import { tickClasses } from '@shakti/ui/checkbox';
import { Question } from '@shakti/ui/question';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  dismissDuplicate,
  mergeCustomers,
  mergeLeads,
  previewCustomerMerge,
} from '../../actions/duplicates';
import { customerHref } from '../../screens/customers';
import { addedFirst, movesNamed, openLeadOf, pairHref, PAIRS_HREF } from '../../screens/pairs';
import { SignalPlace } from '../calling/signal-place';
import { useFailureSentence } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { PageLayout } from '../shell/page-layout';
import { usePairFacts, useReasonWords } from './pair-words';

const listed = new Intl.ListFormat('en-IN');

/**
 * One pair that may be one record (docs/runs/phase7/vs-customers.md, point 14): the two side by
 * side, what differs on top, so that a person knows which one they keep. Join them and Not the
 * same each ask first and say what happens; the next pair opens after either answer. A pair that is
 * a manager's to join, or for someone who works for another company too, says so in the place of the
 * button, and one answered meanwhile says how.
 */
export function PairScreen({
  initial,
  companies,
  maySwitch,
}: {
  initial: DuplicatePairDto;
  companies: Readonly<Record<number, string>>;
  /** The reader works for more companies than they are looking at now. */
  maySwitch: boolean;
}) {
  const t = useTranslations('pairs');
  const common = useTranslations('common');
  const router = useRouter();
  const why = useReasonWords();
  const { pair, place, next, otherCompany } = initial;
  const facts = usePairFacts(companies)(initial);
  const customers = pair.kind === 'customer';
  const forced = openLeadOf(pair);
  const older = addedFirst(pair);
  const [chosen, setChosen] = useState<'first' | 'second'>(older);
  const keep = forced ?? chosen;
  const kept = pair[keep];
  const other = keep === 'first' ? pair.second : pair.first;
  const [asking, setAsking] = useState<'join' | 'apart'>();
  const join = useCommand(mergeCustomers);
  const joinLeads = useCommand(mergeLeads);
  const apart = useCommand(dismissDuplicate);
  const failure = useFailureSentence(
    asking === 'apart' ? apart.failure : (join.failure ?? joinLeads.failure),
  );

  // What moves, counted anew for each choice; the counts of the other choice are never shown.
  const counting = useQuery<CustomerMergePreviewDto>();
  const [counted, setCounted] = useState<{ kept: string; moved: CustomerMergePreviewDto }>();
  const { load } = counting;
  const { entityId } = pair;
  const open = pair.state === 'open';
  // Why these two are not this reader's to join, said in the place of the button.
  const elsewhere = maySwitch ? 'otherCompanySwitch' : 'otherCompany';
  const notYours = pair.mergeByManager ? 'byManager' : otherCompany ? elsewhere : undefined;
  const joins = notYours === undefined;
  // Whoever may not join them is asked nothing about which one to keep.
  const chooses = open && joins;
  useEffect(() => {
    if (!customers || !chooses) return;
    load(
      () =>
        previewCustomerMerge({
          entityId,
          keptAccountId: kept.accountId,
          mergedAccountId: other.accountId,
        }),
      (moved) => {
        setCounted({ kept: kept.accountId, moved });
      },
    );
  }, [load, customers, chooses, entityId, kept.accountId, other.accountId]);
  const moved = counted?.kept === kept.accountId ? movesNamed(counted.moved) : undefined;
  const moves =
    moved === undefined
      ? counting.failure === undefined
        ? t('counting')
        : t('movesNothing')
      : moved.length === 0
        ? t('movesNothing')
        : t('moves', {
            list: listed.format(moved.map(({ key, count }) => t(`count.${key}`, { count }))),
          });

  function answered(words: string) {
    setAsking(undefined);
    toast.success(next === null ? `${words} ${t('done')}` : words);
    router.push(next === null ? PAIRS_HREF : pairHref(next.entityId, next.candidateId));
    router.refresh();
  }

  function confirm() {
    if (asking === 'apart') {
      apart.run({ entityId, candidateId: pair.id }, () => {
        answered(t('apart'));
      });
    } else if (customers) {
      join.run(
        {
          entityId,
          keptAccountId: kept.accountId,
          mergedAccountId: other.accountId,
          candidateId: pair.id,
        },
        () => {
          answered(t('joined'));
        },
      );
    } else {
      joinLeads.run(
        {
          entityId,
          keptOpportunityId: kept.opportunityId,
          mergedOpportunityId: other.opportunityId,
          candidateId: pair.id,
        },
        () => {
          answered(t('joinedLeads'));
        },
      );
    }
  }

  const sides = ['first', 'second'] as const;
  const title = t(customers ? 'titleCustomer' : 'titleLead');
  return (
    <PageLayout
      width="detail"
      back={{ href: PAIRS_HREF, label: t('back') }}
      title={title}
      description={[
        place === null ? '' : t('place', { number: place.number, total: place.of }),
        why(pair),
      ]
        .filter((part) => part !== '')
        .join(' ')}
      {...(open
        ? {
            ...(!joins
              ? {}
              : {
                  primary: (
                    <Button
                      onClick={() => {
                        setAsking('join');
                      }}
                    >
                      {t('join')}
                    </Button>
                  ),
                }),
            secondary: (
              <Button
                variant="secondary"
                onClick={() => {
                  setAsking('apart');
                }}
              >
                {t('notSame')}
              </Button>
            ),
          }
        : next === null
          ? {}
          : {
              primary: (
                <Button asChild>
                  <Link href={pairHref(next.entityId, next.candidateId)}>{t('next')}</Link>
                </Button>
              ),
            })}
      tabs={<></>}
    >
      <SignalPlace>
        {open ? null : (
          <WaitBand
            tone="others"
            title={t(pair.state === 'merged' ? 'answered.merged' : 'answered.dismissed')}
          />
        )}
        {open && notYours !== undefined ? <WaitBand tone="others" title={t(notYours)} /> : null}
        <table className="w-full max-w-form table-fixed border-collapse">
          <caption className="sr-only">{t('sidesCaption')}</caption>
          <colgroup>
            <col className="w-36 max-md:hidden" />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr className="align-top">
              <td className="text-text-subtle py-3 pr-3 max-md:hidden">
                {chooses ? t('keepLabel') : null}
              </td>
              {sides.map((which) => (
                <th
                  key={which}
                  scope="col"
                  className={cn(
                    'rounded-t-lg px-3 py-3 text-left font-normal',
                    which === keep && chooses && 'bg-accent-soft',
                  )}
                >
                  <Link
                    href={customerHref(pair[which].accountId, entityId)}
                    className="font-semibold break-words underline-offset-4 hover:underline max-md:-my-3 max-md:inline-block max-md:py-3"
                  >
                    {pair[which].accountName}
                  </Link>
                  <span className="text-text-muted text-body-dense block">
                    {t(which === older ? 'addedFirst' : 'addedLater')}
                  </span>
                  {chooses && forced === undefined ? (
                    <label className="max-md:min-h-control-phone mt-2 flex cursor-pointer items-center gap-2 font-medium">
                      <input
                        type="radio"
                        name="keep"
                        value={which}
                        checked={which === keep}
                        onChange={() => {
                          setChosen(which);
                        }}
                        className={tickClasses}
                      />
                      <span>
                        {t('keep')}
                        <span className="sr-only">: {pair[which].accountName}</span>
                      </span>
                    </label>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          {facts.map((fact) => {
            const same = fact.first === fact.second;
            const name = t(`row.${fact.key}`);
            return (
              <tbody key={fact.key}>
                {/* On a phone the name of a line stands over it, where it has the whole width. */}
                <tr className="md:hidden">
                  <th
                    scope="rowgroup"
                    colSpan={2}
                    className="text-text-muted text-body-dense px-3 pt-3 pb-1 text-left font-normal"
                  >
                    {name}
                  </th>
                </tr>
                <tr className="border-border border-b align-top">
                  <th
                    scope="row"
                    className="text-text-muted py-2.5 pr-3 text-left font-normal max-md:hidden"
                  >
                    {name}
                  </th>
                  {sides.map((which) => (
                    <td
                      key={which}
                      className={cn(
                        'px-3 py-2.5 break-words tabular-nums',
                        which === keep && chooses && 'bg-accent-soft',
                        same ? 'text-text-muted' : 'font-medium',
                      )}
                    >
                      {fact[which]}
                    </td>
                  ))}
                </tr>
              </tbody>
            );
          })}
        </table>
        {customers && chooses ? (
          <p className="text-text-muted max-w-form" aria-live="polite">
            {t('after', { name: kept.accountName, moves })}
          </p>
        ) : null}
        {open && forced !== undefined ? <p className="text-text-muted">{t('keepOpen')}</p> : null}
      </SignalPlace>
      <Question
        open={asking !== undefined}
        onOpenChange={(is) => {
          if (!is) setAsking(undefined);
        }}
        title={
          asking === 'apart'
            ? t(customers ? 'askApart' : 'askApartLeads')
            : t(customers ? 'askJoin' : 'askJoinLeads')
        }
        detail={
          asking === 'apart'
            ? t('apartDetail')
            : customers
              ? t('joinDetail', { name: kept.accountName, moves })
              : t('joinLeadsDetail', { lead: kept.pipelineName ?? '', name: kept.accountName })
        }
        confirmLabel={t(asking === 'apart' ? 'confirmApart' : 'confirmJoin')}
        keepLabel={t('cancel')}
        pending={apart.pending || join.pending || joinLeads.pending}
        error={failure}
        onConfirm={confirm}
        failed={common('openFailed')}
      />
    </PageLayout>
  );
}
