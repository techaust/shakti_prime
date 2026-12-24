'use client';

import { Dialog, DialogContent, DialogTitle, type ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { stepOfKey, type PictureView, type SignFile, type ViewedFile } from './picture';
import { PictureFrame, PictureSteps, type PictureEvents } from './picture-frame';

/**
 * The shown picture as large as the window allows. Its code is fetched when See it larger is
 * pressed. It draws the page's own picture, so opening it signs nothing while the address is young.
 */
export function PictureDialog({
  files,
  file,
  shown,
  onShow,
  view,
  events,
  sign,
  onClose,
  returnFocusTo,
}: {
  files: readonly ViewedFile[];
  file: ViewedFile;
  shown: number;
  onShow: (index: number) => void;
  view: PictureView;
  events: PictureEvents;
  sign: SignFile;
  onClose: () => void;
  returnFocusTo: ReturnFocusTo;
}) {
  const t = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        closeLabel={t('close')}
        returnFocusTo={returnFocusTo}
        aria-describedby={undefined}
        className="h-dvh max-w-5xl"
        onKeyDown={(event) => {
          const step = stepOfKey(event);
          if (step === 0 || files[shown + step] === undefined) return;
          event.preventDefault();
          onShow(shown + step);
        }}
      >
        <DialogTitle className="pr-10">{file.alt}</DialogTitle>
        <PictureFrame
          id={file.id}
          alt={file.alt}
          view={view}
          events={events}
          sign={sign}
          className="min-h-48 flex-1"
        />
        <PictureSteps shown={shown} total={files.length} onShow={onShow} />
      </DialogContent>
    </Dialog>
  );
}
