import { describe, expect, it } from 'vitest';
import { SavePipelineInput } from './config';

const id = (n: number) => `01990000-0000-7000-8000-00000000000${String(n)}`;
const stage = { id: id(1), name: 'New', requiredFields: [] };
const form = {
  pipelineId: id(9),
  opened: { name: 'Pumps', lockHours: 48, firstContactSlaMinutes: null, stages: [stage] },
  name: '  Pumps north ',
  lockHours: 72,
  firstContactSlaMinutes: null,
  stages: [
    { removed: false, ...stage },
    { removed: false, id: null, name: 'Site survey', requiredFields: ['pin'] },
    { removed: true, id: id(2) },
  ],
};
/** Where the input's first problem is, as the page marks the row. */
const problem = (input: unknown) =>
  SavePipelineInput.safeParse(input).error?.issues[0]?.path.join('.');

describe('SavePipelineInput', () => {
  it('takes kept, new and removed stages, with the names trimmed', () => {
    expect(SavePipelineInput.parse(form)).toMatchObject({ name: 'Pumps north' });
  });

  it('names the row and the box a problem is in', () => {
    const rows = (row: object) => ({ ...form, stages: [form.stages[0], row] });
    expect(problem(rows({ removed: false, id: null, name: ' ', requiredFields: [] }))).toBe(
      'stages.1.name',
    );
    expect(
      problem(rows({ removed: false, id: null, name: 'Visit', requiredFields: ['pin', 'pin'] })),
    ).toBe('stages.1.requiredFields');
    // A new stage has nothing to remove, and a removed one takes no other change.
    expect(problem(rows({ removed: true, id: null }))).toBe('stages.1.id');
    expect(problem(rows({ removed: true, id: id(2), name: 'Visit' }))).toBe('stages.1');
  });

  it('refuses a stage given twice', () => {
    expect(problem({ ...form, stages: [form.stages[0], { removed: true, id: id(1) }] })).toBe(
      'stages',
    );
  });
});
