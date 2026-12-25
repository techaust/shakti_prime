import { findRecordElsewhere } from '../actions/record-place';

/**
 * Whether the record of an address is of another company the person works in than `entityId`, so
 * that its page can be left to the not-found screen, which says whose it is and leads there. Asked
 * by a page that otherwise says a record it does not find is done with.
 */
export async function isOfAnotherCompany(address: string, entityId: number): Promise<boolean> {
  const { pathname, searchParams } = new URL(address, 'http://localhost');
  const found = await findRecordElsewhere({ pathname, search: searchParams.toString() });
  return found.ok && found.data?.found === true && found.data.back.entityId !== entityId;
}
