'use client';

import type { PersonWithoutTeamDto, TeamGap, TeamRowDto, TeamsScreenDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  EmptyState,
  Sheet,
  SheetContent,
  StatusBadge,
  toast,
  useFocusTargets,
} from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { AddIcon } from '@shakti/ui/icons';
import { MoreMenu } from '@shakti/ui/more-menu';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { PageCompany } from '../../screens/company-page';
import { personHref } from '../../screens/user-roles';
import { CompanyTabs } from '../companies/company-tabs';
import { Page } from '../shell/page';
import { MoveLeadsForm, useMoveLeadsNotice } from '../users/user-dialogs';
import { ArchiveTeamQuestion, NewTeamDialog, RenameTeamDialog } from './team-dialogs';
import { TeamPeopleSheet } from './team-people-sheet';

/** The Add button's key among the places focus returns to; team ids are UUIDs. */
const ADD = 'add';

type Open =
  | { kind: 'add' }
  | { kind: 'rename' | 'archive' | 'people'; team: TeamRowDto }
  | { kind: 'moveLeads'; team: TeamRowDto; from: { id: string; displayName: string } };

/** Where focus goes back to after the people of a team: the name that opened them. */
const peoplePlace = (teamId: string) => `people:${teamId}`;

const GAPS: readonly TeamGap[] = ['sees_own_work', 'no_target'];

/** Somebody without a team in two companies is one person. */
const countPeople = (rows: readonly PersonWithoutTeamDto[]) =>
  new Set(rows.map((p) => p.userId)).size;

const needing = (data: TeamsScreenDto, entityId: number) =>
  data.withoutTeam.filter((p) => p.entityId === entityId && GAPS.includes(p.gap));

/**
 * Admin › Teams, one company at a time: who should be in a team and is not; the teams, each with
 * who leads it and how many are in it; and who may do without one. The name of a team opens its
 * people, each leading to their own page, where the team is changed, with the open leads that
 * people who left it have left on it. A change reads the page again.
 */
export function TeamsScreen({
  data,
  company,
  companies,
}: {
  data: TeamsScreenDto;
  company: PageCompany;
  companies: readonly PageCompany[];
}) {
  const t = useTranslations('teams');
  const common = useTranslations('common');
  const moveNotice = useMoveLeadsNotice();
  const router = useRouter();
  const [open, setOpen] = useState<Open | undefined>();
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
    router.refresh();
  };
  const openAdd = () => {
    setOpen({ kind: 'add' });
  };

  const teams = data.teams.filter((team) => team.entityId === company.id);
  const live = teams.filter((team) => team.archivedAt === null);
  const old = teams.filter((team) => team.archivedAt !== null);
  const without = needing(data, company.id);
  const may = data.withoutTeam.filter(
    (p) => p.entityId === company.id && p.gap === 'may_do_without',
  );

  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      primary={
        <Button ref={places.ref(ADD)} onClick={openAdd}>
          <AddIcon aria-hidden />
          {t('add')}
        </Button>
      }
      tabs={
        <CompanyTabs
          companies={companies}
          current={company.id}
          hrefFor={(id) => `/admin/teams?company=${String(id)}`}
          urgent={(id) => {
            const count = countPeople(needing(data, id));
            return { count, words: t('tabUrgent', { count }) };
          }}
        />
      }
    >
      {without.length === 0 ? null : (
        <div className="flex flex-col gap-4">
          <WaitBand tone="you" title={t('without.heading', { count: countPeople(without) })} />
          {GAPS.map((gap) => {
            const rows = without.filter((p) => p.gap === gap);
            return rows.length === 0 ? null : (
              <div key={gap} className="flex flex-col gap-1">
                <p className="text-text-muted">{t(`without.${gap}`)}</p>
                <PeopleList rows={rows} label={t('without.listOf')} />
              </div>
            );
          })}
        </div>
      )}
      {live.length === 0 ? (
        <EmptyState title={t('emptyTitle')} message={t('empty')} />
      ) : (
        <PlainTable
          caption={t('captionOf', { company: company.name })}
          rows={live}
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
                    setOpen({ kind: 'people', team });
                  }}
                >
                  {team.name}
                </button>
              ),
            },
            {
              id: 'leads',
              header: t('columns.leads'),
              cell: (team) => <LedBy team={team} />,
            },
            {
              id: 'people',
              header: t('columns.people'),
              cell: (team) => (
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {t('peopleCount', { count: team.people })}
                  {team.leadsLeft === 0 ? null : (
                    <StatusBadge tone="warning">
                      {t('leadsLeft', { count: team.leadsLeft })}
                    </StatusBadge>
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
                      setOpen({ kind: 'rename', team });
                    },
                  },
                  {
                    id: 'archive',
                    label: t('archive'),
                    serious: true,
                    onSelect: () => {
                      archived.current = false;
                      setOpen({ kind: 'archive', team });
                    },
                  },
                ]}
              />
            ),
          }}
        />
      )}
      {may.length === 0 ? null : (
        <Section title={t('without.mayHeading', { count: countPeople(may) })}>
          <p className="text-text-muted">{t('without.may_do_without')}</p>
          <PeopleList rows={may} label={t('without.mayListOf')} />
        </Section>
      )}
      {old.length === 0 ? null : (
        <Fold title={t('archivedTeams')} count={old.length}>
          <PlainTable
            caption={t('archivedCaption', { company: company.name })}
            rows={old}
            rowKey={(team) => team.id}
            columns={[
              { id: 'name', header: t('columns.name'), primary: true, cell: (team) => team.name },
            ]}
          />
        </Fold>
      )}

      {open?.kind === 'add' ? (
        <NewTeamDialog
          company={company}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onDone={(team) => {
            changed(t('addDialog.done', { name: team.name }));
          }}
        />
      ) : null}
      {open?.kind === 'rename' ? (
        <RenameTeamDialog
          team={open.team}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onDone={(team) => {
            changed(t('renameDialog.done', { name: team.name }));
          }}
        />
      ) : null}
      {open?.kind === 'archive' ? (
        <ArchiveTeamQuestion
          team={open.team}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onDone={(team) => {
            archived.current = true;
            changed(t('archiveDialog.done', { name: team.name }));
          }}
        />
      ) : null}
      <Dialog
        open={open?.kind === 'moveLeads'}
        onOpenChange={(isOpen) => {
          if (!isOpen) close();
        }}
      >
        {open?.kind === 'moveLeads' ? (
          <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
            <MoveLeadsForm
              user={open.from}
              offered={[company]}
              onCancel={close}
              onDone={(result) => {
                changed(moveNotice(result, open.from.displayName));
              }}
            />
          </DialogContent>
        ) : null}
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
    </Page>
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

/** How many names a list shows before the rest are asked for. */
const SHORT = 10;

/** People without a team, each a link to their own page; the first ten, then all. */
function PeopleList({ rows, label }: { rows: readonly PersonWithoutTeamDto[]; label: string }) {
  const t = useTranslations('teams.without');
  const roles = useTranslations('roles');
  const [whole, setWhole] = useState(false);
  const shown = whole ? rows : rows.slice(0, SHORT);
  return (
    <>
      <ul aria-label={label} className="border-border border-t">
        {shown.map((p) => (
          <li
            key={p.userId}
            className="border-border flex flex-wrap items-center gap-x-3 border-b py-2"
          >
            <Link
              href={personHref(p.userId)}
              className="max-md:min-h-control-phone inline-flex min-h-6 min-w-0 items-center font-semibold break-words underline-offset-4 hover:underline"
            >
              {p.displayName}
            </Link>
            <span className="text-text-muted">{roles(p.roleKey)}</span>
          </li>
        ))}
      </ul>
      {shown.length === rows.length ? null : (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => {
            setWhole(true);
          }}
        >
          {t('showAll', { count: rows.length })}
        </Button>
      )}
    </>
  );
}
