'use client';

import { MoreMenu } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, type ComponentProps } from 'react';
import { usePartOnPress } from '../screens/use-part-on-press';

// Loaded when one is asked for, so the page's own script stays inside its budget.
const loadLabels = () => import('./labels-dialog');
const loadCertificate = () => import('./serial-dcr');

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
  const label = usePartOnPress(loadLabels);
  const number = usePartOnPress(loadCertificate);
  // The item that was chosen goes with the menu: the forms belong to the menu's button.
  const button = useRef<HTMLButtonElement>(null);
  const returnFocusTo = () => [button.current];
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
                    if (button.current !== null) label.open(button.current);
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
                    if (button.current !== null) number.open(button.current);
                  },
                },
              ]),
        ]}
      />
      {label.opened === undefined ? null : (
        <label.opened.part.LabelsDialog
          mode="either"
          entityId={entityId}
          labelKind="serial"
          ids={[serialId]}
          title={labels('printSerialTitle', { serial: serialNo })}
          intro={labels('printSerialIntro')}
          returnFocusTo={returnFocusTo}
          onClose={label.close}
        />
      )}
      {number.opened !== undefined && certificate !== undefined ? (
        <number.opened.part.CertificateDialog
          entityId={entityId}
          serials={[{ id: serialId, serialNo }]}
          current={certificate.current}
          returnFocusTo={returnFocusTo}
          onClose={number.close}
        />
      ) : null}
    </>
  );
}
