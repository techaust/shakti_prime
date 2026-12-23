import { describe, expect, it } from 'vitest';
import { workOrder } from './work-order';

// The order the steps of a kind's projects are done in, whatever version of its checklist each
// project was made with (docs/runs/phase7/vs-insight.md point 6).

describe('workOrder', () => {
  it('keeps one checklist as it is, each step once', () => {
    expect(workOrder([['survey', 'install', 'handover']])).toEqual([
      'survey',
      'install',
      'handover',
    ]);
    expect(workOrder([])).toEqual([]);
  });

  it('puts a step an older checklist had after the step it followed there', () => {
    expect(
      workOrder([
        ['survey', 'sanction', 'install', 'handover'],
        ['survey', 'install', 'check', 'handover'],
      ]),
    ).toEqual(['survey', 'sanction', 'install', 'check', 'handover']);
    // Two steps gone from the newest: both keep their place between the ones they stood between.
    expect(
      workOrder([
        ['survey', 'handover'],
        ['survey', 'material', 'install', 'handover'],
      ]),
    ).toEqual(['survey', 'material', 'install', 'handover']);
  });

  it('puts an older first step before the step it came before', () => {
    expect(
      workOrder([
        ['survey', 'handover'],
        ['visit', 'survey', 'handover'],
      ]),
    ).toEqual(['visit', 'survey', 'handover']);
    expect(workOrder([['a'], ['x', 'y']])).toEqual(['a', 'x', 'y']);
  });

  it('follows the newest checklist where two disagree', () => {
    expect(
      workOrder([
        ['survey', 'design', 'install'],
        ['design', 'survey', 'install'],
      ]),
    ).toEqual(['survey', 'design', 'install']);
  });
});
