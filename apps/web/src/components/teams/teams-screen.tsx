'use client';

import type { PersonWithoutTeamDto, TeamGap, TeamRowDto, TeamsScreenDto } from '@shakti/contracts';
import {
  Button,
  DataGrid,
  DeferredMenu,
  Dialog,
  DialogContent,
  EmptyState,
  Sheet,
  SheetContent,
  StatusBadge,
  toast,
  useFocusTargets,
  type DataGridColumn,
} from '@shakti/ui';
import { Ellipsis } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { loadTeams } from '../../actions/teams';
import { personHref } from '../../screens/user-roles';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { MoveLeadsForm, useMoveLeadsNotice } from '../users/user-dialogs';
import { ArchiveTeamForm, NewTeamForm, RenameTeamForm } from './team-dialogs';
import { TeamPeopleSheet } from './team-people-sheet';

/** The Add button's key among the places focus returns to; team ids are UUIDs. */
const ADD = 'add';

type Open =
  | { kind: 'add' }
  | { kind: 'rename' | 'archive' | 'people'; team: TeamRowDto }
  | { kind: 'moveLeads'; team: TeamRowDto; from: { id: string; displayName: string } };

/** Where focus goes back to after the people of a team: the button that opened them. */
const peoplePlace = (teamId: string) => `people:${teamId}`;

/**
 * Admin › Teams: the button that adds one; who should be in a team and is not, below the teams
 * while there is none to put them in; and the teams, each with its company, who leads it, how many
 * are in it and its state. The people of a team open in a sheet, each leading to their row in Team
 * members, where the team is changed, with the open leads that people who left it have left on it.
 * A change reads the page's data again.
 */
export function TeamsScreen({
  initial,
  companies,
  companyNames,
}: {
  initial: TeamsScreenDto;
  companies: readonly { id: number; name: string }[];
  companyNames: Record<number, string>;
}) {
  const t = useTranslations('teams');
  const common = useTranslations('common');
  const moveNotice = useMoveLeadsNotice();
  const [data, setData] = useState(initial);
  const [open, setOpen] = useState<Open | undefined>();
  const { load, failure } = useQuery<TeamsScreenDto>();
  const places = useFocusTargets<string>();

  const close = () => {
    setOpen(undefined);
  };
  // The menu of an archived team goes with its archive, so focus goes on to Add a team.
  const archived = useRef(false);
  const returnFocusTo = () => [
    open === undefined || open.kind === 'add' || archived.current
      ? []
      : places.get(
          open.kind === 'people' || open.kind === 'moveLeads'
            ? peoplePlace(open.team.id)
            : open.team.id,
        ),
    places.get(ADD),
  ];
  const changed = (message: string) => {
    close();
    toast.success(message);
    load(() => loadTeams(), setData);
  };

  const add = (
    <Button
      onClick={() => {
        setOpen({ kind: 'add' });
      }}
    >
      {t('add')}
    </Button>
  );

  const columns: DataGridColumn<TeamRowDto>[] = [
    { id: 'name', header: t('columns.name'), primary: true, cell: (row) => row.name },
    ...(companies.length > 1
      ? [
          {
            id: 'company',
            header: t('columns.company'),
            cell: (row: TeamRowDto) => companyNames[row.entityId] ?? '',
          },
        ]
      : []),
    {
      id: 'leads',
      header: t('columns.leads'),
      cell: (row) =>
        row.leads.length === 0 ? (
          <span className="text-text-muted">{t('noLead')}</span>
        ) : (
          row.leads
            .map((lead) =>
              lead.invited ? t('leadInvited', { name: lead.displayName }) : lead.displayName,
            )
            .join(', ')
        ),
    },
    {
      id: 'people',
      header: t('columns.people'),
      cell: (row) =>
        row.people === 0 && row.leadsLeft === 0 ? (
          <span className="text-text-muted">{t('peopleCount', { count: 0 })}</span>
        ) : (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Button
              ref={places.ref(peoplePlace(row.id))}
              variant="secondary"
              size="sm"
              aria-label={t('peopleLabel', { count: row.people, name: row.name })}
              onClick={() => {
                setOpen({ kind: 'people', team: row });
              }}
            >
              {t('peopleCount', { count: row.people })}
            </Button>
            {row.leadsLeft === 0 ? null : (
              <StatusBadge tone="warning">{t('leadsLeft', { count: row.leadsLeft })}</StatusBadge>
            )}
          </span>
        ),
    },
    {
      id: 'state',
      header: t('columns.state'),
      cell: (row) =>
        row.archivedAt === null ? (
          <StatusBadge tone="success">{t('live')}</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">{t('archived')}</StatusBadge>
        ),
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('columns.actions')}</span>,
      align: 'end',
      cell: (row) =>
        row.archivedAt === null ? (
          // Not modal, so the dialog it opens takes focus cleanly when the menu closes.
          <DeferredMenu
            modal={false}
            failed={common('openFailed')}
            trigger={
              <Button
                ref={places.ref(row.id)}
                variant="ghost"
                size="icon"
                aria-label={common('rowActions', { name: row.name })}
              >
                <Ellipsis aria-hidden />
              </Button>
            }
          >
            {(menu) => (
              <>
                <menu.DropdownMenuItem
                  onSelect={() => {
                    setOpen({ kind: 'rename', team: row });
                  }}
                >
                  {t('rename')}
                </menu.DropdownMenuItem>
                <menu.DropdownMenuItem
                  onSelect={() => {
                    archived.current = false;
                    setOpen({ kind: 'archive', team: row });
                  }}
                >
                  {t('archive')}
                </menu.DropdownMenuItem>
              </>
            )}
          </DeferredMenu>
        ) : null,
    },
  ];

  const dialog = open === undefined || open.kind === 'people' ? undefined : open;
  const without = <WithoutTeam people={data.withoutTeam} companyNames={companyNames} />;
  const anyLive = data.teams.some((team) => team.archivedAt === null);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex justify-end">
        <Button
          ref={places.ref(ADD)}
          onClick={() => {
            setOpen({ kind: 'add' });
          }}
        >
          {t('add')}
        </Button>
      </div>
      <FailureMessage failure={failure} />
      {anyLive ? without : null}
      <DataGrid
        caption={t('caption')}
        columns={columns}
        rows={data.teams}
        rowKey={(row) => row.id}
        empty={<EmptyState message={t('empty')} action={add} />}
      />
      {anyLive ? null : without}

      <Dialog
        open={dialog !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) close();
        }}
      >
        {dialog === undefined ? null : (
          <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
            {dialog.kind === 'add' ? (
              <NewTeamForm
                companies={companies}
                onCancel={close}
                onDone={(team) => {
                  changed(t('addDialog.done', { name: team.name }));
                }}
              />
            ) : dialog.kind === 'rename' ? (
              <RenameTeamForm
                team={dialog.team}
                onCancel={close}
                onDone={(team) => {
                  changed(t('renameDialog.done', { name: team.name }));
                }}
              />
            ) : dialog.kind === 'moveLeads' ? (
              <MoveLeadsForm
                user={dialog.from}
                offered={companies.filter((c) => c.id === dialog.team.entityId)}
                onCancel={close}
                onDone={(result) => {
                  changed(moveNotice(result, dialog.from.displayName));
                }}
              />
            ) : (
              <ArchiveTeamForm
                team={dialog.team}
                onCancel={close}
                onDone={(team) => {
                  archived.current = true;
                  changed(t('archiveDialog.done', { name: team.name }));
                }}
              />
            )}
          </DialogContent>
        )}
      </Dialog>

      <Sheet
        open={open?.kind === 'people'}
        onOpenChange={(isOpen) => {
          if (!isOpen) close();
        }}
      >
        {open?.kind === 'people' ? (
          <SheetContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
            <TeamPeopleSheet
              team={open.team}
              onMoveLeads={(from) => {
                setOpen({ kind: 'moveLeads', team: open.team, from });
              }}
            />
          </SheetContent>
        ) : null}
      </Sheet>
    </div>
  );
}

const GAPS: readonly TeamGap[] = ['sees_own_work', 'no_target'];

/** How many names each list shows before the rest are asked for. */
const SHORT = 5;

/** Who should be in a team and is not, by what it costs them; nothing when everybody is in one. */
function WithoutTeam({
  people,
  companyNames,
}: {
  people: readonly PersonWithoutTeamDto[];
  companyNames: Record<number, string>;
}) {
  const t = useTranslations('teams.without');
  const roles = useTranslations('roles');
  const [whole, setWhole] = useState<readonly TeamGap[]>([]);
  if (people.length === 0) return null;
  return (
    <section
      aria-labelledby="people-without-team"
      className="border-warning/40 bg-warning-soft flex flex-col gap-3 rounded-lg border p-4"
    >
      <h2 id="people-without-team" className="text-h3">
        {t('heading', { count: new Set(people.map((p) => p.userId)).size })}
      </h2>
      {GAPS.map((gap) => {
        const rows = people.filter((p) => p.gap === gap);
        return rows.length === 0 ? null : (
          <div key={gap} className="flex flex-col gap-1">
            <p className="text-text text-sm">{t(gap)}</p>
            <ul className="flex flex-col gap-1">
              {(whole.includes(gap) ? rows : rows.slice(0, SHORT)).map((p) => (
                <li key={`${p.userId}:${String(p.entityId)}`}>
                  <Link
                    href={personHref(p.userId)}
                    className="text-text font-medium underline underline-offset-4"
                  >
                    {p.displayName}
                  </Link>{' '}
                  {t('roleIn', {
                    role: roles(p.roleKey),
                    company: companyNames[p.entityId] ?? '',
                  })}
                </li>
              ))}
            </ul>
            {rows.length <= SHORT || whole.includes(gap) ? null : (
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setWhole((shown) => [...shown, gap]);
                  }}
                >
                  {t('showAll', { count: rows.length })}
                </Button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
