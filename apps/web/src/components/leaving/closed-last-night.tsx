'use client';

import type { NightClosedDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { GoodToKnowIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { nightClosedLines } from '../../screens/leaving';
import { useDialogPart } from '../screens/use-dialog-part';

const loadReactivate = () => import('./reactivate-question').then((m) => m.ReactivateQuestion);

/**
 * Whose sign-in the platform closed at night because they left, for the Executives and HR for a week
 * (docs/03-roadmap-appendix/phase5.md §6.4), so that a slip is put right before the person rings: HR
 * puts them back on the staff list, on their own page, where their last day and the leave that does
 * not come back are read; then an Executive opens their sign-in. That reaches every company they work
 * in, so from fewer the line says to choose All companies, in the words of the list above it.
 */
export function ClosedLastNight({
  closed,
  companies,
  canPutBack,
  canOpen,
}: {
  closed: readonly NightClosedDto[];
  companies: Readonly<Record<number, string>>;
  /** `hr.employee.write`. */
  canPutBack: boolean;
  /** `admin.users.write`. */
  canOpen: boolean;
}) {
  const t = useTranslations('leaving.closed');
  const signIns = useTranslations('leaving.signIns');
  const router = useRouter();
  const [asking, setAsking] = useState<NightClosedDto>();
  const { Part: ReactivateQuestion, pending, ask } = useDialogPart(loadReactivate);
  const [pressed, setPressed] = useState<NightClosedDto>();
  const opener = useRef<HTMLButtonElement | null>(null);
  const place = useRef<HTMLDivElement>(null);
  const lines = nightClosedLines(closed);
  if (lines.length === 0) return null;
  const close = () => {
    setAsking(undefined);
  };
  const done = () => {
    opener.current = null;
    close();
    router.refresh();
  };
  const returnFocusTo = () => [opener.current, place.current];
  const action = (row: NightClosedDto) => {
    if (!row.backOnStaff) {
      return canPutBack && row.employeeId !== null ? (
        <Button asChild variant="secondary">
          <Link
            href={`/hr/people/${row.employeeId}` as Route}
            aria-label={t('putBackLabel', { name: row.name })}
          >
            {t('putBack')}
          </Link>
        </Button>
      ) : undefined;
    }
    return row.canChangeAccess ? (
      <Button
        variant="secondary"
        aria-label={t('openLabel', { name: row.name })}
        pending={pending && pressed === row}
        onClick={({ currentTarget: button }) => {
          setPressed(row);
          ask(button, () => {
            opener.current = button;
            setAsking(row);
          });
        }}
      >
        {t('open')}
      </Button>
    ) : undefined;
  };
  const detail = (row: NightClosedDto) => {
    if (row.backOnStaff) {
      if (!canOpen) return t('returnedAsk');
      return row.canChangeAccess ? t('returned') : `${t('returned')} ${signIns('everyCompany')}`;
    }
    return t(row.stillClosed ? 'left' : 'leftOpen', { company: companies[row.entityId] ?? '' });
  };
  return (
    <div ref={place} tabIndex={-1} className="outline-none">
      <Section title={t('heading')} note={t('note')}>
        <TodoList label={t('heading')}>
          {lines.map((row) => (
            <TodoItem
              key={`${row.userId}:${String(row.entityId)}`}
              icon={<GoodToKnowIcon />}
              title={row.name}
              detail={detail(row)}
              action={action(row)}
            />
          ))}
        </TodoList>
      </Section>
      {asking === undefined || ReactivateQuestion === undefined ? null : (
        <ReactivateQuestion
          userId={asking.userId}
          name={asking.name}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onDone={done}
        />
      )}
    </div>
  );
}
