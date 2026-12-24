import ts from 'typescript';

// Every class name the app writes is one its own theme makes (`tailwind.config.js`). A name the
// theme does not make does nothing on the phone and says nothing: the camera's box had `h-80`,
// which is no size of the app, so it had no height and showed no picture.

interface Files {
  readdirSync(path: string, options: { recursive: true }): string[];
  readFileSync(path: string, encoding: 'utf8'): string;
}
/** Tailwind's own list of what a theme makes, which has no types here. */
interface TailwindContext {
  getClassOrder(classes: readonly string[]): [name: string, place: unknown][];
}
type GenerateRules = (
  names: Set<string>,
  context: TailwindContext,
) => [unknown, { toString(): string }][];

const files = jest.requireActual('node:fs') as Files;
const { createContext } = jest.requireActual('tailwindcss/lib/lib/setupContextUtils') as {
  createContext: (config: unknown) => TailwindContext;
};
const { generateRules } = jest.requireActual('tailwindcss/lib/lib/generateRules') as {
  generateRules: GenerateRules;
};
const resolveConfig = jest.requireActual('tailwindcss/resolveConfig') as (c: unknown) => unknown;
const config = jest.requireActual('../tailwind.config.js') as { default: unknown };
const theme = createContext(resolveConfig(config.default));

const unknown = (names: readonly string[]): string[] =>
  theme.getClassOrder(names).flatMap(([name, place]) => (place === null ? [name] : []));

/** The class names an attribute may give, through its conditions; anything else cannot be read. */
function classesOf(node: ts.Expression): string[] {
  const names = (text: string) => text.split(/\s+/).filter((name) => name !== '');
  if (ts.isStringLiteralLike(node)) return names(node.text);
  if (ts.isParenthesizedExpression(node)) return classesOf(node.expression);
  if (ts.isConditionalExpression(node)) {
    return [...classesOf(node.whenTrue), ...classesOf(node.whenFalse)];
  }
  if (ts.isTemplateExpression(node)) {
    return [
      ...names(node.head.text),
      ...node.templateSpans.flatMap((s) => [...classesOf(s.expression), ...names(s.literal.text)]),
    ];
  }
  throw new Error(`write the class names where they are used: ${node.getText()}`);
}

/** The class names of a file's elements, each list with the element that carries it. */
function elementsOf(path: string, source = files.readFileSync(path, 'utf8')) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: { classes: string[]; tag: string; holds: string }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && /[cC]lassName$/.test(node.name.getText())) {
      const value = node.initializer;
      const expression =
        value === undefined
          ? undefined
          : ts.isJsxExpression(value)
            ? value.expression
            : (value as ts.Expression);
      if (expression !== undefined) {
        found.push({
          classes: classesOf(expression),
          tag: node.parent.parent.tagName.getText(),
          holds: node.parent.parent.parent.getText(),
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const screens = ['app', 'src'].flatMap((folder) =>
  files
    .readdirSync(folder, { recursive: true })
    .filter((name) => name.endsWith('.tsx') && !name.includes('.test.'))
    .map((name) => `${folder}/${name}`),
);

describe("the app's class names", () => {
  it('are all made by its own theme', () => {
    const lost = screens.flatMap((path) =>
      elementsOf(path).flatMap(({ classes }) => unknown(classes).map((name) => `${path}: ${name}`)),
    );
    expect(lost).toEqual([]);
  });

  it('are read from every way they are written, so a lost one is found', () => {
    const source = '<View className={`p-4 h-80 ${on ? "bg-text" : "bg-nope"} flex-1`} />';
    const [element] = elementsOf('one.tsx', source);
    expect(element?.classes).toEqual(['p-4', 'h-80', 'bg-text', 'bg-nope', 'flex-1']);
    expect(unknown(element?.classes ?? [])).toEqual(['h-80', 'bg-nope']);
    expect(() => elementsOf('two.tsx', '<View className={shade} />')).toThrow(
      'where they are used',
    );
  });

  it('give whatever can be pressed 44 px of height or more', () => {
    const TALL = ['min-h-control', 'min-h-bar'];
    const tall = (classes: readonly string[]) =>
      classes.some((name) => TALL.includes(name)) ||
      // A card's 16 px above and below its first line of 24.
      classes.includes('p-4') ||
      // The whole ground behind a sheet.
      (classes.includes('absolute') && classes.includes('inset-0'));
    const low = screens
      .filter((path) => !path.startsWith('src/test/'))
      .flatMap((path) =>
        elementsOf(path)
          .filter(({ tag, classes }) => tag === 'Pressable' && !tall(classes))
          .map(({ classes }) => `${path}: ${classes.join(' ')}`),
      );
    expect(low).toEqual([]);
    const css = generateRules(new Set(TALL), theme).map(([, rule]) => rule.toString());
    const heights = css.map((rule) => Number(/min-height: (\d+)px/.exec(rule)?.[1]));
    expect(heights).toHaveLength(2);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  });

  it("give a height to the camera's picture, the one every screen that takes a photo shows", () => {
    const box = elementsOf('src/capture/device.tsx')
      .filter(({ holds }) => holds.includes('<CameraView'))
      .at(-1);
    const css = generateRules(new Set(box?.classes), theme).map(([, rule]) => rule.toString());
    // The width is the screen's, so a shape gives the height.
    expect(css.join('\n')).toMatch(/(^|\s)(height|aspect-ratio): (?!0|auto)/);
  });
});
