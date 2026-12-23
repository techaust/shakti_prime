'use client';

import type { ActionResult } from '../../actions/result';

/**
 * How a picture's file is opened: `openFile` for most, `openDocument` for a customer's paper, whose
 * opening is recorded. It answers a signed address that lasts `PRESIGN_SECONDS`, and the file's
 * kind where the action knows it; without a kind the file is tried as a picture.
 */
export type SignFile = (id: string) => Promise<ActionResult<{ url: string; contentType?: string }>>;

/** One file to draw. `alt` comes from the screen, which knows what the picture shows. */
export interface ViewedFile {
  id: string;
  alt: string;
}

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
