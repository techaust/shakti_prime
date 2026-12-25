'use client';

import type { EmployeeLeavingDto, PersonStandingDto } from '@shakti/contracts';
import { Button, DateInput, toast, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { deactivateEmployee, readLastDayVisits } from '../../actions/hr';
import { formatDate } from '../../screens/format';
import { standingLines, visitsSeen } from '../../screens/leaving';
import { useCommand } from '../screens/use-command';
import { useRefusal } from './use-act';
import { useFactsAsked } from './use-facts-asked';
import { VisitsAsked } from './visits-asked';

/** What the question before *Mark as left* knows of the person, read with their page. */
export interface LeavingFacts {
  /** How their sign-in stands; undefined where it could not be read. */
  leaving: EmployeeLeavingDto | undefined;
  /** Whether the platform closes it itself (`WORKSHOP_DEFAULTS.hr.signInAfterLeaving`). */
  closesItself: boolean;
  /** What stands in their name; undefined with no sign-in linked, or where it could not be read. */
  standing: PersonStandingDto | undefined;
  /** The reader plans visits, and so may give those of the person to somebody else. */
  plans: boolean;
}

/**
 * Marks a person as left (`hr.employee.deactivate`): their last day, and in plain words what it
 * does not do by itself. It says how long their sign-in goes on and who closes it, that nobody
 * would hear where no sign-in is linked or no other Executive works there, and what of the open
 * work is theirs (docs/03-roadmap-appendix/phase5.md §6.4). Drawn for one opening.
 */
export function LeftQuestion({
  employeeId,
  name,
  leftOn: already = null,
  facts: { leaving, closesItself, standing, plans },
  companies,
  returnFocusTo,
  linking = false,
  onLinkSignIn,
  onClose,
  onDone,
}: {
  employeeId: string;
  name: string;
  /** A last day already given that is not over yet, which this gives another. */
  leftOn?: string | null;
  facts: LeavingFacts;
  companies: Readonly<Record<number, string>>;
  returnFocusTo: ReturnFocusTo;
  /** Their details are being fetched. */
  linking?: boolean;
  /** Opens the person's details, where their sign-in is linked; it is given the button pressed. */
  onLinkSignIn: (button: HTMLButtonElement) => void;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('leaving.question');
  const lines = useTranslations('leaving.standing.line');
  const common = useTranslations('leaving');
  const { run, pending, failure } = useCommand(deactivateEmployee);
  const refusal = useRefusal(failure);
  const [leftOn, setLeftOn] = useState<string | undefined>(already ?? undefined);
  const after = useFactsAsked(
    readLastDayVisits,
    leftOn === undefined ? undefined : { id: employeeId, leftOn },
    failure,
  );
  const signIn = leaving?.signIn;
  const stands =
    standing === undefined
      ? { lines: [], unread: false }
      : // Their visits after the day chosen are named one by one.
        standingLines({ ...standing, visits: [] }, companies);
  return (
    <Question
      open
      serious
      onOpenChange={onClose}
      title={t(already === null ? 'title' : 'titleChange', { name })}
      detail={
        <>
          <span className="block">{t('until')}</span>
          <span className="mt-2 block">{t('after')}</span>
          <span className="mt-2 block">
            {signIn === undefined
              ? t('signInUnread')
              : signIn === 'open'
                ? t(closesItself ? 'signInClosesItself' : 'signInOpen')
                : t(signIn === 'none' ? 'signInNone' : 'signInClosed')}
          </span>
          {signIn === 'none' ? (
            <Button
              variant="link"
              className="mt-1"
              pending={linking}
              onClick={(event) => {
                onLinkSignIn(event.currentTarget);
              }}
            >
              {t('linkSignIn')}
            </Button>
          ) : null}
          {leaving?.signIn === 'open' && !leaving.someoneTold ? (
            <strong className="text-text mt-2 block">{t('nobodyTold')}</strong>
          ) : null}
          <VisitsAsked
            of="lastDay"
            visits={after.facts}
            coming={after.coming}
            unread={after.unread}
            plans={plans}
          />
          {stands.lines.length === 0 ? null : (
            <span className="mt-2 block">
              {t('standing')}
              {stands.lines.map((line) => (
                <span key={line.kind} className="block">
                  {t('standingLine', {
                    what: lines(line.kind, { count: line.count }),
                    where: line.where,
                  })}
                </span>
              ))}
            </span>
          )}
          {stands.unread ? <span className="mt-2 block">{t('standingUnread')}</span> : null}
        </>
      }
      confirmLabel={t(already === null ? 'submit' : 'submitChange')}
      keepLabel={common('cancel')}
      pending={pending}
      error={refusal}
      field={{
        label: t('leftOn'),
        helper: t('dateHelper'),
        control: (
          <DateInput
            {...(already === null ? {} : { defaultValue: already })}
            onValueChange={(iso) => {
              setLeftOn(iso);
            }}
          />
        ),
        problem: leftOn === undefined ? t('leftOnMissing') : undefined,
      }}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
      onConfirm={() => {
        run({ id: employeeId, leftOn, seen: visitsSeen(after.facts) }, () => {
          toast.success(t('saved', { name, date: formatDate(leftOn ?? '') }));
          onDone();
        });
      }}
    />
  );
}
