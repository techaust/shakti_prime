'use client';

import { Button, toast, useDeferredPart, useFocusTargets } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ComponentType,
} from 'react';
import { openFile } from '../../actions/files';
import { signInAfter } from '../screens/sign-in-after';
import { createPicture, viewOf, type SignFile, type ViewedFile } from './picture';
import type { PictureDialog } from './picture-dialog';
import { PictureFrame, PictureSteps, TOUCH } from './picture-frame';

export type { SignFile, ViewedFile } from './picture';

/** One file on its own. `sign` is `openFile` unless the screen names another action. */
export interface PictureProps {
  file: ViewedFile;
  sign?: SignFile;
}

/** Several files, one shown at a time: only the one shown is ever signed. */
export interface PictureViewerProps {
  files: readonly ViewedFile[];
  /** The place in `files` of the picture shown; the screen keeps it. */
  shown: number;
  onShow: (index: number) => void;
  sign?: SignFile;
}

const loadDialog = () => import('./picture-dialog').then((m) => m.PictureDialog);

/** Leaves for sign-in when the answer says the person's sign-in has ended, as `useQuery` does. */
function leaveIfSignedOut(error: string): void {
  const to = signInAfter(error, window.location.pathname);
  if (to !== undefined) window.location.assign(to);
}

/** `createPicture` for the file with this id, signed when it is shown and forgotten when it goes. */
export function usePicture(id: string | undefined, sign: SignFile) {
  const [picture] = useState(() => createPicture(sign, Date.now, leaveIfSignedOut));
  const shown = useSyncExternalStore(picture.subscribe, picture.shown, picture.shown);
  // Before the file is shown. A screen may write `sign` in place, new at each render: that alone
  // never signs again.
  useEffect(() => {
    picture.signWith(sign);
  }, [picture, sign]);
  useEffect(() => (id === undefined ? undefined : picture.show(id)), [picture, id]);
  return { picture, view: viewOf(shown, id) };
}

/**
 * One picture from the file store. The screen says what it shows (`alt`) and how its file is
 * opened. It is signed when this part is put on a page, so a screen puts only the pictures there
 * that the person asked to see.
 */
export function Picture({ file, sign = openFile }: PictureProps) {
  const { picture, view } = usePicture(file.id, sign);
  return (
    <PictureFrame
      id={file.id}
      alt={file.alt}
      view={view}
      events={picture}
      sign={sign}
      className="aspect-4/3"
    />
  );
}

/**
 * Pictures of one thing, one at a time: "Picture 2 of 6", Previous, Next, and See it larger. Only
 * the picture shown is signed, never the next one ahead: opening a customer's paper is recorded.
 */
export function PictureViewer({ files, shown, onShow, sign = openFile }: PictureViewerProps) {
  const t = useTranslations('pictureViewer');
  const common = useTranslations('common');
  const file = files[shown];
  const { picture, view } = usePicture(file?.id, sign);
  const dialog = useDeferredPart(loadDialog);
  const [Larger, setLarger] = useState<ComponentType<ComponentProps<typeof PictureDialog>>>();
  const [open, setOpen] = useState(false);
  const places = useFocusTargets<'larger' | 'frame'>();
  if (file === undefined) return null;

  const seeLarger = () => {
    dialog.request(
      places.get('larger'),
      (part) => {
        picture.reopen();
        setLarger(() => part);
        setOpen(true);
      },
      () => {
        toast.error(common('openFailed'));
      },
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <PictureFrame
        id={file.id}
        alt={file.alt}
        view={view}
        events={picture}
        sign={sign}
        frameRef={places.ref('frame')}
        className="aspect-4/3"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PictureSteps shown={shown} total={files.length} onShow={onShow} />
        <Button
          ref={places.ref('larger')}
          variant="secondary"
          className={TOUCH}
          pending={dialog.pending}
          disabled={view.step === 'document' || view.step === 'failed'}
          onClick={seeLarger}
        >
          {t('seeLarger')}
        </Button>
      </div>
      {Larger !== undefined && open ? (
        <Larger
          files={files}
          file={file}
          shown={shown}
          onShow={onShow}
          view={view}
          events={picture}
          sign={sign}
          onClose={() => {
            setOpen(false);
          }}
          returnFocusTo={() => [places.get('larger'), places.get('frame')]}
        />
      ) : null}
    </div>
  );
}
