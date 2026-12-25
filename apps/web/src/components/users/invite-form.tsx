'use client';

import type { TeamOptionsDto } from '@shakti/contracts';
import { Button, Field, Input, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { inviteUser } from '../../actions/admin';
import { entityRolesFrom, roleChoicesOf, type RoleChoices } from '../../screens/user-roles';
import { useFormChanges } from '../companies/form-changes';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { changedRoles, failedRow, useFreshTeams } from './person-form-parts';
import { RolesField } from './roles-field';

const FIELDS = ['displayName', 'email', 'entityRoles'] as const;
const FORM = 'invite';
const PEOPLE = '/admin/users';

/** Invite: name, work email, a role and a team per company; the action emails the set-password link. */
export function InviteForm({
  companies,
  roleKeys,
  teamOptions,
}: {
  companies: readonly { id: number; name: string }[];
  roleKeys: readonly string[];
  teamOptions: TeamOptionsDto;
}) {
  const t = useTranslations('users.inviteDialog');
  const users = useTranslations('users');
  const common = useTranslations('common');
  const router = useRouter();
  const { run, pending, failure } = useCommand(inviteUser);
  const { fieldError, formFailure } = useFieldFailure(failure, FIELDS);
  const teams = useFreshTeams(teamOptions);
  const [before] = useState<RoleChoices>(() => roleChoicesOf([], companies));
  const [choices, setChoices] = useState(before);
  const [needsRole, setNeedsRole] = useState(false);
  const boxes = useFormChanges();
  // What is sent is no longer asked about, though the form stands until the list is here.
  const [sent, setSent] = useState(false);
  const changes = sent ? 0 : boxes.changes + changedRoles(before, choices);
  const guard = useLeaveGuard(changes > 0);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || sent) return;
    const data = new FormData(e.currentTarget);
    const entityRoles = entityRolesFrom(choices, companies);
    setNeedsRole(entityRoles.length === 0);
    if (entityRoles.length === 0) return;
    run(
      { displayName: formText(data, 'displayName'), email: formText(data, 'email'), entityRoles },
      (user) => {
        setSent(true);
        toast.success(t('done', { email: user.email }));
        router.push(PEOPLE);
      },
    );
  }

  return (
    <FormPage
      title={t('title')}
      back={{ href: PEOPLE, label: users('title') }}
      changes={changes}
      failure={<FailureMessage failure={formFailure} />}
      save={
        <Button type="submit" form={FORM} pending={pending}>
          {t('submit')}
        </Button>
      }
      cancel={
        <Button variant="secondary" asChild>
          <Link href={PEOPLE}>{common('cancel')}</Link>
        </Button>
      }
    >
      <form id={FORM} onSubmit={submit} className="flex flex-col gap-5" noValidate {...boxes.props}>
        <p className="text-text-muted">{t('intro')}</p>
        <Field id="invite-name" label={t('name')} error={fieldError('displayName')}>
          <Input name="displayName" required minLength={2} maxLength={120} autoComplete="off" />
        </Field>
        <Field id="invite-email" label={t('email')} error={fieldError('email')}>
          <Input
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <RolesField
          idPrefix="invite-role"
          companies={companies}
          roleKeys={roleKeys}
          teamOptions={teams}
          choices={choices}
          onChange={setChoices}
          error={needsRole ? t('needsRole') : fieldError('entityRoles')}
          errorRow={needsRole ? undefined : failedRow(failure)}
        />
      </form>
      {guard.question}
    </FormPage>
  );
}
