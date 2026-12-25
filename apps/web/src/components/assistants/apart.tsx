import type { ReactNode } from 'react';

/**
 * For `t.rich`: a name people gave a file or a rule, set apart inside a sentence, so that one
 * written from right to left does not turn the words after it round.
 */
export const apart = { name: (chunks: ReactNode) => <bdi>{chunks}</bdi> };
