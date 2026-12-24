import { DomainError, type CompanyPaperDetail } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { eq } from 'drizzle-orm';

/**
 * The details a company's record lacks of those its papers print: named, never a value, so whoever
 * makes a quote or a proforma knows before it is made. A company outside the request is
 * `not_found`, as its other rows are.
 */
export async function companyPaperGaps(
  ctx: Pick<RequestContext, 'tx' | 'entityIds'>,
  entityId: number,
): Promise<{ legalName: string; missing: CompanyPaperDetail[] }> {
  const e = schema.entities;
  const [company] = ctx.entityIds.includes(entityId)
    ? await ctx.tx
        .select({
          legalName: e.legalName,
          addressLine1: e.addressLine1,
          addressLine2: e.addressLine2,
          city: e.city,
          pin: e.pin,
          gstin: e.gstin,
          bankDetailsSet: e.bankDetailsSet,
        })
        .from(e)
        .where(eq(e.id, entityId))
        .limit(1)
    : [];
  if (company === undefined) {
    throw new DomainError('not_found', 'entity not visible in this scope', { entityId });
  }
  const address = [company.addressLine1, company.addressLine2, company.city, company.pin];
  return {
    legalName: company.legalName,
    missing: [
      ...(address.every((part) => part === null) ? (['address'] as const) : []),
      ...(company.gstin === null ? (['gstin'] as const) : []),
      ...(company.bankDetailsSet ? [] : (['bank'] as const)),
    ],
  };
}
