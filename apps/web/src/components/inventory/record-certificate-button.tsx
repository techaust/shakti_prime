'use client';

import { Button, toast, useDeferredPart } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import type { CertificateSerial } from './serial-dcr';

// The dialog loads on first use, so the order's and the serial's page ship only the button.
const loadDialog = () => import('./serial-dcr').then((m) => m.CertificateDialog);

/** Opens the form that records a DCR certificate number on the serials. */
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
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
