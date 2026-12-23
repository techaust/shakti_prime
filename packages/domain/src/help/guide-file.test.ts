import { GUIDES, IdSchema } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { GUIDE_PRINTS, guideFileIds } from './guide-file';

const EDITION = 'a'.repeat(64);

describe('a role guide’s file ids', () => {
  it('are the same for the same company, guide and edition, and valid ids', () => {
    const ids = guideFileIds(1, 'store', EDITION);
    expect(guideFileIds(1, 'store', EDITION)).toEqual(ids);
    expect(ids).toHaveLength(GUIDE_PRINTS);
    for (const id of ids) expect(IdSchema.parse(id)).toBe(id);
  });

  it('never meet for another company, guide, edition or print', () => {
    const ids = [1, 2, 3, 4].flatMap((entityId) =>
      GUIDES.flatMap((guide) =>
        [EDITION, 'b'.repeat(64)].flatMap((edition) => guideFileIds(entityId, guide, edition)),
      ),
    );
    expect(new Set(ids).size).toBe(4 * GUIDES.length * 2 * GUIDE_PRINTS);
  });
});
