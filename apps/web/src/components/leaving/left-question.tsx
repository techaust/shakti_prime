'use client';

import type { EmployeeLeavingDto, PersonStandingDto } from '@shakti/contracts';
import { Button, DateInput, toast, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { deactivateEmployee } from '../../actions/hr';
import { formatDate } from '../../screens/format';
import { standingLines } from '../../screens/leaving';
import { useAct } from './use-act';

/** What the question before *Mark as left* knows of the person, read with their page. */
export interface LeavingFacts {
  /** How their sign-in stands; undefined where it could not be read. */
  leaving: EmployeeLeavingDto | undefined;
  /** Whether the platform closes it itself (`WORKSHOP_DEFAULTS.hr.signInAfterLeaving`). */
  closesItself: boolean;
  /** What stands in their name; undefined with no sign-in linked, or where it could not be read. */
  standing: PersonStandingDto | undefined;
}

/**
 * Marks a person as left (`hr.employee.deactivate`): their last day, and in plain words what it
 * does not do at once. It says how long their sign-in goes on and what closes it, that nobody
 * would hear where no sign-in is linked or no other Executive works there, and what of the open
 * work is theirs (docs/03-roadmap-appendix/phase5.md §6.4). Drawn for one opening.
 */
export function LeftQuestion({
  employeeId,
  name,
  leftOn: already = null,
  facts: { leaving, closesItself, standing },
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
  const { run, pending, refusal } = useAct(deactivateEmployee);
  const [leftOn, setLeftOn] = useState<string | undefined>(already ?? undefined);
  const signIn = leaving?.signIn;
  const stands =
    standing === undefined ? { lines: [], unread: false } : standingLines(standing, companies);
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
              ? t(closesItself ? 'signInUnreadClosesItself' : 'signInUnread')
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
            <strong className="text-text mt-2 block">
              {t(closesItself ? 'nobodyCloses' : 'nobodyTold')}
            </strong>
          ) : null}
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
        run({ id: employeeId, leftOn }, () => {
          toast.success(t('saved', { name, date: formatDate(leftOn ?? '') }));
          onDone();
        });
      }}
    />
  );
}
