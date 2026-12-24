import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { printCopy } from './copy';
import { fixtureDiscomPackPrint } from './fixtures/discom-pack';
import { discomPackPaperGaps, handoverKitPaperGaps, moneyPaperGaps } from './paper-gaps';

const words = en.print.paperGaps;
const pack = en.print.discomPack;
const complete = { legalName: 'Shakti Supreme', missing: [] };
const bare = { legalName: 'Shakti Supreme', missing: ['address', 'gstin', 'bank'] as const };

describe('what a paper would print without', () => {
  const t = printCopy();

  it('names a company’s missing details on a quote or a proforma, and nothing when it has them', () => {
    expect(moneyPaperGaps(complete, t)).toEqual({ gaps: [] });
    expect(moneyPaperGaps(bare, t)).toEqual({
      gaps: [{ place: 'company', names: [words.address, words.gstin, words.bank] }],
    });
  });

  it('names a kit’s warranties and certificates, never the bank account it does not print', () => {
    const kit = {
      handedOver: false,
      warranties: ['Solar pump'],
      certificates: ['commissioning_report' as const],
    };
    expect(handoverKitPaperGaps(bare, kit, t)).toEqual({
      gaps: [
        { place: 'company', names: [words.address, words.gstin] },
        { place: 'item', names: ['warranty months of Solar pump'] },
        { place: 'documents', names: [pack.requirements.commissioning_report] },
      ],
    });
    // After the handover the dates are set for good, so the item is not where to go.
    expect(handoverKitPaperGaps(complete, { ...kit, handedOver: true }, t).gaps[0]).toEqual({
      place: 'handover',
      names: ['warranty dates of Solar pump'],
    });
  });

  it('names a pack’s missing facts by the screen each is recorded on', () => {
    const { pack: records } = fixtureDiscomPackPrint(2);
    const { gaps: none } = discomPackPaperGaps(complete, records, t);
    expect(none.map((g) => g.place)).not.toContain('connection');
    records.connection.consumerNo = null;
    records.lines = records.lines.filter((l) => l.category !== 'structure');
    const { gaps } = discomPackPaperGaps(bare, records, t);
    expect(gaps).toContainEqual({ place: 'company', names: [pack.installerAddress, pack.gstin] });
    expect(gaps).toContainEqual({ place: 'connection', names: [pack.consumerNo] });
    expect(gaps.find((g) => g.place === 'order')?.names).toContain(pack.categories.structure);
  });
});
