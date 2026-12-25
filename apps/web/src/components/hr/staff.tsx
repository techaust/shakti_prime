import type { StaffMissing, StaffRowDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatDate } from '../../screens/format';
import { editPersonHref, personHref } from '../../screens/staff';
import { GiveLeave } from './give-leave';

interface StaffProps {
  rows: readonly StaffRowDto[];
  /** The companies' names, when the reader sees several. */
  companies: Readonly<Record<number, string>> | undefined;
  /** Today in India: whoever joins later is not at work yet. */
  today: string;
}

/** The person's name as the way to their page, with the place they check in at and the company. */
function personColumn(
  header: string,
  companies: StaffProps['companies'],
  /** The words for a last day still to come; none in the list of who left, which has its column. */
  leavesOn?: (date: string) => string,
): PlainTableColumn<StaffRowDto> {
  return {
    id: 'person',
    header,
    primary: true,
    cell: (r) => {
      const where = [r.office, companies?.[r.entityId]].filter(Boolean).join(', ');
      return (
        <>
          <Link href={personHref(r.id)} className="font-medium">
            {r.name}
          </Link>
          {where === '' ? null : (
            <span className="text-text-muted text-body-dense block font-normal">{where}</span>
          )}
          {r.leftOn === null || leavesOn === undefined ? null : (
            <span className="mt-1 block">
              <StatusBadge tone="warning">{leavesOn(formatDate(r.leftOn))}</StatusBadge>
            </span>
          )}
        </>
      );
    },
  };
}

const nothing = (words: string) => <span className="text-text-muted">{words}</span>;

/** Who works here: under whom, on which shift, and where they are today. */
export async function StaffHere({ rows, companies, today: now }: StaffProps) {
  const t = await getTranslations('staff');
  const later = (r: StaffRowDto) => r.joinedOn > now;
  return (
    <PlainTable
      caption={t('caption.here')}
      columns={[
        personColumn(t('person'), companies, (date) => t('leavesOn', { date })),
        {
          id: 'manager',
          header: t('worksUnder'),
          cell: (r) => r.managerName ?? nothing(t('noManager')),
        },
        { id: 'shift', header: t('shift'), cell: (r) => r.shiftName ?? nothing(t('noShift')) },
        // Only for a reader of attendance, and only of the people that covers; when somebody joins
        // is anyone's to read who reads the list.
        ...(rows.some((r) => r.today !== undefined || later(r))
          ? [
              {
                id: 'today',
                header: t('today'),
                phoneLabel: null,
                phonePlace: 'end' as const,
                cell: (r: StaffRowDto) => {
                  const { today } = r;
                  if (later(r)) return nothing(t('joinsOn', { date: formatDate(r.joinedOn) }));
                  return today === undefined ? null : today === 'late' || today === 'waiting' ? (
                    <StatusBadge tone="warning">{t(`presence.${today}`)}</StatusBadge>
                  ) : today === 'in' ? (
                    t('presence.in')
                  ) : (
                    nothing(t(`presence.${today}`))
                  );
                },
              },
            ]
          : []),
        {
          id: 'joined',
          header: t('joined'),
          numeric: true,
          cell: (r) => formatDate(r.joinedOn),
        },
      ]}
      rows={rows}
      rowKey={(r) => r.id}
    />
  );
}

/** Who has something missing, what that does, and the button that settles it. */
export async function StaffMissingList({ rows, companies }: StaffProps) {
  const t = await getTranslations('staff');
  return (
    <PlainTable
      caption={t('caption.missing')}
      columns={[
        personColumn(t('person'), companies, (date) => t('leavesOn', { date })),
        {
          id: 'what',
          header: t('what'),
          phoneLabel: null,
          cell: (r) => (
            <ul className="flex flex-col gap-2">
              {(r.missing ?? []).map((lack) => (
                <li key={lack}>
                  <StatusBadge tone="warning">{t(`missing.${lack}`)}</StatusBadge>
                  <span className="text-text-muted text-body-dense block">{t(`why.${lack}`)}</span>
                </li>
              ))}
            </ul>
          ),
        },
        {
          id: 'joined',
          header: t('joined'),
          hideOnPhone: true,
          numeric: true,
          cell: (r) => formatDate(r.joinedOn),
        },
      ]}
      rows={rows}
      rowKey={(r) => r.id}
      actions={{
        label: t('actions'),
        cell: (r) => {
          const [first] = r.missing ?? [];
          return first === undefined ? null : (
            <SettleMissing id={r.id} name={r.name} lack={first} />
          );
        },
      }}
    />
  );
}

/** The button that settles one thing a person's record lacks. */
export async function SettleMissing({
  id,
  name,
  lack,
}: {
  id: string;
  name: string;
  lack: StaffMissing;
}) {
  const t = await getTranslations('staff.settle');
  if (lack === 'leave') return <GiveLeave employeeId={id} name={name} />;
  return (
    <Button asChild size="sm" variant="secondary">
      <Link
        href={editPersonHref(id, lack)}
        aria-label={t(lack === 'shift' ? 'shiftLabel' : 'managerLabel', { name })}
      >
        {t(lack)}
      </Link>
    </Button>
  );
}

/** Who has left, and their last day. */
export async function StaffLeft({ rows, companies }: StaffProps) {
  const t = await getTranslations('staff');
  return (
    <PlainTable
      caption={t('caption.left')}
      columns={[
        personColumn(t('person'), companies),
        {
          id: 'joined',
          header: t('joined'),
          numeric: true,
          cell: (r) => formatDate(r.joinedOn),
        },
        {
          id: 'lastDay',
          header: t('lastDay'),
          numeric: true,
          cell: (r) => (r.leftOn === null ? null : formatDate(r.leftOn)),
        },
      ]}
      rows={rows}
      rowKey={(r) => r.id}
    />
  );
}
