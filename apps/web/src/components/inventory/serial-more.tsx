'use client';

import { MoreMenu } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRef, useState, type ComponentProps } from 'react';

// Loaded when one is asked for, so the page's own script stays inside its budget.
const LabelsDialog = dynamic(() => import('./labels-dialog').then((m) => m.LabelsDialog));
const CertificateDialog = dynamic(() => import('./serial-dcr').then((m) => m.CertificateDialog));

/**
 * What a serial's page does beside its button: prints its label (Q1), the first one or a new one
 * with why, and records or changes a DCR panel's certificate number (J8).
 */
export function SerialMore({
  entityId,
  serialId,
  serialNo,
  canPrint,
  certificate,
}: {
  entityId: number;
  serialId: string;
  serialNo: string;
  canPrint: boolean;
  /** Given for a DCR panel whose certificate the person records: the number it carries, or none. */
  certificate: { current: string | null } | undefined;
}) {
  const t = useTranslations('inventory.serial');
  const labels = useTranslations('inventory.labels');
  const shell = useTranslations('shell');
  const [open, setOpen] = useState<'label' | 'certificate' | undefined>();
  const button = useRef<HTMLButtonElement>(null);
  const returnFocusTo = () => [button.current];
  const close = () => {
    setOpen(undefined);
  };
  return (
    <>
      <MoreMenu
        label={t('more', { serial: serialNo })}
        failed={shell('moreFailed')}
        linkAs={Link as NonNullable<ComponentProps<typeof MoreMenu>['linkAs']>}
        buttonRef={button}
        items={[
          ...(canPrint
            ? [
                {
                  id: 'label',
                  label: labels('firstLabel'),
                  onSelect: () => {
                    setOpen('label');
                  },
                },
              ]
            : []),
          ...(certificate === undefined
            ? []
            : [
                {
                  id: 'certificate',
                  label: certificate.current === null ? t('dcrRecord') : t('dcrChange'),
                  onSelect: () => {
                    setOpen('certificate');
                  },
                },
              ]),
        ]}
      />
      {open === 'label' ? (
        <LabelsDialog
          mode="either"
          entityId={entityId}
          labelKind="serial"
          ids={[serialId]}
          title={labels('printSerialTitle', { serial: serialNo })}
          intro={labels('printSerialIntro')}
          returnFocusTo={returnFocusTo}
          onClose={close}
        />
      ) : null}
      {open === 'certificate' && certificate !== undefined ? (
        <CertificateDialog
          entityId={entityId}
          serials={[{ id: serialId, serialNo }]}
          current={certificate.current}
          returnFocusTo={returnFocusTo}
          onClose={close}
        />
      ) : null}
    </>
  );
}
