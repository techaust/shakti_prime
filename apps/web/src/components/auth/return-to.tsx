/** The screen a sign-in form returns to, sent with the form; the action checks it again. */
export function ReturnTo({ path }: { path: string | undefined }) {
  return path === undefined ? null : <input type="hidden" name="returnTo" value={path} />;
}

/** The code page's address, for the app's code or a backup code, keeping where the person goes. */
export function codePagePath(use: 'app' | 'backup', returnTo: string | undefined): string {
  const query = new URLSearchParams();
  if (use === 'backup') query.set('use', 'backup');
  if (returnTo !== undefined) query.set('returnTo', returnTo);
  const text = query.toString();
  return text === '' ? '/two-factor' : `/two-factor?${text}`;
}
