import type { Guide } from '@shakti/contracts';
import { createHash } from 'node:crypto';

/*
 * A role guide's PDF (HP1, ADR 0009): one `role_guide` file per company, guide and edition. An
 * edition is the hash of the guide as it prints (its words, template, styles and fonts, worked out
 * in the web app, which holds them), so an unchanged guide is found again and a changed one is
 * printed once.
 */

/**
 * How many times one edition can be printed for a company: once, and again each time an earlier
 * edition comes back after another replaced it (a release taken back), whose file is gone, or the
 * environment keeps its files in another bucket.
 */
export const GUIDE_PRINTS = 50;

/**
 * The ids an edition's files take for a company, in the order they are used: UUIDs of version 7's
 * shape made from a SHA-256 of the company, the guide, the edition and the print. The same edition
 * always gives the same ids, so two people asking at once ask for one file.
 */
export function guideFileIds(entityId: number, guide: Guide, edition: string): string[] {
  return Array.from({ length: GUIDE_PRINTS }, (_, print) => {
    const hash = createHash('sha256')
      .update(`role_guide:${String(entityId)}:${guide}:${edition}:${String(print)}`)
      .digest('hex');
    const variant = ((Number.parseInt(hash.charAt(15), 16) & 0x3) | 0x8).toString(16);
    return [
      hash.slice(0, 8),
      hash.slice(8, 12),
      `7${hash.slice(12, 15)}`,
      `${variant}${hash.slice(16, 19)}`,
      hash.slice(19, 31),
    ].join('-');
  });
}
