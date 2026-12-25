'use client';

import type { TeamOptionsDto, UserDto, UserPageDto, UserSort, UserStatus } from '@shakti/contracts';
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
  type DropdownMenuParts,
  type FocusTargets,
  type StatusTone,
} from '@shakti/ui';
import { Ellipsis } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { listUsers } from '../../actions/admin';
import { USER_SORT_COLUMNS } from '../../screens/contract-values';
import { DateTime } from '../date-time';
import { needsEveryCompany, roleNeed, shownStatus, userActions } from '../../screens/user-roles';
import { FailureMessage } from '../screens/failure';
import { sortInput, toListSort } from '../screens/list-sort';
import { useQuery } from '../screens/use-command';
import { useGridView } from '../screens/use-grid-view';
import { ViewsMenu } from '../screens/views-menu';
import { PhonesSheet } from './phones-sheet';
import { SessionsSheet } from './sessions-sheet';
import {
  InviteAgainForm,
  InviteForm,
  LiftLockForm,
  MoveLeadsForm,
  moveLeadsCompanies,
  useMoveLeadsNotice,
  ReactivateForm,
  ResetAuthenticatorForm,
  RolesForm,
  SuspendForm,
} from './user-dialogs';

const STATUS_TONE: Record<UserStatus, StatusTone> = {
  invited: 'info',
  active: 'success',
  suspended: 'warning',
  offboarded: 'neutral',
};

const PAGE_SIZE = 50;

/** The Invite button's key among the places focus returns to; user ids are UUIDs. */
const INVITE = 'invite';

type Open =
  | { kind: 'invite' }
  | {
      kind:
        | 'roles'
        | 'suspend'
        | 'reactivate'
        | 'inviteAgain'
        | 'reset'
        | 'liftLock'
        | 'sessions'
        | 'phones'
        | 'moveLeads';
      user: UserDto;
    };

/**
 * Admin › Team members: the team as a grid with Load more, each row's actions in a menu, and one
 * dialog or sheet at a time. A change answers the person's new state, which replaces their row.
 */
export function UsersScreen({
  initial,
  selfId,
  companies,
  companyNames,
  roleKeys,
  teamOptions,
  only,
  startInviting = false,
  canRevokePhones = false,
}: {
  initial: UserPageDto;
  selfId: string;
  companies: { id: number; name: string }[];
  companyNames: Record<number, string>;
  roleKeys: string[];
  /** The teams of the companies being viewed, and the roles that need one. */
  teamOptions: TeamOptionsDto;
  /** The one team member shown, when a link or the palette's search opened them. */
  only?: string | undefined;
  /** Opens the invite dialog on arrival, for the palette's "Invite a person". */
  startInviting?: boolean;
  /** The viewer may sign a person's phones out of the field app (`field.device.revoke`). */
  canRevokePhones?: boolean;
}) {
  const t = useTranslations('users');
  const common = useTranslations('common');
  const roles = useTranslations('roles');
  const router = useRouter();
  const moveNotice = useMoveLeadsNotice();
  const [rows, setRows] = useState(initial.items);
  // The page read again after a change made above the list: its rows are as they are now.
  const [read, setRead] = useState(initial);
  if (read !== initial) {
    setRead(initial);
    setRows((all) => all.map((u) => initial.items.find((now) => now.id === u.id) ?? u));
  }
  const [nextCursor, setNextCursor] = useState(initial.nextCursor);
  const [open, setOpen] = useState<Open | undefined>(
    startInviting ? { kind: 'invite' } : undefined,
  );
  const { load, pending, failure } = useQuery<UserPageDto>();
  const shown = only === undefined ? {} : { userId: only };
  // The order the rows on screen were read in; an answer read in an older order is dropped.
  const sorted = useRef<UserSort | undefined>(undefined);
  const view = useGridView({
    density: 'comfortable',
    onSortChange: (next) => {
      const sort = toListSort(next, USER_SORT_COLUMNS);
      sorted.current = sort;
      setRows([]);
      setNextCursor(null);
      load(
        () => listUsers({ limit: PAGE_SIZE, ...shown, ...sortInput(sort) }),
        (page) => {
          if (sorted.current !== sort) return;
          setRows(page.items);
          setNextCursor(page.nextCursor);
        },
      );
    },
  });

  const close = () => {
    setOpen(undefined);
  };
  // A row's dialogs and sheet open from its menu, whose item has gone when they close: focus
  // goes back to the row's Actions button, and for the invite dialog (or a row that has gone) to
  // the Invite button (docs/08-design-system.md §6, Dialog).
  const places = useFocusTargets<string>();
  const returnFocusTo = () => [
    open === undefined || open.kind === 'invite' ? [] : places.get(open.user.id),
    places.get(INVITE),
  ];
  const replace = (user: UserDto) => {
    setRows((all) => all.map((u) => (u.id === user.id ? user : u)));
    // What the page says above the list of whoever left goes with it.
    router.refresh();
  };

  function loadMore() {
    if (nextCursor === null) return;
    const sort = sorted.current;
    load(
      () => listUsers({ limit: PAGE_SIZE, cursor: nextCursor, ...shown, ...sortInput(sort) }),
      (page) => {
        if (sorted.current !== sort) return;
        setRows((all) => [...all, ...page.items.filter((u) => !all.some((x) => x.id === u.id))]);
        setNextCursor(page.nextCursor);
      },
    );
  }

  // Sorted on the server over the whole team (`USER_SORT_COLUMNS`); the status is not, because
  // its shown words come from the message catalogue.
  const columns: DataGridColumn<UserDto>[] = [
    {
      id: 'name',
      header: t('columns.name'),
      primary: true,
      cell: (u) => (u.id === selfId ? t('you', { name: u.displayName }) : u.displayName),
      sortable: true,
    },
    {
      id: 'email',
      header: t('columns.email'),
      cell: (u) => <span className="break-all">{u.email}</span>,
      sortable: true,
    },
    {
      id: 'status',
      header: t('columns.status'),
      cell: (u) => (
        <StatusBadge tone={STATUS_TONE[shownStatus(u)]}>
          {t(`status.${shownStatus(u)}`)}
        </StatusBadge>
      ),
    },
    {
      id: 'roles',
      header: t('columns.roles'),
      cell: (u) =>
        u.entityRoles.length === 0 ? (
          <span className="text-text-muted">{t('rolesField.none')}</span>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {u.entityRoles.map((r) => (
              <li key={r.entityId} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <RoleInCompany
                  company={companyNames[r.entityId] ?? ''}
                  role={roles(r.roleKey)}
                  team={teamOptions.teams.find((team) => team.id === r.teamId)?.name}
                  needsTeam={r.teamId === null && roleNeed(r.roleKey, teamOptions) !== undefined}
                />
              </li>
            ))}
          </ul>
        ),
    },
    {
      id: 'authenticator',
      header: t('columns.authenticator'),
      cell: (u) => (u.twoFactorEnabled ? t('authenticatorOn') : t('authenticatorOff')),
      sortable: true,
    },
    {
      id: 'lastSignIn',
      header: t('columns.lastSignIn'),
      numeric: true,
      cell: (u) => (u.lastLoginAt === null ? common('never') : <DateTime value={u.lastLoginAt} />),
      sortable: true,
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('columns.actions')}</span>,
      align: 'end',
      cell: (u) => (
        <RowMenu
          user={u}
          selfId={selfId}
          canRevokePhones={canRevokePhones}
          focusTargets={places}
          onOpen={setOpen}
        />
      ),
    },
  ];

  const dialog =
    open === undefined || open.kind === 'sessions' || open.kind === 'phones' ? undefined : open;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap justify-end gap-2">
        {only === undefined ? null : (
          <Button variant="secondary" asChild>
            <Link href="/admin/users">{t('everyone')}</Link>
          </Button>
        )}
        <Button
          ref={places.ref(INVITE)}
          onClick={() => {
            setOpen({ kind: 'invite' });
          }}
        >
          {t('invite')}
        </Button>
      </div>
      <FailureMessage failure={failure} />
      {!rows.some((u) => needsEveryCompany(u, selfId)) ? null : (
        <p role="note" className="bg-info-soft border-border rounded-md border px-4 py-3">
          {t('groupNote')}
        </p>
      )}
      <DataGrid
        caption={t('caption')}
        columns={columns}
        rows={rows}
        rowKey={(u) => u.id}
        loading={pending && rows.length === 0}
        {...view.grid}
        toolbar={
          <ViewsMenu
            screen="team_members"
            current={view.settings}
            standard={view.standard}
            onApply={view.apply}
          />
        }
        empty={
          <EmptyState
            message={t(only === undefined ? 'empty' : 'onlyEmpty')}
            action={
              <Button
                onClick={() => {
                  setOpen({ kind: 'invite' });
                }}
              >
                {t('invite')}
              </Button>
            }
          />
        }
        loadMore={
          nextCursor === null
            ? undefined
            : { label: common('loadMore'), onLoadMore: loadMore, pending }
        }
      />

      <Dialog
        open={dialog !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) close();
        }}
      >
        {dialog === undefined ? null : (
          <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
            {dialog.kind === 'invite' ? (
              <InviteForm
                companies={companies}
                roleKeys={roleKeys}
                teamOptions={teamOptions}
                onCancel={close}
                onDone={(user) => {
                  setRows((all) => [user, ...all.filter((u) => u.id !== user.id)]);
                  close();
                  toast.success(t('inviteDialog.done', { email: user.email }));
                }}
              />
            ) : dialog.kind === 'roles' ? (
              <RolesForm
                user={dialog.user}
                companies={companies}
                roleKeys={roleKeys}
                teamOptions={teamOptions}
                onCancel={close}
                onDone={(user) => {
                  replace(user);
                  close();
                  toast.success(t('rolesDialog.done', { name: user.displayName }));
                }}
              />
            ) : dialog.kind === 'suspend' ? (
              <SuspendForm
                user={dialog.user}
                onCancel={close}
                onDone={(user) => {
                  replace(user);
                  close();
                  toast.success(t('suspendDialog.done', { name: user.displayName }));
                }}
              />
            ) : dialog.kind === 'reactivate' ? (
              <ReactivateForm
                user={dialog.user}
                onCancel={close}
                onDone={(user) => {
                  replace(user);
                  close();
                  toast.success(
                    t(
                      user.status === 'invited'
                        ? 'reactivateDialog.doneInvited'
                        : 'reactivateDialog.done',
                      {
                        name: user.displayName,
                      },
                    ),
                  );
                }}
              />
            ) : dialog.kind === 'inviteAgain' ? (
              <InviteAgainForm
                user={dialog.user}
                onCancel={close}
                onDone={(user) => {
                  replace(user);
                  close();
                  toast.success(t('inviteDialog.done', { email: user.email }));
                }}
              />
            ) : dialog.kind === 'moveLeads' ? (
              <MoveLeadsForm
                user={dialog.user}
                offered={moveLeadsCompanies(dialog.user, companies)}
                onCancel={close}
                onDone={(result) => {
                  close();
                  toast.success(moveNotice(result, dialog.user.displayName));
                }}
              />
            ) : dialog.kind === 'reset' ? (
              <ResetAuthenticatorForm
                user={dialog.user}
                onCancel={close}
                onDone={(user) => {
                  replace(user);
                  close();
                  toast.success(t('resetDialog.done', { name: user.displayName }));
                }}
              />
            ) : (
              <LiftLockForm
                user={dialog.user}
                onCancel={close}
                onDone={() => {
                  close();
                  toast.success(t('liftLockDialog.done', { name: dialog.user.displayName }));
                }}
              />
            )}
          </DialogContent>
        )}
      </Dialog>

      <Sheet
        open={open?.kind === 'sessions'}
        onOpenChange={(isOpen) => {
          if (!isOpen) close();
        }}
      >
        {open?.kind === 'sessions' ? (
          <SheetContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
            <SessionsSheet user={open.user} />
          </SheetContent>
        ) : null}
      </Sheet>

      <Sheet
        open={open?.kind === 'phones'}
        onOpenChange={(isOpen) => {
          if (!isOpen) close();
        }}
      >
        {open?.kind === 'phones' ? (
          <SheetContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
            <PhonesSheet user={open.user} />
          </SheetContent>
        ) : null}
      </Sheet>
    </div>
  );
}

/** A role in a company with its team; No team only where the role loses something without one. */
function RoleInCompany({
  company,
  role,
  team,
  needsTeam,
}: {
  company: string;
  role: string;
  team: string | undefined;
  needsTeam: boolean;
}) {
  const t = useTranslations('users');
  return (
    <>
      <span>
        {team === undefined
          ? t('roleIn', { company, role })
          : t('roleInTeam', { company, role, team })}
      </span>
      {needsTeam ? <StatusBadge tone="warning">{t('rolesField.noTeam')}</StatusBadge> : null}
    </>
  );
}

/** A row's actions: only those that apply to this person and never to one's own access. */
function RowMenu({
  user,
  selfId,
  canRevokePhones,
  focusTargets,
  onOpen,
}: {
  user: UserDto;
  selfId: string;
  canRevokePhones: boolean;
  /** Files the Actions button, so focus comes back to it when the dialog closes. */
  focusTargets: FocusTargets<string>;
  onOpen: (open: Open) => void;
}) {
  const t = useTranslations('users.menu');
  const common = useTranslations('common');
  const can = userActions(user, selfId);
  const item = (menu: DropdownMenuParts, kind: Exclude<Open['kind'], 'invite'>, label: string) => (
    <menu.DropdownMenuItem
      onSelect={() => {
        onOpen({ kind, user });
      }}
    >
      {label}
    </menu.DropdownMenuItem>
  );
  return (
    // Not modal, so the dialog it opens takes focus cleanly when the menu closes.
    <DeferredMenu
      modal={false}
      failed={common('openFailed')}
      trigger={
        <Button
          ref={focusTargets.ref(user.id)}
          variant="ghost"
          size="icon"
          aria-label={common('rowActions', { name: user.displayName })}
        >
          <Ellipsis aria-hidden />
        </Button>
      }
    >
      {(menu) => (
        <>
          {can.changeRoles ? item(menu, 'roles', t('changeRoles')) : null}
          {item(menu, 'sessions', t('sessions'))}
          {canRevokePhones ? item(menu, 'phones', t('phones')) : null}
          {can.liftLock ? item(menu, 'liftLock', t('liftLock')) : null}
          {can.moveLeads ? item(menu, 'moveLeads', t('moveLeads')) : null}
          {can.inviteAgain ? item(menu, 'inviteAgain', t('inviteAgain')) : null}
          {can.resetAuthenticator || can.suspend || can.reactivate ? (
            <menu.DropdownMenuSeparator />
          ) : null}
          {can.resetAuthenticator ? item(menu, 'reset', t('resetAuthenticator')) : null}
          {can.reactivate ? item(menu, 'reactivate', t('reactivate')) : null}
          {can.suspend ? item(menu, 'suspend', t('suspend')) : null}
        </>
      )}
    </DeferredMenu>
  );
}
