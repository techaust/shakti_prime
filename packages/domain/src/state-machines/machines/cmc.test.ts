import { DomainError } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { transition, type Actor } from '../define-machine';
import { holding, platform } from '../test-support';
import { cmcMachine, type CmcEvent, type CmcRecord } from './cmc';

const NOW = new Date('2026-12-01T06:30:00.000Z');
const ENDS = '2031-11-29';

function fire(record: CmcRecord, event: CmcEvent, actor: Actor, years?: number) {
  return transition(cmcMachine, record, event, {
    actor,
    now: NOW,
    params: years === undefined ? {} : { years },
  });
}

function reasonOf(run: () => unknown): unknown {
  try {
    run();
  } catch (e) {
    return e instanceof DomainError ? (e.details?.reason ?? e.code) : e;
  }
  return undefined;
}

const on = (state: CmcRecord['state'], today: string): CmcRecord => ({
  state,
  endsOn: ENDS,
  today,
  reminderDaysBefore: 30,
});
const manager = holding([{ key: 'projects.write', scope: 'entity' }], 'project_manager');
const engineer = holding([{ key: 'projects.write', scope: 'own' }], 'field_engineer');

describe('the cmc machine', () => {
  it('falls due on the reminder days before the end, not a day earlier', () => {
    expect(reasonOf(() => fire(on('active', '2031-10-29'), 'fall_due', platform))).toBe(
      'cmc_not_due',
    );
    expect(fire(on('active', '2031-10-30'), 'fall_due', platform).to).toBe('due');
  });

  it('expires the day after the end, from active or due', () => {
    expect(reasonOf(() => fire(on('due', ENDS), 'expire', platform))).toBe('cmc_not_ended');
    expect(fire(on('due', '2031-11-30'), 'expire', platform).to).toBe('expired');
    expect(fire(on('active', '2032-01-01'), 'expire', platform).to).toBe('expired');
  });

  it('is renewed by a person with projects.write for the company, for 1 to 5 years', () => {
    expect(fire(on('due', '2031-11-10'), 'renew', manager, 2).to).toBe('renewed');
    expect(fire(on('expired', '2032-01-15'), 'renew', manager, 5).to).toBe('renewed');
    for (const years of [0, 6, 1.5]) {
      expect(reasonOf(() => fire(on('due', '2031-11-10'), 'renew', manager, years))).toBe(
        'cmc_years_invalid',
      );
    }
    expect(reasonOf(() => fire(on('due', '2031-11-10'), 'renew', manager))).toBe(
      'cmc_years_invalid',
    );
    // Not at own scope, not the platform, and not a term still running or already renewed.
    expect(reasonOf(() => fire(on('due', '2031-11-10'), 'renew', engineer, 2))).toBe('forbidden');
    expect(reasonOf(() => fire(on('due', '2031-11-10'), 'renew', platform, 2))).toBe('forbidden');
    expect(reasonOf(() => fire(on('active', '2026-12-01'), 'renew', manager, 2))).toBe(
      'cmc_transition_not_allowed',
    );
    expect(reasonOf(() => fire(on('renewed', '2031-11-30'), 'renew', manager, 2))).toBe(
      'cmc_transition_not_allowed',
    );
  });

  it('moves only by the platform on its own, never a person', () => {
    expect(reasonOf(() => fire(on('active', '2031-11-01'), 'fall_due', manager))).toBe('forbidden');
    expect(reasonOf(() => fire(on('due', '2031-11-30'), 'expire', manager))).toBe('forbidden');
  });
});
