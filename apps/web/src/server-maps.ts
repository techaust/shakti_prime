import type { NextConfig } from 'next';
import { readdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

/**
 * Takes the server's source maps out of a build that Amplify's adapter packs. The adapter packs the
 * server's folder whole; with the maps (about 140 MB) it is over Amplify's 250 MB. It is put around
 * Sentry's own hook, so the maps are uploaded first: Sentry then deletes the browser's alone. The
 * adapter's command sets `NEXT_ADAPTER_PATH`; any other build keeps its maps.
 */
export function withoutServerMaps(
  next: NextConfig,
  env: Readonly<Record<string, string | undefined>> = process.env,
): NextConfig {
  if ((env.NEXT_ADAPTER_PATH ?? '') === '') return next;
  const uploaded = next.compiler?.runAfterProductionCompile;
  return {
    ...next,
    compiler: {
      ...next.compiler,
      runAfterProductionCompile: async (build) => {
        await uploaded?.(build);
        const server = resolve(build.projectDir, build.distDir, 'server');
        for (const file of await readdir(server, { recursive: true })) {
          if (file.endsWith('.map')) await rm(resolve(server, file));
        }
      },
    },
  };
}
