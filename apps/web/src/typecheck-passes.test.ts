import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// `pnpm typecheck` reads this workspace in two passes, since one no longer fits the memory CI has
// (docs/09-testing.md §7). The editor, Next.js and ESLint keep the one project, `tsconfig.json`:
// what it holds, the passes hold between them. What they import follows from these files and the
// options, so only the files each names itself are compared.
const WEB = fileURLToPath(new URL('..', import.meta.url));

/** What a project names itself, and the options it is checked with. */
function project(file: string): { files: string[]; options: ts.CompilerOptions } {
  const found = ts.getParsedCommandLineOfConfigFile(
    `${WEB}${file}`,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n'));
      },
    },
  );
  if (found === undefined) throw new Error(`${file} cannot be read`);
  expect(found.errors, file).toEqual([]);
  // Where the options were read from is the one thing that differs between the projects.
  const options = { ...found.options, configFilePath: undefined };
  return {
    files: found.fileNames.map((name) => relative(WEB, name).replaceAll('\\', '/')),
    options,
  };
}

const { scripts } = JSON.parse(readFileSync(`${WEB}package.json`, 'utf8')) as {
  scripts: Record<string, string>;
};

/** The projects `pnpm typecheck` checks, as its script names them, one after the other. */
const PASSES = (scripts.typecheck ?? '').split(' && ').map((step) => {
  const name = /^pnpm run (typecheck:[a-z]+)$/.exec(step)?.[1];
  const file = /^tsc --noEmit -p (tsconfig\.[a-z]+\.json)$/.exec(scripts[name ?? ''] ?? '')?.[1];
  if (file === undefined) throw new Error(`"${step}" is no pass of the typecheck`);
  return file;
});

describe('the two passes of the typecheck', () => {
  const whole = project('tsconfig.json');
  const passes = PASSES.map((file) => ({ file, ...project(file) }));

  it('checks every file of tsconfig.json in one of them', () => {
    const checked = new Set(passes.flatMap((pass) => pass.files));
    expect(whole.files.length).toBeGreaterThan(1000);
    expect(whole.files.filter((file) => !checked.has(file))).toEqual([]);
  });

  it('checks each on the options of tsconfig.json', () => {
    for (const pass of passes) expect(pass.options, pass.file).toEqual(whole.options);
  });

  it('gives each the declarations that no import brings', () => {
    const declarations = whole.files.filter((file) => file.endsWith('.d.ts'));
    for (const pass of passes) {
      expect(pass.files, pass.file).toEqual(
        expect.arrayContaining([...declarations, 'src/i18n/types.ts']),
      );
    }
  });
});
