'use server';

import {
  FinishedProjectsInput,
  ListContractsInput,
  ProjectBoardInput,
  ProjectOfCompanyInput,
  ProjectStaffInput,
  type ContractsPageDto,
  type FinishedProjectsDto,
  type ProjectBoardDto,
  type ProjectBoardPeopleDto,
  type ProjectBoardRowDto,
  type ProjectPapersDto,
  type ProjectStaffDto,
} from '@shakti/contracts';
import {
  executeQuery,
  listContracts,
  listFinishedProjects,
  listProjectBoardPeople,
  listProjectStaff,
  readProjectBoard,
  readProjectPapers,
  readProjectWait,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn } from './support';

/*
 * What projects wait for (docs/runs/phase7/vs-projects.md). The lists read every company chosen in
 * the top bar, the request's own; the reads of one project only its company.
 */

/** The five views' counts, the lanes and a page of the view asked for. */
export async function loadProjectBoard(rawInput: unknown): Promise<ActionResult<ProjectBoardDto>> {
  return toResult('loadProjectBoard', async () => {
    const principal = await signedIn();
    const input = parseInput(ProjectBoardInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: principal.entityIds, requestId },
      (context) => readProjectBoard(context, input),
      { name: 'loadProjectBoard' },
    );
  });
}

export async function loadFinishedProjects(
  rawInput: unknown,
): Promise<ActionResult<FinishedProjectsDto>> {
  return toResult('loadFinishedProjects', async () => {
    const principal = await signedIn();
    const input = parseInput(FinishedProjectsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: principal.entityIds, requestId },
      (context) => listFinishedProjects(context, input),
      { name: 'loadFinishedProjects' },
    );
  });
}

export async function loadContracts(rawInput: unknown): Promise<ActionResult<ContractsPageDto>> {
  return toResult('loadContracts', async () => {
    const principal = await signedIn();
    const input = parseInput(ListContractsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: principal.entityIds, requestId },
      (context) => listContracts(context, input),
      { name: 'loadContracts' },
    );
  });
}

/** The people the lists can be narrowed to. */
export async function loadBoardPeople(): Promise<ActionResult<ProjectBoardPeopleDto>> {
  return toResult('loadBoardPeople', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: principal.entityIds, requestId },
      listProjectBoardPeople,
      { name: 'loadBoardPeople' },
    );
  });
}

/** What one project waits for; null once it has ended. */
export async function loadProjectWait(
  rawInput: unknown,
): Promise<ActionResult<ProjectBoardRowDto | null>> {
  return toResult('loadProjectWait', async () => {
    const principal = await signedIn();
    const input = parseInput(ProjectOfCompanyInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readProjectWait(context, input),
      { name: 'loadProjectWait' },
    );
  });
}

export async function loadProjectPapers(
  rawInput: unknown,
): Promise<ActionResult<ProjectPapersDto>> {
  return toResult('loadProjectPapers', async () => {
    const principal = await signedIn();
    const input = parseInput(ProjectOfCompanyInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readProjectPapers(context, input),
      { name: 'loadProjectPapers' },
    );
  });
}

/** Whoever may be put on the project, engineers first. */
export async function loadProjectStaff(rawInput: unknown): Promise<ActionResult<ProjectStaffDto>> {
  return toResult('loadProjectStaff', async () => {
    const principal = await signedIn();
    const input = parseInput(ProjectStaffInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listProjectStaff(context, input),
      { name: 'loadProjectStaff' },
    );
  });
}
