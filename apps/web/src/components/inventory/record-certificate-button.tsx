'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { AskedForm } from './asked-form';
import type { CertificateSerial } from './serial-dcr';

// The dialog loads on first use, so the order's and the dispatch's page ship only the button.
const loadDialog = () => import('./serial-dcr');

/** Opens the form that records a DCR certificate number on the serials of a dispatch. */
export function RecordCertificateButton({
  entityId,
  serials,
  label,
}: {
  entityId: number;
  serials: readonly CertificateSerial[];
  label: string;
}) {
  const t = useTranslations('dispatch.gates.certificate');
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Button
        ref={button}
        variant="secondary"
        onClick={() => {
          setOpen(true);
        }}
      >
        {label}
      </Button>
      {open ? (
        <AskedForm load={loadDialog} coming={label} failed={t('notOpened')} onClose={close}>
          {({ CertificateDialog }) => (
            <CertificateDialog
              entityId={entityId}
              serials={serials}
              current={null}
              returnFocusTo={() => [button.current]}
              onClose={close}
            />
          )}
        </AskedForm>
      ) : null}
    </>
  );
}
