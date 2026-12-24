'use client';

import type { WhatsAppTemplateDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { PageCompany } from '../../screens/company-page';
import { onDemand } from '../companies/on-demand';

// Loaded when the form is opened: the page is read far more often than a template is registered.
const RegisterDialog = onDemand(
  () => import('./register-dialog').then((m) => m.RegisterDialog),
  (props) => {
    props.onClose();
  },
);

/** The page's main button, with the form it opens for the company the page shows. */
export function RegisterButton({
  company,
  registered,
}: {
  company: PageCompany;
  /** The company's templates now: one of the same name is changed only once the person agrees. */
  registered: readonly WhatsAppTemplateDto[];
}) {
  const t = useTranslations('whatsappTemplates.register');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        onClick={() => {
          setOpen(true);
        }}
      >
        <AddIcon aria-hidden />
        {t('open')}
      </Button>
      {open ? (
        <RegisterDialog
          company={company}
          registered={registered}
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
          onSaved={() => {
            setOpen(false);
            // The server lists it, with the messages it fits.
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
