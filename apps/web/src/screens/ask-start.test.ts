import type { PermissionKey } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { startQuestions } from './ask-start';

const holding =
  (...keys: PermissionKey[]) =>
  (key: PermissionKey) =>
    keys.includes(key);

describe('the questions Ask offers to begin with', () => {
  it('are only those a lookup answers under the person’s grants', () => {
    expect(startQuestions(holding('knowledge.vault.read.staff'))).toEqual(['item', 'rule', 'file']);
    const withLeads = startQuestions(holding('knowledge.vault.read.staff', 'crm.lead.read'));
    expect(withLeads).toContain('salesThisMonth');
    expect(withLeads).not.toContain('dealerCredit');
  });

  it('are at most four, the files’ own two among them', () => {
    const all = startQuestions(() => true);
    expect(all).toHaveLength(4);
    expect(all[0]).toBe('dealerCredit');
    expect(all.slice(-2)).toEqual(['rule', 'file']);
  });
});
