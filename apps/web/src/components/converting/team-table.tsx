import type { ConverterDto } from '@shakti/contracts';
import { EmptyState, StatusBadge } from '@shakti/ui';
import { LimitBar } from '@shakti/ui/limit-bar';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { converterHref } from '../../screens/converting-address';
import { formatCount } from '../../screens/format-count';
import { BADGE_WRAPS } from '../calling/badge-wraps';
import { NearTime } from '../calling/time-beside';

/** What waits for the converter, in one badge, and since when their oldest call back is due. */
function Behind({ person }: { person: ConverterDto }) {
  const t = useTranslations('converting.team');
  const urgent = person.late + person.held > 0;
  const parts = [
    person.late > 0 ? t('late', { count: person.late }) : undefined,
    person.held > 0 ? t('held', { count: person.held }) : undefined,
    person.unsized > 0 ? t('unsized', { count: person.unsized }) : undefined,
  ].filter((part) => part !== undefined);
  const away = person.presence === 'away';
  return (
    <span className="flex min-w-0 flex-col items-start gap-0.5">
      <span className="flex min-w-0 flex-wrap gap-1.5">
        {parts.length === 0 ? (
          away ? null : (
            <StatusBadge tone="success">{t('onTime')}</StatusBadge>
          )
        ) : (
          <StatusBadge tone={urgent ? 'danger' : 'warning'} className={BADGE_WRAPS}>
            {parts.join(', ')}
          </StatusBadge>
        )}
        {away ? <StatusBadge>{t('away')}</StatusBadge> : null}
      </span>
      {person.lateSince === null ? null : (
        <span className="text-text-muted text-body-dense">
          {t('dueSince')} <NearTime value={person.lateSince} />
        </span>
      )}
      {away ? <span className="text-text-muted text-body-dense">{t('awayNote')}</span> : null}
    </span>
  );
}

/** The leads the converter looks after, against the most they take where a limit is set (V4). */
function Holds({ person }: { person: ConverterDto }) {
  const t = useTranslations('converting.team');
  const held = formatCount(person.openLeads);
  if (person.maxOpen === null) return held;
  return (
    <LimitBar
      label={<span className="sr-only">{t('holds')}</span>}
      text={t('ofLimit', { held, limit: formatCount(person.maxOpen) })}
      value={person.openLeads}
      limit={person.maxOpen}
      overText={t('over', { count: person.openLeads - person.maxOpen })}
    />
  );
}

/**
 * The team as its lead opens Converting (docs/runs/phase7/vs-leads.md, point 7): each converter,
 * the most behind first, counted as their own list counts them. A press on a name opens it.
 */
export function ConvertersTable({
  people,
  companies,
  showCompany,
  inTeam,
}: {
  people: readonly ConverterDto[];
  companies: Record<number, string>;
  showCompany: boolean;
  /** Without a team a team lead sees nobody, which the empty screen says. */
  inTeam: boolean;
}) {
  const t = useTranslations('converting.team');
  const common = useTranslations('common');
  if (people.length === 0) {
    return inTeam ? (
      <EmptyState title={t('emptyTitle')} message={t('empty')} />
    ) : (
      <EmptyState message={common('notInTeam')} />
    );
  }
  return (
    <>
      <PlainTable
        caption={t('caption')}
        rows={people}
        rowKey={(person) => `${person.userId}-${String(person.entityId)}`}
        columns={[
          {
            id: 'converter',
            header: t('converter'),
            primary: true,
            cell: (person) => (
              <Link
                href={converterHref(person.userId, person.entityId)}
                className="max-md:min-h-control-phone inline-flex min-w-0 flex-col justify-center underline-offset-4 hover:underline"
              >
                <span className="font-medium">{person.name}</span>
                {showCompany ? (
                  <span className="text-text-muted text-body-dense">
                    {companies[person.entityId]}
                  </span>
                ) : null}
              </Link>
            ),
          },
          {
            id: 'behind',
            header: t('behind'),
            phonePlace: 'own',
            phoneLabel: null,
            cell: (person) => <Behind person={person} />,
          },
          {
            id: 'quotes',
            header: t('quotesEnding'),
            align: 'end',
            numeric: true,
            phonePlace: 'end',
            cell: (person) => formatCount(person.quotesEnding),
          },
          {
            id: 'holds',
            header: t('holds'),
            align: 'end',
            numeric: true,
            phonePlace: 'line',
            cell: (person) => <Holds person={person} />,
          },
        ]}
      />
      <p className="text-text-muted text-body-dense">{t('note')}</p>
    </>
  );
}
