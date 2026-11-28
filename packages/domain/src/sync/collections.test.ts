import { SYNC_COLLECTIONS, SYNC_RECORD_SCHEMAS } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { isRegistered } from '../command/registry';
import { pushableCommand, SYNC_REGISTRY } from './collections';

describe('the sync collections registry', () => {
  it('names each collection of the contract once, with its record and a code of its own', () => {
    const names = SYNC_REGISTRY.map((c) => c.collection);
    expect(new Set(names).size).toBe(names.length);
    for (const spec of SYNC_REGISTRY) {
      expect(SYNC_COLLECTIONS).toContain(spec.collection);
      expect(spec.record).toBe(SYNC_RECORD_SCHEMAS[spec.collection]);
      expect(spec.code).toMatch(/^[a-z]{2}[0-9]{1,3}$/);
      expect(spec.scope.length).toBeGreaterThan(20);
    }
    const codes = SYNC_REGISTRY.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(Object.keys(SYNC_RECORD_SCHEMAS).sort()).toEqual([...names].sort());
  });

  it('reads reference data first and each record after the one it hangs from', () => {
    const at = (name: string) => SYNC_REGISTRY.findIndex((c) => c.collection === name);
    expect(at('reference')).toBe(0);
    expect(at('projects')).toBeLessThan(at('project_milestones'));
    expect(at('projects')).toBeLessThan(at('customer_sites'));
  });

  it('lets a phone push only commands of the registry, each listed once, with a rule to follow', () => {
    const names = SYNC_REGISTRY.flatMap((c) => c.commands.map((s) => s.command.name));
    expect(new Set(names).size).toBe(names.length);
    for (const collection of SYNC_REGISTRY) {
      for (const spec of collection.commands) {
        expect(isRegistered(spec.command)).toBe(true);
        expect(collection.conflict).not.toBe('none');
        // A field merge belongs to a collection that merges fields, and only there.
        expect(spec.merge !== undefined).toBe(collection.conflict === 'fields');
      }
    }
    expect(pushableCommand('projects.milestone.complete')?.collection.collection).toBe(
      'project_milestones',
    );
    expect(pushableCommand('projects.project.cancel')).toBeUndefined();
    expect(pushableCommand('admin.user.suspend')).toBeUndefined();
  });

  describe("crm.site.upsert's field merge", () => {
    const merge = pushableCommand('crm.site.upsert')?.spec.merge;
    const input = {
      entityId: 2,
      accountId: '01990000-0000-7000-8000-000000000d01',
      siteId: '01990000-0000-7000-8000-000000000d02',
      type: 'borewell',
      village: 'north village',
      location: null,
    };
    const at = '2026-11-24T06:00:00.000Z';

    it("dates every field the edit sets at the person's time, and nothing else", () => {
      expect(merge?.dated(input, at)).toEqual({
        ...input,
        editedAt: { type: at, village: at, location: at },
      });
    });

    it('reads the fields the server kept from the answer', () => {
      expect(merge?.newerOnServer({ newerOnServer: ['pin', 'village'] })).toEqual([
        'pin',
        'village',
      ]);
      expect(merge?.newerOnServer({ siteId: input.siteId })).toEqual([]);
    });
  });
});
