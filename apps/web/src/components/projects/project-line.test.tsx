import type { ProjectDto, SubsidyFlowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { ProjectLine } from './project-line';

// A step that was not needed never reads as one that was done (docs/runs/phase7/vs-projects.md,
// finding S17).

const words = en.projects.line;
const line = (project: unknown, flow?: unknown) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <ProjectLine
        project={project as ProjectDto}
        flow={flow as SubsidyFlowDto | undefined}
        surveyedAt={null}
      />
    </NextIntlClientProvider>,
  );
/** How many steps say it: the line is there twice, for a wide page and for a narrow one. */
const times = (page: string, said: string) => (page.split(said).length - 1) / 2;

const gates: unknown[] = [];
const at = (stage: string, loadEnhancementRequired: boolean) =>
  line(
    { flow: 'surya_ghar', milestones: [] },
    {
      stage,
      loadEnhancementRequired,
      registeredOn: null,
      feasibilityApprovedOn: null,
      netMeterInstalledOn: null,
      subsidyCreditedOn: null,
      gates,
    },
  );

describe('a step that was not needed', () => {
  it('says so once passed, and one that was done does not', () => {
    const skipped = at('installation', false);
    expect(skipped).toContain(words.skipped);
    expect(at('installation', true)).not.toContain(words.skipped);
    // One fewer step reads as done.
    expect(times(at('installation', true), words.done)).toBe(times(skipped, words.done) + 1);
  });

  it('is not counted among the steps done', () => {
    expect(at('completed', false)).toContain('All 9 steps are done');
    expect(at('completed', true)).toContain('All 10 steps are done');
  });

  it('is not said of a step still to come', () => {
    expect(at('survey', false)).not.toContain(words.skipped);
  });

  it('is said of a step left out of another project', () => {
    const milestone = (id: string, state: string) => ({
      id,
      key: 'survey',
      title: null,
      state,
      doneAt: null,
    });
    const page = line({
      flow: 'standard',
      milestones: [milestone('a', 'done'), milestone('b', 'skipped'), milestone('c', 'open')],
    });
    expect(page).toContain(words.skipped);
    expect(times(page, words.done)).toBe(1);
  });
});
