import type { Uploader } from './uploader';

/*
 * F5: one uploader for the app's whole run, not one per opening of the app. A lock or a sign-out
 * takes the open screens away (and their upload loop) while a run may still be in a PUT; the next
 * opening's loop finds the same uploader, so its run waits for that one to end and only one runs.
 * Another person signing in gets an uploader of their own; the one before is stopped for good.
 */

let kept: { owner: string; uploader: Uploader; hooks: { onLanded: () => void } } | undefined;

/**
 * The uploader for `owner`, made by `make` the first time. `onLanded` is this opening's (the sync
 * engine of the screens now open); the uploader calls the latest one given.
 */
export function appUploader(
  owner: string,
  onLanded: () => void,
  make: (onLanded: () => void) => Uploader,
): Uploader {
  if (kept?.owner !== owner) {
    kept?.uploader.retire();
    const hooks = { onLanded };
    kept = {
      owner,
      hooks,
      uploader: make(() => {
        hooks.onLanded();
      }),
    };
  }
  kept.hooks.onLanded = onLanded;
  return kept.uploader;
}

/** Forgets the uploader, for good: the phone is emptied (and tests start each case from none). */
export function forgetAppUploader(): void {
  kept?.uploader.retire();
  kept = undefined;
}
