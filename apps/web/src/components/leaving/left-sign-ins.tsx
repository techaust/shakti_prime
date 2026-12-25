'use client';

import type { LeftSignInDto, LeftSignInsDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { NeedsYouIcon } from '@shakti/ui/icons';
import { keepDates } from '@shakti/ui/keep-dates';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { formatDate } from '../../screens/format';
import { leftFacts, leftStep } from '../../screens/leaving';
import { personHref } from '../../screens/user-roles';
import { useDialogPart } from '../screens/use-dialog-part';

const loadSuspend = () => import('./suspend-question').then((m) => m.SuspendQuestion);

/**
 * Who left and can still sign in (docs/03-roadmap-appendix/phase5.md §6.4), at the top of Home and
 * of Team members for whoever manages people: *Suspend* one press away, *Change roles* for whoever
 * another company still has at work, and what to do first from one company alone. A person goes from
 * it once nothing of theirs opens, whatever closed it.
 */
export function LeftSignIns({
  left,
  companies,
}: {
  left: LeftSignInsDto;
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('leaving.signIns');
  const router = useRouter();
  const [asking, setAsking] = useState<LeftSignInDto>();
  const { Part: SuspendQuestion, pending, ask } = useDialogPart(loadSuspend);
  const [pressed, setPressed] = useState<string>();
  const opener = useRef<HTMLButtonElement | null>(null);
  const place = useRef<HTMLDivElement>(null);
  if (left.people.length === 0) return null;

  const action = (person: LeftSignInDto) => {
    switch (leftStep(person)) {
      case 'every_company':
        return undefined;
      case 'roles':
        return (
          <Button asChild variant="secondary">
            <Link
              href={personHref(person.userId)}
              aria-label={t('changeRolesLabel', { name: person.name })}
            >
              {t('changeRoles')}
            </Link>
          </Button>
        );
      case 'suspend':
        return (
          <Button
            variant="secondary"
            aria-label={t('suspendLabel', { name: person.name })}
            pending={pending && pressed === person.userId}
            onClick={({ currentTarget: button }) => {
              setPressed(person.userId);
              ask(button, () => {
                opener.current = button;
                setAsking(person);
              });
            }}
          >
            {t('suspend')}
          </Button>
        );
    }
  };
  const title = (person: LeftSignInDto) => {
    const { leftOn } = leftFacts(person, companies);
    if (person.takenOff) return t('takenOffTitle', { name: person.name });
    return leftOn === null
      ? t('titleNoDay', { name: person.name })
      : t('title', { name: person.name, date: formatDate(leftOn) });
  };
  const detail = (person: LeftSignInDto) => {
    const { leftOn, where } = leftFacts(person, companies);
    const step = leftStep(person);
    return [
      person.takenOff
        ? leftOn === null
          ? t('takenOffNoDay')
          : t('takenOff', { date: formatDate(leftOn) })
        : person.onStaffElsewhere
          ? t('elsewhere', { where })
          : t('hasRole', { where }),
      ...(step === 'every_company' ? [t('everyCompany')] : []),
    ].join(' ');
  };
  return (
    <div ref={place} tabIndex={-1} className="outline-none">
      <Section
        title={t('heading')}
        note={left.more ? t('more', { count: left.people.length }) : undefined}
      >
        <TodoList label={t('heading')}>
          {left.people.map((person) => (
            <TodoItem
              key={person.userId}
              icon={<NeedsYouIcon />}
              title={
                <Link
                  href={personHref(person.userId)}
                  // On a phone it can be pressed 44 px high, over one line or more.
                  className="max-md:min-h-control-phone underline-offset-4 hover:underline max-md:inline-block max-md:content-center"
                >
                  {keepDates(title(person))}
                </Link>
              }
              detail={detail(person)}
              action={action(person)}
            />
          ))}
        </TodoList>
      </Section>
      {asking === undefined || SuspendQuestion === undefined ? null : (
        <SuspendQuestion
          userId={asking.userId}
          name={asking.name}
          onStaffElsewhere={asking.onStaffElsewhere}
          // The button goes with its line once the person is suspended.
          returnFocusTo={() => [opener.current, place.current]}
          onClose={() => {
            setAsking(undefined);
          }}
          onDone={() => {
            opener.current = null;
            setAsking(undefined);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
