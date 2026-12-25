'use client';

import type {
  OpenLeadsDto,
  RoleChangeDto,
  TeamOptionsDto,
  UserDto,
  VisitsAsRead,
} from '@shakti/contracts';
import { Button, Dialog, DialogContent, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { readRoleChange, setUserRoles } from '../../actions/admin';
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
import { useAskBefore } from '../leaving/use-facts-asked';
import { asked } from '../screens/asked';
import { standingLines, visitsSeen, visitsShown } from '../../screens/leaving';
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

const RoleQuestion = asked(() => import('./role-question').then((m) => m.RoleQuestion));

const FORM = 'roles';

/** What the form saves: the person with every role chosen. */
interface Chosen {
  userId: string;
  entityRoles: ReturnType<typeof entityRolesFrom>;
}

/**
 * Change roles: replaces every role and team of the person, which signs them out everywhere. Their
 * work follows them into a new team, so the form counts their open leads as it opens and says how
 * many go along before anything is saved; it does not wait for the count. Where the new roles close
 * what stands in their name, the save asks first and names it.
 */
export function RolesForm({
  user,
  companies,
  roleKeys,
  teamOptions,
  plans,
}: {
  user: UserDto;
  companies: readonly { id: number; name: string }[];
  roleKeys: readonly string[];
  teamOptions: TeamOptionsDto;
  /** The reader plans visits, and so may give those of the person to somebody else. */
  plans: boolean;
}) {
  const t = useTranslations('users.rolesDialog');
  const invite = useTranslations('users.inviteDialog');
  const common = useTranslations('common');
  const router = useRouter();
  const page = personHref(user.id);
  const { run, pending, failure } = useCommand(setUserRoles);
  const { fieldError, formFailure } = useFieldFailure(failure, ['entityRoles']);
  const names = Object.fromEntries(companies.map(({ id, name }) => [id, name]));
  const before = useAskBefore<Chosen, RoleChangeDto>(
    readRoleChange,
    ({ visits, standing }) =>
      visitsShown(visits) === 0 && standingLines(standing, names).lines.length === 0,
  );
  const teams = useFreshTeams(teamOptions);
  const [had] = useState<RoleChoices>(() => roleChoicesOf(user.entityRoles, companies));
  const [choices, setChoices] = useState(had);
  const [needsRole, setNeedsRole] = useState(false);
  // What is saved is no longer asked about, though the form stands until the person's page is here.
  const [saved, setSaved] = useState(false);
  const changes = saved ? 0 : changedRoles(had, choices);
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

  function save(input: Chosen, seen: VisitsAsRead) {
    run({ ...input, seen }, ({ displayName }) => {
      setSaved(true);
      toast.success(t('done', { name: displayName }));
      router.push(page);
    });
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || saved || before.pending) return;
    const entityRoles = entityRolesFrom(choices, companies, user.entityRoles);
    setNeedsRole(entityRoles.length === 0);
    if (entityRoles.length === 0) return;
    const input = { userId: user.id, entityRoles };
    before.check(input, () => {
      save(input, visitsSeen(undefined));
    });
  }

  return (
    <FormPage
      title={t('title', { name: user.displayName })}
      back={{ href: page, label: user.displayName }}
      changes={changes}
      save={
        <Button type="submit" form={FORM} pending={pending || before.pending}>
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
        <FailureMessage failure={before.asked === undefined ? formFailure : undefined} />
        <FailureMessage failure={before.failure} />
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
      {before.asked === undefined ? null : (
        <RoleQuestion
          name={user.displayName}
          input={before.asked.input}
          first={before.asked.facts}
          companies={names}
          plans={plans}
          pending={pending}
          failure={failure}
          onClose={before.close}
          onConfirm={(seen) => {
            if (before.asked !== undefined) save(before.asked.input, seen);
          }}
        />
      )}
      {guard.question}
    </FormPage>
  );
}
