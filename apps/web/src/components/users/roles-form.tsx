'use client';

import type { OpenLeadsDto, TeamOptionsDto, UserDto } from '@shakti/contracts';
import { Button, Dialog, DialogContent, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { setUserRoles } from '../../actions/admin';
import { countOpenLeads } from '../../actions/teams';
import {
  entityRolesFrom,
  personHref,
  roleChoicesOf,
  type RoleChoices,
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
 * many go along before anything is saved; it does not wait for the count.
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
  const [before] = useState<RoleChoices>(() => roleChoicesOf(user.entityRoles, companies));
  const [choices, setChoices] = useState(before);
  const [needsRole, setNeedsRole] = useState(false);
  // What is saved is no longer asked about, though the form stands until the person's page is here.
  const [saved, setSaved] = useState(false);
  const changes = saved ? 0 : changedRoles(before, choices);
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
    if (pending || saved) return;
    const entityRoles = entityRolesFrom(choices, companies, user.entityRoles);
    setNeedsRole(entityRoles.length === 0);
    if (entityRoles.length === 0) return;
    run({ userId: user.id, entityRoles }, ({ displayName }) => {
      setSaved(true);
      toast.success(t('done', { name: displayName }));
      router.push(page);
    });
  }

  return (
    <FormPage
      title={t('title', { name: user.displayName })}
      back={{ href: page, label: user.displayName }}
      changes={changes}
      failure={<FailureMessage failure={formFailure} />}
      save={
        <Button type="submit" form={FORM} pending={pending}>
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
        <RolesField
          idPrefix="change-role"
          companies={companies}
          roleKeys={roleKeys}
          teamOptions={teams}
          current={user.entityRoles}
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
