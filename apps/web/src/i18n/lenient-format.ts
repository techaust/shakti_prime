/** The formatter of compiled messages, as next-intl calls it. */
export interface CompiledFormat {
  (
    key: string,
    message: unknown,
    values: Record<string, unknown> | undefined,
    options: object,
  ): unknown;
  /** Whether a message can be read as its pattern; next-intl asks before it hands one out. */
  raw?: boolean;
}

/** The kinds of value in a compiled message (`@eloqnt/icu-minify`) that this file tells apart. */
const SELECT = 1;
const PLURAL = 2;
const ORDINAL = 3;
const NUMBER = 4;

/**
 * next-intl's formatter of compiled messages, reading the values its parser accepted: a count given
 * as text ("3") is a number, an empty value (null) shows nothing, and a sentence with a value left
 * out is an error, which next-intl logs and shows as nothing. On its own the small formatter writes
 * "null" and "undefined" into the sentence, and in development refuses a count given as text.
 */
export function lenient(format: CompiledFormat): CompiledFormat {
  const read: CompiledFormat = (key, message, values, options) => {
    if (!Array.isArray(message)) return format(key, message, values, options);
    // Each count that is not a number, as one: under a name of its own, since the same value can
    // also stand in the sentence as text.
    const counts: Record<string, number> = {};
    const given = values ?? {};
    const nodes = readable(message, given, counts);
    const all = new Proxy(
      { ...given, ...counts },
      {
        get: (target, name) => {
          if (!(name in target)) throw new Error(`Missing value "${String(name)}" in ${key}`);
          return target[name as string];
        },
      },
    );
    return format(key, nodes, all, options);
  };
  read.raw = format.raw === true;
  return read;
}

type Values = Readonly<Record<string, unknown>>;

/** The parts of a message with every empty value taken out and every count a number. */
function readable(nodes: readonly unknown[], values: Values, counts: Record<string, number>) {
  return nodes.map((node): unknown => {
    if (!Array.isArray(node)) return node;
    const [name, kind, choices] = node as [string, unknown, unknown];
    const value = values[name];
    if (node.length === 1) {
      const empty = value === null || value === undefined || value === false;
      return empty && name in values ? '' : node;
    }
    if (kind === SELECT) return [name, kind, branches(choices, values, counts)];
    if (kind === PLURAL || kind === ORDINAL || kind === NUMBER) {
      const isNumber = typeof value === 'number' || !(name in values);
      const as = isNumber ? name : `${name} as a number`;
      if (!isNumber) counts[as] = Number(value);
      if (kind === NUMBER) return [as, ...(node as unknown[]).slice(1)];
      // The exact choices (`=0`) are for a count that is there: an empty one is not "=0".
      return [as, kind, branches(choices, values, counts, `=${String(value)}`)];
    }
    // A date, which has no parts, or a tag with the parts inside it.
    return typeof kind === 'number' && kind > NUMBER
      ? node
      : [name, ...readable((node as unknown[]).slice(1), values, counts)];
  });
}

/** The choices of a plural or a select; `exact` is the one exact choice a plural may take. */
function branches(choices: unknown, values: Values, counts: Record<string, number>, exact = '') {
  return Object.fromEntries(
    Object.entries(choices as Values)
      .filter(([choice]) => exact === '' || !choice.startsWith('=') || choice === exact)
      .map(([choice, branch]) => [
        choice,
        Array.isArray(branch) ? readable(branch, values, counts) : branch,
      ]),
  );
}
