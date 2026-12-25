'use client';

import { Button } from '@shakti/ui';
import { PhotoIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { CameraDialog, useScannedCodes } from '../../../screens/scan/scan-field';
import { newSerialResolver } from '../../../screens/scan/scan-state';
import { useFieldFailure } from '../../screens/failure';
import { SaveFailure } from '../../screens/save-failure';
import { SerialEntry } from '../serial-entry';
import { useSerialFailure } from '../use-serial-failure';
import { COUNT_FORM, useSaveCount, type SerialCountProps } from './use-save-count';

/** The serial numbers found in the bin, by the camera, a handheld scanner or typed. */
export function SerialCount({ onRemoved, ...props }: Omit<SerialCountProps, 'onAgain'>) {
  const t = useTranslations('inventory.counts.sheet');
  const { row } = props;
  const { save, failure } = useSaveCount(props);
  const { fieldError, formFailure } = useFieldFailure(useSerialFailure(failure), ['serialNos']);
  const [codes, setCodes] = useState<string[]>([...(row.serialNos ?? [])]);
  const [camera, setCamera] = useState(false);
  const cameraButton = useRef<HTMLButtonElement>(null);
  const scan = useScannedCodes({
    codes,
    onCodesChange: setCodes,
    resolve: newSerialResolver(row.serialPattern),
  });
  return (
    <>
      <SerialEntry
        id="count-serial"
        codes={codes}
        scan={scan}
        error={fieldError('serialNos')}
        onRemoved={(left) => {
          setCodes(left);
          onRemoved();
        }}
      >
        <div>
          <Button
            ref={cameraButton}
            variant="secondary"
            onClick={() => {
              setCamera(true);
            }}
          >
            <PhotoIcon aria-hidden />
            {t('scan')}
          </Button>
        </div>
      </SerialEntry>
      <form
        id={COUNT_FORM}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          // One scanned a moment ago may still be waiting its turn.
          void scan.all().then((all) => {
            if (all !== undefined) save({ serialNos: all });
          });
        }}
      >
        <p className="text-text-muted">{t('serialsSoFar', { count: codes.length })}</p>
        <SaveFailure failure={formFailure} />
      </form>
      {camera ? (
        <CameraDialog
          returnFocusTo={() => [cameraButton.current]}
          onClose={() => {
            setCamera(false);
          }}
          onCode={(code) => void scan.take(code)}
        />
      ) : null}
    </>
  );
}
