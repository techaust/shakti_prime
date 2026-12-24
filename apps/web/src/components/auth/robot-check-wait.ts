/** How long a form waits before it says that the check may need an answer. */
export const CHECK_SLOW_AFTER_MS = 3_000;
/** How long a form waits at most; it then goes as it is, and the server decides. */
export const CHECK_GIVE_UP_AFTER_MS = 10_000;
const LOOK_EVERY_MS = 100;

/**
 * Waits for the robot check's answer: the answer itself at once when it is there, or as soon as it
 * comes, and `undefined` when none came in time. A person quicker than a check they cannot see is
 * then not refused. It only waits: what an answer is worth, and a form without one, is decided by
 * the server (`verifyTurnstile`). Stopped by `signal`, it looks no more and answers `undefined`.
 */
export async function robotCheckAnswer(
  read: () => string | undefined,
  onSlow: () => void,
  signal?: AbortSignal,
): Promise<string | undefined> {
  const started = Date.now();
  let told = false;
  for (;;) {
    if (signal?.aborted === true) return undefined;
    const answer = read();
    if (answer !== undefined && answer !== '') return answer;
    const waited = Date.now() - started;
    if (waited >= CHECK_GIVE_UP_AFTER_MS) return undefined;
    if (!told && waited >= CHECK_SLOW_AFTER_MS) {
      told = true;
      onSlow();
    }
    await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
  }
}
