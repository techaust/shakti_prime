import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withoutServerMaps } from './server-maps';

describe('withoutServerMaps', () => {
  it('takes the server’s maps out of a build the adapter packs, once Sentry has them', async () => {
    const projectDir = mkdtempSync(join(tmpdir(), 'server-maps-'));
    try {
      const chunks = join(projectDir, '.next', 'server', 'chunks', 'ssr');
      const map = join(chunks, 'a.js.map');
      const browser = join(projectDir, '.next', 'static', 'b.js.map');
      mkdirSync(chunks, { recursive: true });
      mkdirSync(join(projectDir, '.next', 'static'), { recursive: true });
      for (const file of [map, join(chunks, 'a.js'), browser]) writeFileSync(file, 'x');
      const seen: boolean[] = [];
      const sentry = {
        compiler: {
          runAfterProductionCompile: () => {
            seen.push(existsSync(map));
            return Promise.resolve();
          },
        },
      };
      const { compiler } = withoutServerMaps(sentry, { NEXT_ADAPTER_PATH: '/adapter.js' });
      await compiler?.runAfterProductionCompile?.({ projectDir, distDir: '.next' });
      expect(seen).toEqual([true]);
      expect([map, join(chunks, 'a.js'), browser].map((file) => existsSync(file))).toEqual([
        false,
        true,
        true,
      ]);
    } finally {
      rmSync(projectDir, { recursive: true, force: true });
    }
  });

  it('leaves every other build as it is', () => {
    const next = { poweredByHeader: false };
    expect(withoutServerMaps(next, {})).toBe(next);
  });
});
