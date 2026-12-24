/** How long a file's address is taken as good; the server signs it for 15 minutes. */
const ADDRESS_MS = 14 * 60_000;

/** `MediaError.MEDIA_ERR_NETWORK`: the file was playing, or loading, and stopped coming. */
const NETWORK = 2;

/**
 * What a player's error means (`HTMLMediaElement.error`): `renew`, the address ran out or the
 * connection dropped, so a new address is asked for and the file goes on from where it was;
 * `stopped`, the new address got no further, so the person is told and presses Play again;
 * `unplayable`, the browser cannot play this kind of file. An address that ran out before the file
 * began to load reads as a kind the browser does not know, so its age is asked first.
 */
export function playerError(error: {
  code: number | undefined;
  /** Milliseconds since the address was given. */
  age: number;
  /** Seconds played now, and when the address was last renewed; undefined before that. */
  at: number;
  renewedAt: number | undefined;
}): 'renew' | 'stopped' | 'unplayable' {
  if (error.code !== NETWORK && error.age < ADDRESS_MS) return 'unplayable';
  return error.renewedAt === undefined || error.at > error.renewedAt ? 'renew' : 'stopped';
}
