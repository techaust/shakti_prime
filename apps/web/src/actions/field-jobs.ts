'use server';

import type {
  ArrivalRecordDto,
  HandoverSignatureViewDto,
  PhotoCapturesDto,
  Principal,
  ProjectSurveyViewDto,
} from '@shakti/contracts';
import {
  executeQuery,
  readArrivalRecord as readArrivalRecordQuery,
  readHandoverSignature as readHandoverSignatureQuery,
  readPhotoCaptures as readPhotoCapturesQuery,
  readProjectSurvey as readProjectSurveyQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { requestMeta, signedIn } from './support';

// F3's reads for the web (docs/03-roadmap-appendix/phase4.md §8.4): the project page's Survey tab
// and handover signature, a field photo's place and time in J6's QC tab, and the arrival recorded
// in the field app on D2's sheet. Each runs as the caller, in a request narrowed to the company
// the input names, which the query checks.

async function caller(
  rawInput: unknown,
): Promise<{ principal: Principal; scope: { requestId: string; entityIds?: number[] } }> {
  const principal = await signedIn();
  const { requestId } = await requestMeta();
  const entityId = (rawInput as { entityId?: unknown } | null)?.entityId;
  return {
    principal,
    scope:
      typeof entityId === 'number' && Number.isInteger(entityId)
        ? { requestId, entityIds: [entityId] }
        : { requestId },
  };
}

/** The project page's Survey tab. */
export async function getProjectSurvey(
  rawInput: unknown,
): Promise<ActionResult<ProjectSurveyViewDto>> {
  return toResult('getProjectSurvey', async () => {
    const { principal, scope } = await caller(rawInput);
    return executeQuery(principal, scope, (c) => readProjectSurveyQuery(c, rawInput), {
      name: 'getProjectSurvey',
    });
  });
}

/** The handover signature on the project page's Steps tab. */
export async function getHandoverSignature(
  rawInput: unknown,
): Promise<ActionResult<HandoverSignatureViewDto>> {
  return toResult('getHandoverSignature', async () => {
    const { principal, scope } = await caller(rawInput);
    return executeQuery(principal, scope, (c) => readHandoverSignatureQuery(c, rawInput), {
      name: 'getHandoverSignature',
    });
  });
}

/** The place and time of field photos (J6's QC tab). */
export async function getPhotoCaptures(rawInput: unknown): Promise<ActionResult<PhotoCapturesDto>> {
  return toResult('getPhotoCaptures', async () => {
    const { principal, scope } = await caller(rawInput);
    return executeQuery(principal, scope, (c) => readPhotoCapturesQuery(c, rawInput), {
      name: 'getPhotoCaptures',
    });
  });
}

/** Who recorded a dispatch's arrival in the field app, and the photo's place and time (D2's sheet). */
export async function getArrivalRecord(
  rawInput: unknown,
): Promise<ActionResult<ArrivalRecordDto | null>> {
  return toResult('getArrivalRecord', async () => {
    const { principal, scope } = await caller(rawInput);
    return executeQuery(principal, scope, (c) => readArrivalRecordQuery(c, rawInput), {
      name: 'getArrivalRecord',
    });
  });
}
