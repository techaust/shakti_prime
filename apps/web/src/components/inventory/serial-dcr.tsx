'use client';

import { Button, toast, useDeferredPart } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

// Few who read an order or a serial record a certificate: the form is fetched when one does.
const loadDialog = () => import('./serial-dcr-dialog').then((m) => m.CertificateDialog);

/** A panel serial the certificate number may be recorded on. */
export interface CertificateSerial {
  id: string;
  serialNo: string;
}

/**
 * Record a DCR certificate number (J8, `inventory.serial.dcr_certificate.set`): one number, with
 * a reason, for the serials chosen, every listed one chosen at first. The button opens the form;
 * the page reloads with what the serials now carry.
 */
export function RecordCertificateButton({
  entityId,
  serials,
  label,
  current = null,
}: {
  entityId: number;
  serials: readonly CertificateSerial[];
  label: string;
  /** The number one serial already carries, offered to change. */
  current?: string | null;
}) {
  const common = useTranslations('common');
  const { pending, request } = useDeferredPart(loadDialog);
  const [CertificateDialog, setDialog] = useState<Awaited<ReturnType<typeof loadDialog>>>();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        variant="secondary"
        pending={pending}
        onClick={(e) => {
          request(
            [e.currentTarget],
            (dialog) => {
              setDialog(() => dialog);
              setOpen(true);
            },
            () => {
              toast.error(common('openFailed'));
            },
          );
        }}
      >
        {label}
      </Button>
      {open && CertificateDialog !== undefined ? (
        <CertificateDialog
          entityId={entityId}
          serials={serials}
          current={current}
          onClose={() => {
            setOpen(false);
            button.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}
