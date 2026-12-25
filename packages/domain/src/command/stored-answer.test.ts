import { describe, expect, it } from 'vitest';
import type { AnyCommand } from './define-command';
import { commands, getCommand } from './registry';
import { storedAnswer } from './run-command';

/** The company of the call made again, and one the person has lost since the first answer. */
const MINE = 1;
const LOST = 2;

/** A name of an answer that holds a company, or several. */
const holdsCompany = (name: string) => /^entity_?ids?$/i.test(name);

/** What a schema is made of, as far as an answer is walked through. */
interface Def {
  type: string;
  shape?: Record<string, Schema>;
  element?: Schema;
  valueType?: Schema;
  innerType?: Schema;
  options?: Schema[];
  items?: Schema[];
  out?: Schema;
  getter?: () => Schema;
}
interface Schema {
  def: Def;
}

/** What stands under a schema that only says whether a value may be missing. */
const bare = ({ def }: Schema): Def => (def.innerType === undefined ? def : bare(def.innerType));

/**
 * An answer of the schema's shape for every place it can hold a company, as deep as that is, with
 * nothing else in it: `at` stands there.
 */
function answersWith(schema: Schema, at: number): unknown[] {
  const { shape, element, valueType, options, items, out, getter } = bare(schema);
  if (shape !== undefined) {
    return Object.entries(shape).flatMap(([name, of]) =>
      holdsCompany(name)
        ? [{ [name]: bare(of).type === 'array' ? [MINE, at] : at }]
        : answersWith(of, at).map((inner) => ({ [name]: inner })),
    );
  }
  if (element !== undefined) return answersWith(element, at).map((one) => [one]);
  if (valueType !== undefined) return answersWith(valueType, at).map((v) => ({ v }));
  if (out !== undefined) return answersWith(out, at);
  if (getter !== undefined) return answersWith(getter(), at);
  return [...(options ?? []), ...(items ?? [])].flatMap((one) => answersWith(one, at));
}
const answersOf = (command: AnyCommand, at: number) =>
  answersWith(command.output as unknown as Schema, at);

const all = Object.keys(commands).map((name) => getCommand(name));

const refusalOf = (command: AnyCommand, answer: unknown) => {
  try {
    storedAnswer(command, [MINE], answer, undefined);
    return 'told';
  } catch (error) {
    return (error as { code?: string }).code;
  }
};

describe('the first answer of a call made again', () => {
  const places = all.flatMap((command) =>
    answersOf(command, LOST).map((answer) => ({ command, answer })),
  );

  it('is refused for every command that holds a company the person has lost, however deep', () => {
    const told = places
      .filter(({ command, answer }) => refusalOf(command, answer) !== 'forbidden')
      .map(({ command, answer }) => `${command.name} ${JSON.stringify(answer)}`);
    expect(told).toEqual([]);
  });

  it('is not refused for the company it is of', () => {
    const refused = all.flatMap((command) =>
      answersOf(command, MINE).filter((answer) => refusalOf(command, answer) === 'forbidden'),
    );
    expect(refused).toEqual([]);
  });

  it('is looked through in the depth of the answers there are', () => {
    // The answer of Confirm holds its company in the order, not beside it.
    const confirm = places.filter(({ command }) => command.name === 'sales.order.confirm');
    expect(confirm.map(({ answer }) => answer)).toContainEqual({ order: { entityId: LOST } });
    expect(places.length).toBeGreaterThan(300);
  });
});
