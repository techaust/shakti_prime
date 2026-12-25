import {
  SYNC_COLLECTIONS,
  SYNC_RECORD_SCHEMAS,
  SYNC_REFUSALS,
  isSyncCommandName,
} from '@shakti/contracts';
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
    expect(at('attendance_sites')).toBeLessThan(at('attendance_events'));
  });

  it('lets a phone push only commands of the registry, each listed once, with a rule to follow', () => {
    const names = SYNC_REGISTRY.flatMap((c) => c.commands.map((s) => s.command.name));
    expect(new Set(names).size).toBe(names.length);
    for (const collection of SYNC_REGISTRY) {
      for (const spec of collection.commands) {
        expect(isRegistered(spec.command)).toBe(true);
        expect(collection.conflict).not.toBe('none');
        // A field merge belongs to a command that merges fields, and only there.
        const { name } = spec.command;
        const rule = isSyncCommandName(name) ? SYNC_REFUSALS[name].rule : undefined;
        expect(spec.merge !== undefined).toBe(rule === 'fields');
        // Its collection's rule, or a transition among edits that merge by field.
        expect([collection.conflict, 'state']).toContain(rule);
      }
    }
    // The list of what each is refused for has them all, and none that no phone may push.
    expect(Object.keys(SYNC_REFUSALS).sort()).toEqual(names.sort());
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

    it('dates only the fields the person changed, as the phone names them', () => {
      // `type` rides along unchanged, as the contract asks for it: it is not dated, so not applied.
      expect(merge?.dated({ ...input, editedAt: { village: at, location: at } })).toEqual({
        ...input,
        editedAt: { village: at, location: at },
      });
      // A time for a field the edit does not carry is dropped; an edit naming none dates nothing.
      expect(merge?.dated({ ...input, editedAt: { pin: at } })).toEqual({ ...input, editedAt: {} });
      expect(merge?.dated(input)).toEqual({ ...input, editedAt: {} });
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
