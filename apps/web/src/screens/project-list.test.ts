import { describe, expect, it } from 'vitest';
import {
  laneHref,
  laneParam,
  projectsAddress,
  projectsHref,
  stepFilter,
  visibleViews,
  waitTone,
} from './project-list';

const PERSON = '01990000-0000-7000-8000-000000000001';

describe('the views of Projects', () => {
  it('leaves the company’s own views out for a reader of their own projects', () => {
    expect(visibleViews(true)).toEqual(['attention', 'going', 'steps', 'finished', 'contracts']);
    expect(visibleViews(false)).toEqual(['attention', 'going', 'finished']);
  });

  it('reads an address, and lets nothing it does not know narrow the list', () => {
    expect(
      projectsAddress({
        view: 'going',
        company: '2',
        q: ' chomu ',
        segment: 'farmer_pumps',
        person: PERSON,
        step: 'surya_ghar.survey',
      }),
    ).toEqual({
      view: 'going',
      filters: { entityId: 2, q: 'chomu', segment: 'farmer_pumps', personId: PERSON },
      step: { flow: 'surya_ghar', step: 'survey' },
      contracts: undefined,
    });
    expect(
      projectsAddress({
        view: 'elsewhere',
        company: 'two',
        q: 'c',
        segment: 'boats',
        person: 'ravi',
        step: 'rockets.launch',
        contracts: 'lost',
      }),
    ).toEqual({ view: undefined, filters: {}, step: {}, contracts: undefined });
  });

  it('names a lane by its flow, since both flows have a survey, and reads it back', () => {
    for (const lane of [
      { flow: 'standard', key: 'survey' },
      { flow: 'surya_ghar', key: 'survey' },
    ] as const) {
      expect(stepFilter(laneParam(lane))).toEqual({ flow: lane.flow, step: lane.key });
    }
    expect(stepFilter(laneParam({ flow: 'standard', key: null }))).toEqual({
      flow: 'standard',
      noStep: true,
    });
  });

  it('takes a step alone, as a report’s link names it, for either flow', () => {
    expect(stepFilter('installation')).toEqual({ step: 'installation' });
    expect(stepFilter("x'; drop")).toEqual({});
  });

  it('carries to another view only what that view can be narrowed by', () => {
    const query = { view: 'going', q: 'chomu', step: 'standard.survey', person: PERSON };
    expect(projectsHref('attention', query)).toBe(
      `/projects?view=attention&q=chomu&person=${PERSON}&step=standard.survey`,
    );
    expect(projectsHref('finished', query)).toBe(
      `/projects?view=finished&q=chomu&person=${PERSON}`,
    );
    expect(projectsHref('contracts', query)).toBe('/projects?view=contracts');
    expect(laneHref({ flow: 'surya_ghar', key: 'feasibility' }, { q: 'chomu' })).toBe(
      '/projects?view=going&q=chomu&step=surya_ghar.feasibility',
    );
  });
});

describe('how what a project waits for reads', () => {
  const waiting = (turn: 'ours' | 'others' | 'held', late: boolean) =>
    waitTone({ waiting: { turn }, late } as Parameters<typeof waitTone>[0]);

  it('is late before anything else, but never while on hold', () => {
    expect(waiting('ours', true)).toBe('danger');
    expect(waiting('others', true)).toBe('danger');
    expect(waiting('held', true)).toBe('neutral');
  });

  it('tells what needs us from what is with others', () => {
    expect(waiting('ours', false)).toBe('warning');
    expect(waiting('others', false)).toBe('info');
  });
});
