// What a pack for the electricity company says of its records (J10, docs/03-roadmap-appendix/
// phase4.md §8.3): each fact with its label, and which of them the records lack. The template
// prints the facts; the list of what is missing is the office's, shown before the pack is made.
import type { DiscomPackRecords, PaperGapPlace } from '@shakti/contracts';
import type { CompanyPrint } from './company';
import type { PrintCopy } from './copy';

type Line = DiscomPackRecords['lines'][number];

/** A number as printed, at most two decimals: `13.5`, `540`. */
export const plain = (n: number) => String(Number(n.toFixed(2)));

export const num = (specs: Record<string, number | string>, key: string): number | null => {
  const v = specs[key];
  return typeof v === 'number' ? v : null;
};
export const text = (specs: Record<string, number | string>, key: string): string | null => {
  const v = specs[key];
  return typeof v === 'string' && v !== '' ? v : null;
};

/** A fact as the pack prints it: its label and its value, or null when it is not recorded. */
export interface Fact {
  label: string;
  value: string | null;
}

/** A line's recorded details, each with its label, by its category's specifications. */
export function lineFacts(line: Line, t: PrintCopy): Fact[] {
  const s = line.specs;
  const withUnit = (v: number | null, key: 'wp' | 'kw' | 'kwp' | 'mm2' | 'ah' | 'volts') =>
    v === null ? null : t(`discomPack.units.${key}`, { value: plain(v) });
  switch (line.category) {
    case 'solar_module':
      return [
        { label: t('discomPack.spec.rating'), value: withUnit(num(s, 'wp'), 'wp') },
        {
          label: t('discomPack.spec.dcr'),
          value: t(line.isDcr ? 'discomPack.yes' : 'discomPack.no'),
        },
        { label: t('discomPack.spec.almm'), value: line.almmRef },
      ];
    case 'inverter': {
      const phase = text(s, 'phase');
      return [
        { label: t('discomPack.spec.rating'), value: withUnit(num(s, 'kw'), 'kw') },
        {
          label: t('discomPack.spec.phase'),
          value: phase === 'single' || phase === 'three' ? t(`discomPack.phase.${phase}`) : null,
        },
      ];
    }
    case 'structure':
      return [
        { label: t('discomPack.spec.material'), value: text(s, 'material') },
        { label: t('discomPack.spec.capacity'), value: withUnit(num(s, 'capacityKwp'), 'kwp') },
      ];
    case 'cable': {
      const conductor = text(s, 'conductor');
      const cores = num(s, 'cores');
      return [
        {
          label: t('discomPack.spec.cores'),
          value: cores === null ? null : t('discomPack.units.cores', { value: cores }),
        },
        { label: t('discomPack.spec.size'), value: withUnit(num(s, 'sizeMm2'), 'mm2') },
        {
          label: t('discomPack.spec.conductor'),
          value:
            conductor === 'copper' || conductor === 'aluminium'
              ? t(`discomPack.conductor.${conductor}`)
              : null,
        },
      ];
    }
    case 'battery':
      return [
        { label: t('discomPack.spec.capacityAh'), value: withUnit(num(s, 'ah'), 'ah') },
        { label: t('discomPack.spec.voltage'), value: withUnit(num(s, 'voltageV'), 'volts') },
      ];
  }
}

/** A fact the records lack: where it is recorded, and its name. */
export interface PackGap {
  place: PaperGapPlace;
  name: string;
}

/** The facts each part prints, and what of them is not recorded yet. */
export interface DiscomPackFacts {
  customer: Fact[];
  connection: Fact[];
  installer: Fact[];
  /** Each fact not recorded: the office's own list, shown before the pack is made, never printed. */
  gaps: PackGap[];
}

/** The cover's facts and what of them is not recorded yet, from the records only. */
export function discomPackFacts(
  data: {
    pack: DiscomPackRecords;
    company: Pick<CompanyPrint, 'legalName' | 'addressLines' | 'gstin'>;
  },
  t: PrintCopy,
): DiscomPackFacts {
  const { pack, company } = data;
  const site = pack.site;
  const stateKey = `states.${site?.stateCode ?? ''}` as 'states.08';
  const customer: Fact[] = [
    { label: t('discomPack.customer'), value: pack.customerName === '' ? null : pack.customerName },
    { label: t('discomPack.address'), value: site?.address ?? null },
    { label: t('discomPack.village'), value: site?.village ?? null },
    { label: t('discomPack.tehsil'), value: site?.tehsil ?? null },
    { label: t('discomPack.district'), value: site?.district ?? null },
    { label: t('discomPack.pin'), value: site?.pin ?? null },
    {
      label: t('discomPack.state'),
      value: site?.stateCode == null ? null : t.has(stateKey) ? t(stateKey) : site.stateCode,
    },
  ];
  const load = pack.connection.sanctionedLoadKw;
  const connection: Fact[] = [
    { label: t('discomPack.discom'), value: pack.connection.discom },
    { label: t('discomPack.consumerNo'), value: pack.connection.consumerNo },
    { label: t('discomPack.portalNo'), value: pack.connection.portalApplicationNo },
    {
      label: t('discomPack.sanctionedLoad'),
      value:
        load === null
          ? null
          : t(
              pack.connection.sanctionedLoadLocked
                ? 'discomPack.sanctionedLoadLocked'
                : 'discomPack.sanctionedLoadValue',
              { kw: load },
            ),
    },
  ];
  const installer: Fact[] = [
    { label: t('discomPack.installerName'), value: company.legalName },
    {
      label: t('discomPack.installerAddress'),
      value: company.addressLines.length === 0 ? null : company.addressLines.join(', '),
    },
    { label: t('discomPack.gstin'), value: company.gstin },
  ];
  const named = (place: PaperGapPlace, of: Fact[]): PackGap[] =>
    of.filter((f) => f.value === null).map((f) => ({ place, name: f.label }));
  const gaps = [
    ...named('company', installer),
    ...named('customer', customer),
    ...named('connection', connection),
  ];
  for (const category of ['solar_module', 'inverter', 'structure'] as const) {
    if (!pack.lines.some((l) => l.category === category)) {
      gaps.push({ place: 'order', name: t(`discomPack.categories.${category}`) });
    }
  }
  for (const line of pack.lines) {
    for (const { name } of named('item', lineFacts(line, t))) {
      gaps.push({ place: 'item', name: t('discomPack.gap', { group: line.name, fact: name }) });
    }
  }
  if (pack.sizing?.recommendedKwp == null || pack.sizing.moduleCount == null) {
    gaps.push({ place: 'sizing', name: t('paperGaps.sizing') });
  }
  return { customer, connection, installer, gaps };
}
