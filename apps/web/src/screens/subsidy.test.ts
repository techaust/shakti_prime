import { describe, expect, it } from 'vitest';
import { isGatedStage, mayMove, stageMove, subsidyQueueHref, type SubsidyRights } from './subsidy';

const NONE: SubsidyRights = { write: false, manage: false, decide: false, signQc: false };

describe('the Subsidy tab’s stage moves (J4)', () => {
  it('offers one move per stage, none at a gated stage or once the flow has ended', () => {
    expect(stageMove('survey', false)).toEqual({ move: 'surveyDone', holder: 'writer' });
    expect(stageMove('survey', true)).toEqual({ move: 'startLoadIncrease', holder: 'writer' });
    expect(stageMove('load_enhancement', false)?.move).toBe('loadSanctioned');
    expect(stageMove('agreement', false)?.move).toBe('agreementSigned');
    expect(stageMove('material', false)?.move).toBe('materialDelivered');
    expect(stageMove('installation', false)?.move).toBe('installationDone');
    expect(stageMove('qc', false)).toEqual({ move: 'signOffQc', holder: 'qc' });
    expect(stageMove('dbt_tracking', false)).toEqual({
      move: 'subsidyReceived',
      holder: 'manager',
    });
    for (const stage of ['portal_registration', 'feasibility', 'net_metering'] as const) {
      expect(stageMove(stage, false)).toBeUndefined();
      expect(isGatedStage(stage)).toBe(true);
    }
    expect(stageMove('completed', false)).toBeUndefined();
    expect(stageMove('cancelled', false)).toBeUndefined();
    expect(isGatedStage('survey')).toBe(false);
  });

  it('gives each move only to who may make it', () => {
    expect(mayMove('writer', { ...NONE, write: true })).toBe(true);
    expect(mayMove('writer', NONE)).toBe(false);
    expect(mayMove('qc', { ...NONE, write: true })).toBe(false);
    expect(mayMove('qc', { ...NONE, signQc: true })).toBe(true);
    expect(mayMove('manager', { ...NONE, write: true })).toBe(false);
    expect(mayMove('manager', { ...NONE, manage: true })).toBe(true);
  });

  it('links the approvals page of a company', () => {
    expect(subsidyQueueHref(2)).toBe('/projects/subsidy?company=2');
  });
});
