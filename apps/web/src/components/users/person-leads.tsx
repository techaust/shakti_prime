'use client';

import type { CallerProfilePersonDto } from '@shakti/contracts';
import { Section } from '@shakti/ui/section';
import { Switch } from '@shakti/ui/switch';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveCallerProfile } from '../../actions/handover';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/** How a person takes leads in one company, as the page Lead converters lists them. */
export interface PersonLeads {
  entityId: number;
  profile: CallerProfilePersonDto;
}

/**
 * Whether leads come to somebody whose work they are, with both of its switches in one place: that
 * they take qualified leads, set here or on Lead converters, and their own "Taking new leads", which
 * nobody else can turn on. Whoever sets the first reads whether the second is on.
 */
export function PersonLeadsPart({
  name,
  rows,
  companyName,
}: {
  name: string;
  rows: readonly PersonLeads[];
  companyName: (entityId: number) => string;
}) {
  const t = useTranslations('users.person.takes');
  return (
    <Section title={t('title')}>
      <ul className="divide-border flex flex-col divide-y">
        {rows.map((row) => (
          <li key={row.entityId} className="py-1.5">
            <CompanyLeads name={name} row={row} company={companyName(row.entityId)} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function CompanyLeads({
  name,
  row: { entityId, profile },
  company,
}: {
  name: string;
  row: PersonLeads;
  company: string;
}) {
  const t = useTranslations('users.person.takes');
  const router = useRouter();
  const { run, pending, failure } = useCommand(saveCallerProfile);
  /** What was pressed, until the page is read again or the change is refused. */
  const [pressed, setPressed] = useState<boolean>();
  const own = t(profile.presence === 'present' ? 'ownOn' : 'ownOff', { name });
  if (profile.roleKey !== 'tele_caller_lc' && !profile.isConverter) {
    return (
      <p>
        <span className="block font-medium">{company}</span>
        <span className="text-text-muted text-body-dense block">{own}</span>
      </p>
    );
  }
  const { isConverter, maxOpen, languages, segments } = profile;
  return (
    <>
      <Switch
        label={t('qualified', { company })}
        detail={own}
        checked={pressed ?? profile.isConverter}
        pending={pending}
        onCheckedChange={(next) => {
          setPressed(next);
          run(
            {
              entityId,
              userId: profile.userId,
              isConverter: next,
              maxOpen,
              languages,
              segments,
              seen: { isConverter, maxOpen, languages, segments },
            },
            () => {
              router.refresh();
            },
            {
              onFailed: () => {
                setPressed(undefined);
                router.refresh();
              },
            },
          );
        }}
      />
      <FailureMessage failure={failure} />
    </>
  );
}
