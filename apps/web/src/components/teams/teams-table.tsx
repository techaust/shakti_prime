'use client';

import type { TeamRowDto } from '@shakti/contracts';
import type { FocusTargets } from '@shakti/ui';
import { MoreMenu } from '@shakti/ui/more-menu';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import type { PageCompany } from '../../screens/company-page';
import { WrappingBadge } from '../screens/wrapping-badge';

/** A company's teams in use: a name opens the team's people, and More renames or archives it. */
export function TeamsTable({
  company,
  teams,
  places,
  peoplePlace,
  onOpen,
}: {
  company: PageCompany;
  teams: readonly TeamRowDto[];
  /** Files each name and each More button, so that focus comes back to what opened a dialog. */
  places: FocusTargets<string>;
  peoplePlace: (teamId: string) => string;
  onOpen: (what: 'people' | 'rename' | 'archive', team: TeamRowDto) => void;
}) {
  const t = useTranslations('teams');
  const common = useTranslations('common');
  return (
    <PlainTable
      caption={t('captionOf', { company: company.name })}
      rows={teams}
      rowKey={(team) => team.id}
      columns={[
        {
          id: 'name',
          header: t('columns.name'),
          primary: true,
          cell: (team) => (
            <button
              ref={places.ref(peoplePlace(team.id))}
              type="button"
              aria-label={t('openPeople', { name: team.name })}
              className="max-md:min-h-control-phone max-w-full text-left font-semibold break-words underline-offset-4 hover:underline"
              onClick={() => {
                onOpen('people', team);
              }}
            >
              {team.name}
            </button>
          ),
        },
        { id: 'leads', header: t('columns.leads'), cell: (team) => <LedBy team={team} /> },
        {
          id: 'people',
          header: t('columns.people'),
          phoneLabel: null,
          cell: (team) => (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {t('peopleCount', { count: team.people })}
              {team.leadsLeft === 0 || team.leadsLeft === null ? null : (
                <WrappingBadge tone="warning">
                  {t('leadsLeft', { count: team.leadsLeft })}
                </WrappingBadge>
              )}
            </span>
          ),
        },
      ]}
      actions={{
        label: t('rowLabel'),
        cell: (team) => (
          <MoreMenu
            buttonRef={places.ref(team.id)}
            label={t('more', { name: team.name })}
            failed={common('openFailed')}
            items={[
              {
                id: 'rename',
                label: t('rename'),
                onSelect: () => {
                  onOpen('rename', team);
                },
              },
              {
                id: 'archive',
                label: t('archive'),
                serious: true,
                onSelect: () => {
                  onOpen('archive', team);
                },
              },
            ]}
          />
        ),
      }}
    />
  );
}

/** Who leads a team; one who never signed in is marked, since they lead nobody yet. */
function LedBy({ team }: { team: TeamRowDto }) {
  const t = useTranslations('teams');
  if (team.leads.length === 0) return <span className="text-text-muted">{t('noLead')}</span>;
  return team.leads
    .map((lead) => (lead.invited ? t('leadInvited', { name: lead.displayName }) : lead.displayName))
    .join(', ');
}
