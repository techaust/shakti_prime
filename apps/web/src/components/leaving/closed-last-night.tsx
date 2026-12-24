'use client';

import type { NightClosedDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { GoodToKnowIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { nightClosedLines } from '../../screens/leaving';

const ReactivateQuestion = dynamic(() =>
  import('./reactivate-question').then((m) => m.ReactivateQuestion),
);

const ReinstateQuestion = dynamic(() =>
  import('./reinstate-question').then((m) => m.ReinstateQuestion),
);

/**
 * Whose sign-in the platform closed last night because they left, for the Executives and HR in the
 * morning (docs/03-roadmap-appendix/phase5.md §6.4), so that a slip is put right before the person
 * rings: HR puts them back on the staff list, and then an Executive opens their sign-in.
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
  const router = useRouter();
  const [asking, setAsking] = useState<NightClosedDto>();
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
  const canAct = (row: NightClosedDto) =>
    row.backOnStaff ? canOpen : canPutBack && row.employeeId !== null;
  return (
    <div ref={place} tabIndex={-1} className="outline-none">
      <Section title={t('heading')} note={t('note')}>
        <TodoList label={t('heading')}>
          {lines.map((row) => (
            <TodoItem
              key={`${row.userId}:${String(row.entityId)}`}
              icon={<GoodToKnowIcon />}
              title={row.name}
              detail={
                row.backOnStaff
                  ? t(canOpen ? 'returned' : 'returnedAsk')
                  : t('left', { company: companies[row.entityId] ?? '' })
              }
              action={
                canAct(row) ? (
                  <Button
                    variant="secondary"
                    aria-label={t(row.backOnStaff ? 'openLabel' : 'putBackLabel', {
                      name: row.name,
                    })}
                    onClick={(event) => {
                      opener.current = event.currentTarget;
                      setAsking(row);
                    }}
                  >
                    {t(row.backOnStaff ? 'open' : 'putBack')}
                  </Button>
                ) : undefined
              }
            />
          ))}
        </TodoList>
      </Section>
      {asking === undefined ? null : asking.backOnStaff || asking.employeeId === null ? (
        <ReactivateQuestion
          userId={asking.userId}
          name={asking.name}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onDone={done}
        />
      ) : (
        <ReinstateQuestion
          employeeId={asking.employeeId}
          name={asking.name}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onDone={done}
        />
      )}
    </div>
  );
}
