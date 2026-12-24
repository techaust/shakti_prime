// What a database address names, for the tools that must know where they write before they connect.
// Pure: it reads no environment and opens nothing.

/** The names this machine goes by in an address. */
export const THIS_MACHINE: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
]);

/**
 * A database address read as the driver will use it, or undefined. postgres.js takes `a,b` as two
 * hosts, and lets an address's own settings (`?host=…`) name another host than the one that stands
 * before them, so an address with either says nothing about where it leads and is not read at all.
 */
export function plainAddress(address: string): URL | undefined {
  if (/[?#,\s]/.test(address) || address.indexOf('@') !== address.lastIndexOf('@'))
    return undefined;
  try {
    const url = new URL(address);
    return /^postgres(ql)?:$/.test(url.protocol) ? url : undefined;
  } catch {
    return undefined;
  }
}

/** A Supabase project ref: twenty lower-case letters. */
export const PROJECT_REF = /^[a-z]{20}$/;

/**
 * The Supabase project an address names: the host `db.<ref>.supabase.co`, or the pooler's user
 * `<role>.<ref>`. Undefined for any other address.
 */
export function supabaseProjectRef(url: URL): string | undefined {
  const direct = /^db\.([a-z]+)\.supabase\.co$/.exec(url.hostname);
  if (direct?.[1] !== undefined) return direct[1];
  if (url.hostname.endsWith('.pooler.supabase.com')) {
    const ref = decodeURIComponent(url.username).split('.')[1];
    if (ref !== undefined && PROJECT_REF.test(ref)) return ref;
  }
  return undefined;
}
