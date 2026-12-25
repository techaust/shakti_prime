import { describe, expect, it } from 'vitest';
import { newId } from '../ids';
import { AssignProjectInput } from './projects';
import { UpdateSubsidyApplicationInput } from './subsidy';

const project = { entityId: 1, projectId: newId() };
const people = [
  { ownerId: null, assigneeIds: [] },
  { owner: null, people: [] },
] as const;
const fields = {
  portalApplicationNo: null,
  consumerNo: null,
  discom: null,
  sanctionedLoadKw: null,
  loadEnhancementRequired: false,
  registeredOn: null,
  feasibilityApprovedOn: null,
  netMeterInstalledOn: null,
  inspectedOn: null,
};

const details = [fields, fields] as const;

describe('a form of a project saved as a whole', () => {
  it.each([
    ['its people', AssignProjectInput, ...people],
    ['its portal and bill details', UpdateSubsidyApplicationInput, ...details],
  ] as const)('always says what it was opened on: %s', (_, input, values, seen) => {
    expect(input.safeParse({ ...project, ...values, seen }).success).toBe(true);
    // Without it a save would put back what another person wrote meanwhile, and nobody be told.
    const { error } = input.safeParse({ ...project, ...values });
    expect(error?.issues.map((issue) => issue.path)).toEqual([['seen']]);
  });
});
