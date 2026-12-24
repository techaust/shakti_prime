import { describe, expect, it } from 'vitest';
import {
  mapHref,
  PROJECT_TABS,
  projectFormHref,
  projectHref,
  projectTab,
  visibleProjectTabs,
} from './projects';
import { stepKeyFrom } from './step-key';

describe('the project screens', () => {
  it('links a project by its company and id', () => {
    expect(projectHref(2, '01990000-0000-7000-8000-000000000001')).toBe(
      '/projects/2/01990000-0000-7000-8000-000000000001',
    );
  });

  it('opens the tab asked for', () => {
    expect(projectTab('papers')).toBe('papers');
    expect(projectTab('nothing')).toBeUndefined();
    expect(projectTab(undefined)).toBeUndefined();
    expect(projectTab(['papers', 'costs'])).toBeUndefined();
  });

  it('opens the tab an address of before named: a notice, a message or a bookmark', () => {
    expect(projectTab('milestones')).toBe('steps');
    expect(projectTab('subsidy')).toBe('steps');
    expect(projectTab('documents')).toBe('papers');
    expect(projectTab('qc')).toBe('checks');
  });

  it('keeps the view of the list a project was opened from', () => {
    const id = '01990000-0000-7000-8000-000000000001';
    expect(projectHref(2, id, { tab: 'papers', from: 'finished' })).toBe(
      `/projects/2/${id}?tab=papers&from=finished`,
    );
    expect(projectFormHref(2, id, 'answer', 'attention')).toBe(
      `/projects/2/${id}/answer?from=attention`,
    );
    expect(projectFormHref(2, id, 'people')).toBe(`/projects/2/${id}/people`);
  });

  it('shows Costs to whoever reads costs, and Checks on a project with steps alone', () => {
    expect(visibleProjectTabs('standard', true)).toEqual([...PROJECT_TABS]);
    expect(visibleProjectTabs('standard', false)).not.toContain('costs');
    expect(visibleProjectTabs('surya_ghar', true)).not.toContain('checks');
  });

  it('tells the map the point and nothing else', () => {
    expect(mapHref({ lat: 26.9124, lng: 75.7873 })).toBe(
      'https://www.google.com/maps/search/?api=1&query=26.912400%2C75.787300',
    );
  });

  it('makes a step key the database accepts, never one taken', () => {
    expect(stepKeyFrom('Net meter fitted', new Set())).toBe('net_meter_fitted');
    expect(stepKeyFrom('Net meter fitted', new Set(['net_meter_fitted']))).toBe(
      'net_meter_fitted_2',
    );
    expect(stepKeyFrom('2nd visit', new Set())).toBe('nd_visit');
    expect(stepKeyFrom('*** ###', new Set())).toBe('step');
    const key = stepKeyFrom('A'.repeat(90), new Set());
    expect(key).toMatch(/^[a-z][a-z0-9_]{0,39}$/);
  });
});
