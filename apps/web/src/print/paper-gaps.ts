// What a paper would print without, in the reader's words, by the screen each detail is recorded
// on. The pack's own facts decide what it lacks (`discomPackFacts()`), so the list a person reads
// before a pack is made is the one its page would leave empty.
import type {
  CompanyPaperDetail,
  DiscomPackRecords,
  HandoverKitGaps,
  PaperGapPlace,
  PaperGapsDto,
} from '@shakti/contracts';
import type { PrintCopy } from './copy';
import { discomPackFacts, type PackGap } from './discom-pack-facts';

/** A company's record, as far as a paper needs it. */
interface CompanyGaps {
  legalName: string;
  missing: readonly CompanyPaperDetail[];
}

/** Gaps gathered by place, in the order first met, each name once. */
function byPlace(gaps: readonly PackGap[]): PaperGapsDto {
  const places = new Map<PaperGapPlace, Set<string>>();
  for (const { place, name } of gaps) {
    places.set(place, (places.get(place) ?? new Set()).add(name));
  }
  return { gaps: [...places].map(([place, names]) => ({ place, names: [...names] })) };
}

function companyGaps(company: CompanyGaps, t: PrintCopy, bank: boolean): PackGap[] {
  return company.missing
    .filter((detail) => bank || detail !== 'bank')
    .map((detail) => ({ place: 'company', name: t(`paperGaps.${detail}`) }));
}

/** A quote or a proforma: the company's address and GSTIN, and the account it asks to be paid into. */
export function moneyPaperGaps(company: CompanyGaps, t: PrintCopy): PaperGapsDto {
  return byPlace(companyGaps(company, t, true));
}

/** A handover kit: the letterhead's details, the warranties without dates, the certificates. */
export function handoverKitPaperGaps(
  company: CompanyGaps,
  kit: HandoverKitGaps,
  t: PrintCopy,
): PaperGapsDto {
  return byPlace([
    ...companyGaps(company, t, false),
    ...kit.warranties.map((product): PackGap =>
      kit.handedOver
        ? { place: 'handover', name: t('paperGaps.warrantyDates', { product }) }
        : { place: 'item', name: t('paperGaps.warranty', { product }) },
    ),
    ...kit.certificates.map((key): PackGap => ({
      place: 'documents',
      name: t(`discomPack.requirements.${key}`),
    })),
  ]);
}

/** A pack for the electricity company: every fact its pages would print as not recorded yet. */
export function discomPackPaperGaps(
  company: CompanyGaps,
  pack: DiscomPackRecords,
  t: PrintCopy,
): PaperGapsDto {
  const lacks = new Set(company.missing);
  const { gaps } = discomPackFacts(
    {
      pack,
      // Only whether each is recorded matters here; the pack itself prints the values.
      company: {
        legalName: company.legalName,
        addressLines: lacks.has('address') ? [] : ['recorded'],
        gstin: lacks.has('gstin') ? null : 'recorded',
      },
    },
    t,
  );
  return byPlace(gaps);
}
