import { DomainError } from '@shakti/contracts';
import { downloadSalarySheet, executeCommand } from '@shakti/domain';
import { redirect } from 'next/navigation';
import { callerOptions, requestMeta } from '../../../../../../actions/support';
import { downloadCaller } from '../../../../../../auth/download-caller';
import { noFile } from '../../../../../../files/no-file';
import { DRAWN_FOR_FIELD } from '../../../../../../opened-for-said';
import { fileStore } from '../../../../../../files/store';
import { companyParam } from '../../../../../../screens/customers';
import { salarySheetMonthParam } from '../../../../../../screens/salary-sheets';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** A file name as a `content-disposition` header carries it: plain ASCII, and in full encoded. */
function disposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * `GET /hr/salary-sheets/{month}/file?company={id}&sheet={id}&drawnFor={id}`: a version of a company's salary
 * sheet for the CA (HR4, docs/03-roadmap-appendix/phase5.md §9.1 point 7), as the BOS stored it
 * when the version was made. `hr.salary_sheet.download` checks `hr.export` for the company and puts
 * the download on the audit trail; the bytes are then read from the store and answered as an
 * attachment that no cache keeps. A person without the grant, a version of another company or of
 * another month than the address names or a version not stored yet gets no file, and a signed-out
 * request goes to the sign-in page (`downloadCaller()`).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ month: string }> },
): Promise<Response> {
  const { month } = await params;
  const query = new URL(request.url).searchParams;
  const entityId = companyParam(query.get('company') ?? undefined);
  const sheetId = query.get('sheet') ?? '';
  const validMonth = salarySheetMonthParam(month);
  if (validMonth === undefined || entityId === undefined || !UUID.test(sheetId)) {
    return noFile();
  }
  const principal = await downloadCaller(request);
  // A page of somebody who was signed in before, or an address kept from elsewhere: the trail would
  // say that this person took the file. They are shown the month's page, and may press there.
  if (query.get(DRAWN_FOR_FIELD) !== principal.id) redirect(`/hr/salary-sheets/${validMonth}`);
  if (!principal.entityIds.includes(entityId)) return noFile();
  const meta = await requestMeta();
  let file;
  try {
    file = await executeCommand(
      principal,
      { entityIds: [entityId], requestId: meta.requestId },
      downloadSalarySheet,
      { entityId, month: validMonth, sheetId },
      { ...callerOptions(meta), drawnFor: query.get(DRAWN_FOR_FIELD) },
    );
  } catch (e) {
    if (
      e instanceof DomainError &&
      (e.code === 'not_found' || e.code === 'forbidden' || e.code === 'conflict')
    ) {
      return noFile();
    }
    throw e;
  }
  const bytes = await fileStore()?.get(file.key);
  if (bytes === undefined) return noFile();
  return new Response(new Uint8Array(bytes), {
    headers: {
      'content-type': file.contentType,
      'content-disposition': disposition(file.name),
      'cache-control': 'private, no-store',
    },
  });
}
