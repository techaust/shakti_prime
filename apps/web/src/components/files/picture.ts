import type { ActionResult } from '../../actions/result';
import { settle } from '../screens/settle';
import type { CommandFailure } from '../screens/use-command';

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

/** How old an address may be when its picture is opened again: under the store's 15 minutes. */
export const RESIGN_AFTER_MS = 10 * 60 * 1000;

/** What stands in a picture's place. */
export type PictureView =
  | { step: 'signing' }
  /** `drawn` once the browser has it; until then its loading shape shows. */
  | { step: 'picture'; url: string; drawn: boolean }
  /** A file that is no picture, a PDF: it opens in a tab of its own. */
  | { step: 'document' }
  /**
   * `failure` when the action refused, `lost` when no answer came from it, `mayBeDocument` when
   * nobody said what the file is and it was never drawn; else the picture is damaged or gone.
   */
  | { step: 'failed'; failure?: CommandFailure; lost?: true; mayBeDocument: boolean };

const SIGNING: PictureView = { step: 'signing' };

/** The file shown and what stands in its place. A new object for each change, so React sees it. */
export interface PictureShown {
  id: string | undefined;
  view: PictureView;
}

/** The view of `id`: while the page still holds another file's, that one's is never shown for it. */
export function viewOf(shown: PictureShown, id: string | undefined): PictureView {
  return shown.id === id ? shown.view : SIGNING;
}

/**
 * One picture's place on a page, apart from React so its rules are tested without a browser. The
 * file is signed when it is shown and never before; its address lives here alone, and only until
 * the place shows another file or goes.
 */
export function createPicture(
  first: SignFile,
  now: () => number,
  /** Told of each refusal: an ended sign-in goes to sign-in. */
  onRefused: (error: string) => void,
) {
  let sign = first;
  let state: PictureShown = { id: undefined, view: SIGNING };
  let signedAt = 0;
  let kind: string | undefined;
  /** The browser drew this file before, so it is a picture whoever named its kind. */
  let wasDrawn = false;
  /** The address was signed again for a failure: the next failure is the file's own. */
  let signedAgain = false;
  let refusals = 0;
  /** Counts the signings: the answer of an earlier one comes too late to be shown. */
  let turn = 0;
  const readers = new Set<() => void>();

  function change(view: PictureView): void {
    set({ ...state, view });
  }

  function set(next: PictureShown): void {
    state = next;
    for (const read of readers) read();
  }

  async function signNow(id = state.id): Promise<void> {
    if (id === undefined) return;
    turn += 1;
    const mine = turn;
    signedAt = now();
    set({ id, view: SIGNING });
    const result = await settle(() => sign(id));
    if (mine !== turn) return;
    if (!result.ok) {
      const { error, reference } = result;
      // The server never fails without a reference: this is `settle()`'s word for a lost answer.
      if (error === 'internal' && reference === undefined) {
        change({ step: 'failed', lost: true, mayBeDocument: false });
        return;
      }
      refusals += 1;
      change({
        step: 'failed',
        failure: { error, reference, attempt: refusals },
        mayBeDocument: false,
      });
      onRefused(error);
      return;
    }
    kind = result.data.contentType;
    if (kind !== undefined && !kind.startsWith('image/')) change({ step: 'document' });
    else change({ step: 'picture', url: result.data.url, drawn: false });
  }

  function close(): void {
    turn += 1;
    set({ id: undefined, view: SIGNING });
  }

  return {
    shown: () => state,
    /** Calls `read` after each change; answers what stops it. */
    subscribe: (read: () => void) => {
      readers.add(read);
      return () => {
        readers.delete(read);
      };
    },
    /** The screen's latest way to open a file; a new one signs nothing by itself. */
    signWith: (next: SignFile) => {
      sign = next;
    },
    /** Shows a file; answers what takes it away again, its address with it. */
    show: (id: string) => {
      signedAgain = false;
      wasDrawn = false;
      void signNow(id);
      return close;
    },
    /** The picture is opened again (larger): an address that may lapse soon is signed again. */
    reopen: () => {
      if (state.view.step === 'picture' && now() - signedAt >= RESIGN_AFTER_MS) void signNow();
    },
    /** The browser has the picture behind this address: a later failure is a lapse again. */
    drawn: (url: string) => {
      const { view } = state;
      if (view.step !== 'picture' || view.url !== url || view.drawn) return;
      signedAgain = false;
      wasDrawn = true;
      change({ ...view, drawn: true });
    },
    /**
     * The browser could not draw what is behind this address. It is signed again once, as the
     * address may have lapsed. A fresh address of a file nobody named the kind of fails at once,
     * since each signing of a customer's paper is recorded: it is most likely a document, unless
     * it was drawn before.
     */
    broken: (url: string) => {
      const { view } = state;
      if (view.step !== 'picture' || view.url !== url) return;
      const fresh = now() - signedAt < RESIGN_AFTER_MS;
      if (signedAgain || (kind === undefined && fresh)) {
        change({ step: 'failed', mayBeDocument: kind === undefined && !wasDrawn });
        return;
      }
      signedAgain = true;
      void signNow();
    },
    /** Try again: signed once more, and a picture that still fails says so at once. */
    again: () => {
      signedAgain = true;
      void signNow();
    },
  };
}

/** What opening a file in a tab needs of the browser. */
export interface TabBrowser {
  open: (url: string, target: string) => TabWindow | null;
  location: { assign: (url: string) => void };
}
interface TabWindow {
  opener: unknown;
  location: { href: string };
  close: () => void;
}

/**
 * Opens a file in a new tab by the screen's own `sign`; answers the refusal, if there is one. It
 * is what `useOpenFile()` does, which opens by `openFile` alone and so refuses a customer's paper.
 * The tab opens at the press, before anything is waited for, so no pop-up blocker stops it.
 */
export async function openInTab(
  id: string,
  sign: SignFile,
  browser: TabBrowser,
): Promise<Omit<CommandFailure, 'attempt'> | undefined> {
  const tab = browser.open('about:blank', '_blank');
  if (tab !== null) tab.opener = null;
  const result = await settle(() => sign(id));
  if (!result.ok) {
    tab?.close();
    return { error: result.error, reference: result.reference };
  }
  if (tab === null) browser.location.assign(result.data.url);
  else tab.location.href = result.data.url;
  return undefined;
}

/** Where Left and Right lead in the dialog; a key with a modifier is the browser's own. */
export function stepOfKey(event: {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}): -1 | 0 | 1 {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return 0;
  if (event.key === 'ArrowLeft') return -1;
  return event.key === 'ArrowRight' ? 1 : 0;
}
