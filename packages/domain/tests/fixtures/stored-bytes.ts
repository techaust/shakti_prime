import { memoryFileStore, type FileStore } from '../../src/ports/file-store';

/**
 * A store that holds whatever file a command is given, for the suites that prove a command's
 * record and its rights and store no bytes: asked for the file the input names, it answers with the
 * size and SHA-256 the input names. What happens when the store holds others, or none, is proved in
 * `tests/commands/stored-files.test.ts`, on a store of its own.
 */
export function storeHolding(input: unknown): FileStore {
  const given = (typeof input === 'object' && input !== null ? input : {}) as Record<
    string,
    unknown
  >;
  const file = (given.stored ?? given) as {
    bucket?: string;
    size?: number;
    sha256?: string;
  };
  return {
    ...memoryFileStore(file.bucket),
    head: () =>
      Promise.resolve(
        file.size === undefined
          ? undefined
          : { size: file.size, sha256: file.sha256, contentType: undefined },
      ),
  };
}
