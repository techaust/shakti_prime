'use client';

import type { PrivacyContactDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { formatPhone } from '../../screens/format';
import { usePrivacyDialogs } from './use-privacy-dialogs';

/**
 * The company's grievance officer, whom its privacy notice names: who it is, or a band while the
 * company has named no one, since the notice then shows no one to contact.
 */
export function GrievanceOfficer({
  entityId,
  company,
  contact,
  canWrite,
}: {
  entityId: number;
  company: string;
  contact: PrivacyContactDto | null;
  canWrite: boolean;
}) {
  const t = useTranslations('privacy.contact');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { dialogs, opening, ask } = usePrivacyDialogs();
  const change = canWrite ? (
    <Button
      ref={button}
      variant="secondary"
      pending={opening}
      onClick={(event) => {
        ask(event.currentTarget, () => {
          setOpen(true);
        });
      }}
    >
      {contact === null ? t('addOfficer') : t('editOfficer')}
    </Button>
  ) : undefined;
  return (
    <>
      {contact === null ? (
        <WaitBand
          tone={canWrite ? 'you' : 'others'}
          title={t('missing', { company })}
          detail={t('missingDetail')}
          action={change}
        />
      ) : (
        <Section title={t('title')}>
          <p>
            {t('shown', {
              name: contact.name,
              email: contact.email,
              phone: formatPhone(contact.phone),
            })}
          </p>
          {change === undefined ? null : <div>{change}</div>}
        </Section>
      )}
      {open && dialogs !== undefined ? (
        <dialogs.ContactDialog
          entityId={entityId}
          company={company}
          contact={contact}
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
          onSaved={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
