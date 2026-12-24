import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FOLDER = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
let instead: string | undefined;

/** Where the migrations are: this package's own folder. */
export const migrationsFolder = (): string => instead ?? FOLDER;

/**
 * The tests' alone: a copy of the folder in its place, or the folder itself again. The rehearsal of
 * the clean start migrates databases of its own, where the scheduler's extension cannot be made.
 */
export function useMigrationsFolder(folder: string | undefined): void {
  instead = folder;
}
