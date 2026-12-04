'use client';

import type { HandoverSignatureViewDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { formatDateTime } from '../../screens/format';
import { PhotoPlace } from '../files/photo-place';
import { useOpenFile } from '../files/use-open-file';
import { FailureMessage } from '../screens/failure';

/**
 * F3: the customer's signature beside the project's handover step: who signed, when, who recorded
 * it, where it was signed, and Open signature for a person who reads the file. The newest one
 * stands; an earlier one is kept and counted.
 */
export function HandoverSignature({ view }: { view: HandoverSignatureViewDto }) {
  const t = useTranslations('projects.signature');
  const file = useOpenFile();
  const { signature } = view;
  if (signature === null) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm" data-dynamic>
        {t('signedBy', {
          signer: signature.signerName,
          date: formatDateTime(signature.createdAt),
          name: signature.recordedByName ?? t('someone'),
        })}
      </span>
      {view.count > 1 ? (
        <span className="text-text-muted text-sm">{t('earlier', { count: view.count - 1 })}</span>
      ) : null}
      {signature.canOpen ? (
        <div className="flex flex-wrap items-center gap-2">
          <PhotoPlace capture={signature.capture} />
          <Button
            size="sm"
            variant="secondary"
            disabled={file.opening}
            onClick={() => {
              file.open(signature.fileId);
            }}
          >
            {t('open')}
          </Button>
        </div>
      ) : null}
      <FailureMessage failure={file.failure} />
    </div>
  );
}
