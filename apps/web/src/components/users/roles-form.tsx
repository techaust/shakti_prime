'use client';

import type { OpenLeadsDto, TeamOptionsDto, UserDto, UserPageDto } from '@shakti/contracts';
import { Button, Dialog, DialogContent, toast } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { listUsers, setUserRoles } from '../../actions/admin';
import { countOpenLeads } from '../../actions/teams';
import {
  changedMeanwhile,
  choicesAfter,
  entityRolesFrom,
  personHref,
  roleChoicesOf,
  type ChangedMeanwhile,
} from '../../screens/user-roles';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { onDemand } from '../companies/on-demand';
import { useMoveLeadsNotice } from './move-leads';
import { changedRoles, failedRow, useFreshTeams } from './person-form-parts';
import { RolesField } from './roles-field';

/** Fetched when it is first opened. */
const MoveLeadsForm = onDemand(
  () => import('./user-dialogs').then((m) => m.MoveLeadsForm),
  (props) => {
    props.onCancel();
  },
);

const FORM = 'roles';

/**
 * Change roles: replaces every role and team of the person, which signs them out everywhere. Their
 * work follows them into a new team, so the form counts their open leads as it opens and says how
 * many go along before anything is saved; it does not wait for the count. When somebody else
 * changed the person's roles meanwhile, the save is refused, and the form says what they changed
 * and goes on from there with the choices made in it, so that saving again is a choice too.
 */
export function RolesForm({
  user,
  companies,
  roleKeys,
  teamOptions,
}: {
  user: UserDto;
  companies: readonly { id: number; name: string }[];
  roleKeys: readonly string[];
  teamOptions: TeamOptionsDto;
}) {
  const t = useTranslations('users.rolesDialog');
  const invite = useTranslations('users.inviteDialog');
  const common = useTranslations('common');
  const router = useRouter();
  const page = personHref(user.id);
  const { run, pending, failure } = useCommand(setUserRoles);
  const { fieldError, formFailure } = useFieldFailure(failure, ['entityRoles']);
  const teams = useFreshTeams(teamOptions);
  // What the choices were made from, which the save is compared with.
  const [read, setRead] = useState(user.entityRoles);
  const [choices, setChoices] = useState(() => roleChoicesOf(read, companies));
  const [others, setOthers] = useState<ChangedMeanwhile[]>([]);
  const fresh = useQuery<UserPageDto>();
  const [needsRole, setNeedsRole] = useState(false);
  // What is saved is no longer asked about, though the form stands until the person's page is here.
  const [saved, setSaved] = useState(false);
  const changes = saved ? 0 : changedRoles(roleChoicesOf(read, companies), choices);
  const guard = useLeaveGuard(changes > 0);
  const { load } = useQuery<OpenLeadsDto[] | null>();
  const [openLeads, setOpenLeads] = useState<OpenLeadsDto[] | null | undefined>();
  const countAgain = useCallback(() => {
    load(() => countOpenLeads({ userId: user.id }), setOpenLeads);
  }, [load, user.id]);
  useEffect(countAgain, [countAgain]);
  const moveNotice = useMoveLeadsNotice();
  const [movingAt, setMovingAt] = useState<number | undefined>();
  const movingFrom = companies.find((c) => c.id === movingAt);
  // The button goes once the leads have moved, so the focus goes on to the company's role.
  const movedAt = useRef<number | undefined>(undefined);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || fresh.pending || saved) return;
    const entityRoles = entityRolesFrom(choices, companies, read);
    setNeedsRole(entityRoles.length === 0);
    if (entityRoles.length === 0) return;
    run(
      { userId: user.id, entityRoles, rolesRead: read },
      ({ displayName }) => {
        setSaved(true);
        toast.success(t('done', { name: displayName }));
        router.push(page);
      },
      {
        onFailed: ({ error }) => {
          if (error === 'user_roles_changed_meanwhile') readAgain();
        },
      },
    );
  }

  function readAgain() {
    fresh.load(
      () => listUsers({ limit: 1, userId: user.id }),
      ({ items: [now] }) => {
        if (now === undefined) return;
        setOthers(changedMeanwhile(read, now.entityRoles, companies));
        setChoices((mine) => choicesAfter(mine, read, now.entityRoles, companies));
        setRead(now.entityRoles);
      },
    );
  }

  return (
    <FormPage
      title={t('title', { name: user.displayName })}
      back={{ href: page, label: user.displayName }}
      changes={changes}
      failure={<FailureMessage failure={formFailure ?? fresh.failure} />}
      save={
        <Button type="submit" form={FORM} pending={pending || fresh.pending}>
          {t('submit')}
        </Button>
      }
      cancel={
        <Button variant="secondary" asChild>
          <Link href={page}>{common('cancel')}</Link>
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} className="flex flex-col gap-5" noValidate>
        <p className="text-text-muted">{t('intro')}</p>
        <ChangedList changes={others} companies={companies} teamOptions={teams} />
        <RolesField
          idPrefix="change-role"
          companies={companies}
          roleKeys={roleKeys}
          teamOptions={teams}
          current={read}
          openLeads={openLeads}
          onMoveLeads={(entityId) => {
            movedAt.current = entityId;
            setMovingAt(entityId);
          }}
          choices={choices}
          onChange={setChoices}
          error={needsRole ? invite('needsRole') : fieldError('entityRoles')}
          errorRow={needsRole ? undefined : failedRow(failure)}
        />
      </form>
      <Dialog
        open={movingFrom !== undefined}
        onOpenChange={(open) => {
          if (!open) setMovingAt(undefined);
        }}
      >
        {movingFrom === undefined ? null : (
          <DialogContent
            closeLabel={common('close')}
            returnFocusTo={() => [
              document.getElementById(`change-role-${String(movedAt.current)}`),
            ]}
          >
            <MoveLeadsForm
              user={user}
              offered={[movingFrom]}
              onCancel={() => {
                setMovingAt(undefined);
              }}
              onDone={(result) => {
                setMovingAt(undefined);
                toast.success(moveNotice(result, user.displayName));
                countAgain();
              }}
            />
          </DialogContent>
        )}
      </Dialog>
      {guard.question}
    </FormPage>
  );
}

/** What somebody else changed while the form was open: company by company, what was and what is. */
function ChangedList({
  changes,
  companies,
  teamOptions,
}: {
  changes: readonly ChangedMeanwhile[];
  companies: readonly { id: number; name: string }[];
  teamOptions: TeamOptionsDto;
}) {
  const t = useTranslations('users.rolesDialog');
  const roles = useTranslations('roles');
  const inWords = (row: ChangedMeanwhile['now']) => {
    if (row === undefined) return t('noAccess');
    const role = roles(row.roleKey);
    const team = teamOptions.teams.find((x) => x.id === row.teamId)?.name;
    return team === undefined ? t('roleAlone', { role }) : t('roleInTeam', { role, team });
  };
  return (
    <div role="status" className={changes.length === 0 ? 'sr-only' : undefined}>
      {changes.length === 0 ? null : (
        <NoticeBand tone="plain" title={t('changedMeanwhile')} detail={t('yoursKept')} />
      )}
      {changes.length === 0 ? null : (
        <ul className="mt-2 list-disc pl-9">
          {changes.map((c) => (
            <li key={c.entityId}>
              {t('changedIn', {
                company: companies.find((x) => x.id === c.entityId)?.name ?? '',
                before: inWords(c.before),
                now: inWords(c.now),
              })}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
