// A PM Surya Ghar gate's pack for the electricity company (J10, docs/03-roadmap-appendix/phase4.md
// §8.3, PRD PRJ-03): one A4 PDF on the company's letterhead in four parts, each starting a new
// page: the cover (the installer, the project, the customer and site, the connection, the system
// supplied beside the system sized, the installed serials, the stage's documents and what is not
// recorded yet), the single-line diagram (`sld.ts`), and, for a gate after the installation only
// (`declaresInstalled()`), the earthing declaration and the structural declaration. Every value comes from the project's records as `app.discom_pack_for_print()` reads
// them; a fact they lack prints "Not recorded yet" and is listed on the cover. No price, rate,
// cost or value, and a document by its requirement's name and the day it was filed only. Light
// theme, Inter embedded. Only the render worker prints it (ADR 0009).
import { SUBSIDY_STAGES, type DiscomPackForPrint, type SubsidyGateKey } from '@shakti/contracts';
import { companyBlock, companyCss, letterheadStrip, type CompanyPrint } from './company';
import { printCopy, type PrintCopy } from './copy';
import { formatDate } from './format';
import { html, trusted, type Html } from './html';
import type { PrintDocument } from './quote-template';
import { singleLineDiagram, type SldFacts, type SldInverter } from './sld';
import { baseCss, interFontFaces, lightColor, type TemplateOptions } from './styles';

/** What the pack's template prints: the pack's records, its company and the day it was printed. */
export interface DiscomPackPrint {
  pack: DiscomPackForPrint;
  company: CompanyPrint;
  /** "YYYY-MM-DD" in IST. */
  printedOn: string;
}

const MARGIN = { top: '15mm', right: '15mm', bottom: '18mm', left: '15mm' };

const css = `
.letterhead{display:flex;justify-content:space-between;gap:24px;padding-bottom:12px;border-bottom:2px solid var(--accent);}
.meta{text-align:right;}
.meta h2{font-size:16px;line-height:24px;color:var(--accent-text);}
.meta dl{margin:4px 0 0;display:grid;grid-template-columns:auto auto;gap:0 12px;justify-content:end;}
.meta dt{color:var(--text-muted);}
.meta dd{margin:0;font-weight:510;}
.part{break-before:page;}
h3{font-size:14px;line-height:20px;font-weight:590;margin:16px 0 6px;color:var(--accent-text);}
table.facts{width:100%;border-collapse:collapse;}
table.facts th{font-weight:510;text-align:left;color:var(--text-muted);padding:4px 6px;border-bottom:1px solid var(--border);width:34%;vertical-align:top;}
table.facts td{padding:4px 6px;border-bottom:1px solid var(--border);vertical-align:top;}
table.lines{width:100%;border-collapse:collapse;}
table.lines thead{display:table-header-group;}
table.lines th{font-weight:510;font-size:12px;line-height:16px;color:var(--text-muted);text-align:left;padding:5px 6px;border-bottom:1px solid var(--border-strong);background:var(--surface-2);}
table.lines th.num{text-align:right;}
table.lines td{padding:5px 6px;border-bottom:1px solid var(--border);vertical-align:top;}
table.lines tr{break-inside:avoid;}
.detail{color:var(--text-muted);font-size:12px;line-height:16px;}
.missing{color:var(--text-muted);font-style:italic;}
.serials p{margin:0 0 4px;}
.gaps{margin-top:16px;padding:10px 12px;background:var(--surface-2);border-radius:6px;break-inside:avoid;}
.gaps h3{margin-top:0;}
.gaps ul{margin:4px 0 0;padding-left:18px;}
.declaration{margin:14px 0;}
.sign{margin-top:32px;break-inside:avoid;max-width:90mm;}
.sign p{margin:0 0 4px;}
.sign .for{font-weight:590;}
.sign .line{margin-top:22px;border-top:1px solid var(--border-strong);padding-top:2px;color:var(--text-muted);font-size:12px;line-height:16px;}
svg.sld{display:block;width:100%;height:auto;margin:12px 0;}
.sld-box rect{fill:var(--bg);stroke:var(--text);stroke-width:1.5;}
.sld-missing rect{stroke:var(--text-muted);stroke-dasharray:6 4;}
.sld-link line,.sld-earth line{stroke:var(--text);stroke-width:1.5;}
.sld text{font-family:Inter,system-ui,sans-serif;text-anchor:middle;fill:var(--text);}
.sld .sld-title{font-size:13px;font-weight:590;}
.sld .sld-detail{font-size:11px;}
.sld .sld-note{font-size:11px;fill:var(--text-muted);}
.sld-missing text{fill:var(--text-muted);}
`;

/**
 * Whether a gate's pack carries the earthing and structural declarations: only a gate whose stage
 * comes after the installation (the net meter), since both declare a system installed at the
 * site. The portal registration and the feasibility come before anything is installed, so their
 * packs print the cover and the diagram only.
 */
export function declaresInstalled(gate: SubsidyGateKey): boolean {
  return SUBSIDY_STAGES.indexOf(gate) > SUBSIDY_STAGES.indexOf('installation');
}

/** A stored quantity as printed: `5.000` becomes `5`. */
const plainQty = (qty: string) => (qty.includes('.') ? qty.replace(/\.?0+$/, '') : qty);

/** A number as printed, at most two decimals: `13.5`, `540`. */
const plain = (n: number) => String(Number(n.toFixed(2)));

const num = (specs: Record<string, number | string>, key: string): number | null => {
  const v = specs[key];
  return typeof v === 'number' ? v : null;
};
const text = (specs: Record<string, number | string>, key: string): string | null => {
  const v = specs[key];
  return typeof v === 'string' && v !== '' ? v : null;
};

type Line = DiscomPackForPrint['lines'][number];

/**
 * The array the order supplies: how many modules, each distinct Wp, and the kWp in all (null when
 * a module's Wp is not recorded). Null when the order holds no module.
 */
export function arrayOf(lines: readonly Line[]): SldFacts['array'] {
  const modules = lines.filter((l) => l.category === 'solar_module');
  if (modules.length === 0) return null;
  const count = modules.reduce((sum, l) => sum + Number(l.qty), 0);
  const wps = modules.map((l) => num(l.specs, 'wp'));
  const wp = [...new Set(wps.filter((w): w is number => w !== null))].sort((a, b) => a - b);
  const kwp = wps.every((w) => w !== null)
    ? (modules.reduce((sum, l, i) => sum + Number(l.qty) * (wps[i] ?? 0), 0) / 1000).toFixed(2)
    : null;
  return { modules: count, wp, kwp };
}

/** The order's inverters by rating and phase, as the diagram draws them. */
export function invertersOf(lines: readonly Line[]): SldInverter[] {
  return lines
    .filter((l) => l.category === 'inverter')
    .flatMap((l) => {
      const kw = num(l.specs, 'kw');
      const phase = text(l.specs, 'phase');
      return kw === null
        ? []
        : [
            {
              kw,
              phase: phase === 'single' || phase === 'three' ? phase : null,
              count: Number(l.qty),
            },
          ];
    });
}

/** What the single-line diagram draws, from the pack's records. */
export function sldFactsOf(pack: DiscomPackForPrint): SldFacts {
  return {
    array: arrayOf(pack.lines),
    inverters: invertersOf(pack.lines),
    batteries: pack.lines
      .filter((l) => l.category === 'battery')
      .reduce((sum, l) => sum + Number(l.qty), 0),
    sanctionedLoadKw: pack.connection.sanctionedLoadKw,
    discom: pack.connection.discom,
  };
}

/** A fact as the pack prints it: its label and its value, or null when it is not recorded. */
interface Fact {
  label: string;
  value: string | null;
}

/** A line's recorded details, each with its label, by its category's specifications. */
function lineFacts(line: Line, t: PrintCopy): Fact[] {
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

/** The facts each part prints, and the cover's list of what is not recorded yet. */
export interface DiscomPackFacts {
  customer: Fact[];
  connection: Fact[];
  installer: Fact[];
  /** Each fact not recorded, named as "<group>: <fact>". */
  missing: string[];
}

/** The cover's facts and what of them is not recorded yet, from the records only. */
export function discomPackFacts(data: DiscomPackPrint, t: PrintCopy): DiscomPackFacts {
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
  const named = (group: string, facts: Fact[]) =>
    facts.filter((f) => f.value === null).map((f) => t('discomPack.gap', { group, fact: f.label }));
  const missing = [
    ...named(t('discomPack.installerHeading'), installer),
    ...named(t('discomPack.customerHeading'), customer),
    ...named(t('discomPack.connectionHeading'), connection),
  ];
  for (const category of ['solar_module', 'inverter', 'structure'] as const) {
    if (!pack.lines.some((l) => l.category === category)) {
      missing.push(
        t('discomPack.gap', {
          group: t('discomPack.suppliedHeading'),
          fact: t(`discomPack.categories.${category}`),
        }),
      );
    }
  }
  for (const line of pack.lines) {
    missing.push(...named(line.name, lineFacts(line, t)));
  }
  if (pack.sizing?.recommendedKwp == null || pack.sizing.moduleCount == null) {
    missing.push(
      t('discomPack.gap', {
        group: t('discomPack.sizedHeading'),
        fact: t('discomPack.sizedRecommended'),
      }),
    );
  }
  return { customer, connection, installer, missing };
}

/** One row of facts: the value, or "Not recorded yet". */
function factRow(fact: Fact, t: PrintCopy): Html {
  return html`<tr>
    <th scope="row">${fact.label}</th>
    <td>${fact.value ?? html`<span class="missing">${t('discomPack.missing')}</span>`}</td>
  </tr>`;
}

function factTable(facts: Fact[], t: PrintCopy): Html {
  return html`<table class="facts">
    ${facts.map((f) => factRow(f, t))}
  </table>`;
}

/** The pack's heading on each part: the letterhead strip, the company and the pack's facts. */
function heading(data: DiscomPackPrint, part: string, t: PrintCopy, strip: boolean): Html {
  const { pack, company } = data;
  return html`${strip ? letterheadStrip(company) : ''}
    <header class="letterhead">
      ${companyBlock(company, t)}
      <div class="meta">
        <h2>${part}</h2>
        <dl>
          <dt>${t('discomPack.project')}</dt>
          <dd>${pack.projectNo}</dd>
          <dt>${t('discomPack.gate')}</dt>
          <dd>${t(`discomPack.gates.${pack.gate}`)}</dd>
          <dt>${t('discomPack.prepared')}</dt>
          <dd>${formatDate(pack.requestedAt)}</dd>
        </dl>
      </div>
    </header>`;
}

/** The signatory block: the company, "Authorised signatory" and lines to sign in ink. */
function signatory(company: CompanyPrint, t: PrintCopy): Html {
  return html`<section class="sign">
    <p class="for">${t('discomPack.signFor', { company: company.legalName })}</p>
    <p>${t('discomPack.signatory')}</p>
    <p class="line">${t('discomPack.signature')}</p>
    <p class="line">${t('discomPack.signName')}</p>
    <p class="line">${t('discomPack.signDate')}</p>
  </section>`;
}

function cover(data: DiscomPackPrint, facts: DiscomPackFacts, t: PrintCopy): Html {
  const { pack } = data;
  const array = arrayOf(pack.lines);
  const missing = html`<span class="missing">${t('discomPack.missing')}</span>`;
  const sized = pack.sizing;
  const bySerialItem = new Map<string, { name: string; serials: string[] }>();
  for (const s of pack.serials) {
    const entry = bySerialItem.get(s.itemId) ?? { name: s.itemName, serials: [] };
    entry.serials.push(s.serialNo);
    bySerialItem.set(s.itemId, entry);
  }
  return html`<section>
    ${heading(data, t('discomPack.title'), t, true)}
    <h3>${t('discomPack.installerHeading')}</h3>
    ${factTable(facts.installer, t)}
    <h3>${t('discomPack.customerHeading')}</h3>
    ${factTable(facts.customer, t)}
    ${
      pack.site?.lat == null || pack.site.lng == null
        ? ''
        : html`<table class="facts">
            ${factRow(
              {
                label: t('discomPack.coordinates'),
                value: t('discomPack.coordinatesValue', { lat: pack.site.lat, lng: pack.site.lng }),
              },
              t,
            )}
          </table>`
    }
    <h3>${t('discomPack.connectionHeading')}</h3>
    ${factTable(facts.connection, t)}
    <h3>${t('discomPack.suppliedHeading')}</h3>
    ${
      pack.lines.length === 0
        ? html`<p class="missing">${t('discomPack.noLines')}</p>`
        : html`<table class="lines">
            <thead>
              <tr>
                <th>${t('discomPack.columns.item')}</th>
                <th>${t('discomPack.columns.details')}</th>
                <th class="num">${t('discomPack.columns.quantity')}</th>
              </tr>
            </thead>
            <tbody>
              ${pack.lines.map(
                (line) =>
                  html`<tr>
                    <td>
                      ${line.name}
                      <div class="detail">${t(`discomPack.categories.${line.category}`)}</div>
                    </td>
                    <td>
                      ${lineFacts(line, t).map(
                        (f) => html`<div>${f.label}: ${f.value ?? missing}</div>`,
                      )}
                    </td>
                    <td class="num">${plainQty(line.qty)}</td>
                  </tr>`,
              )}
            </tbody>
          </table>`
    }
    <h3>${t('discomPack.sizedHeading')}</h3>
    <table class="facts">
      ${factRow(
        {
          label: t('discomPack.sizedRecommended'),
          value:
            sized?.recommendedKwp == null || sized.moduleCount == null
              ? null
              : t('discomPack.systemValue', {
                  kwp: plain(sized.recommendedKwp),
                  count: sized.moduleCount,
                }),
        },
        t,
      )}
      ${factRow(
        {
          label: t('discomPack.suppliedArray'),
          value:
            array?.kwp == null
              ? null
              : t('discomPack.systemValue', { kwp: array.kwp, count: array.modules }),
        },
        t,
      )}
    </table>
    <h3>${t('discomPack.serialsHeading')}</h3>
    <div class="serials">
      ${
        !pack.delivered
          ? html`<p class="missing">${t('discomPack.noneDelivered')}</p>`
          : bySerialItem.size === 0
            ? html`<p class="missing">${t('discomPack.noSerials')}</p>`
            : [...bySerialItem.values()].map(
                (item) =>
                  html`<p>
                    <strong>${item.name}</strong> (${item.serials.length}):
                    ${item.serials.join(', ')}
                  </p>`,
              )
      }
    </div>
    <h3>${t('discomPack.documentsHeading', { gate: t(`discomPack.gates.${pack.gate}`) })}</h3>
    ${
      pack.documents.length === 0
        ? html`<p class="missing">${t('discomPack.noDocuments')}</p>`
        : html`<table class="lines">
            <thead>
              <tr>
                <th>${t('discomPack.columns.document')}</th>
                <th>${t('discomPack.columns.needed')}</th>
                <th>${t('discomPack.columns.filed')}</th>
              </tr>
            </thead>
            <tbody>
              ${pack.documents.map(
                (d) =>
                  html`<tr>
                    <td>${t(`discomPack.requirements.${d.requirementKey}`)}</td>
                    <td>${t(d.mandatory ? 'discomPack.mandatory' : 'discomPack.optional')}</td>
                    <td>
                      ${
                        d.filedAt === null
                          ? html`<span class="missing">${t('discomPack.notFiled')}</span>`
                          : t('discomPack.filedOn', { date: formatDate(d.filedAt) })
                      }
                    </td>
                  </tr>`,
              )}
            </tbody>
          </table>`
    }
    <section class="gaps">
      <h3>${t('discomPack.missingHeading')}</h3>
      ${
        facts.missing.length === 0
          ? html`<p>${t('discomPack.nothingMissing')}</p>`
          : html`<p>${t('discomPack.missingIntro')}</p>
              <ul>
                ${facts.missing.map((m) => html`<li>${m}</li>`)}
              </ul>`
      }
    </section>
  </section>`;
}

function diagramPart(data: DiscomPackPrint, t: PrintCopy): Html {
  return html`<section class="part">
    ${heading(data, t('discomPack.sldHeading'), t, false)}
    ${singleLineDiagram(sldFactsOf(data.pack), t)}
    <p class="detail">${t('discomPack.sldNote')}</p>
    ${signatory(data.company, t)}
  </section>`;
}

function earthingPart(data: DiscomPackPrint, facts: DiscomPackFacts, t: PrintCopy): Html {
  const { pack } = data;
  const array = arrayOf(pack.lines);
  const inverters = invertersOf(pack.lines);
  const site = facts.customer.slice(1).filter((f) => f.value !== null);
  return html`<section class="part">
    ${heading(data, t('discomPack.earthingHeading'), t, false)}
    <h3>${t('discomPack.recordedHeading')}</h3>
    ${factTable(
      [
        { label: t('discomPack.installerName'), value: data.company.legalName },
        { label: t('discomPack.customer'), value: facts.customer[0]?.value ?? null },
        {
          label: t('discomPack.siteAddress'),
          value: site.length === 0 ? null : site.map((f) => f.value).join(', '),
        },
        { label: t('discomPack.consumerNo'), value: pack.connection.consumerNo },
        {
          label: t('discomPack.suppliedArray'),
          value:
            array?.kwp == null
              ? null
              : t('discomPack.systemValue', { kwp: array.kwp, count: array.modules }),
        },
        {
          label: t('discomPack.categories.inverter'),
          value:
            inverters.length === 0
              ? null
              : inverters
                  .map((i) =>
                    t('discomPack.inverterValue', {
                      count: i.count,
                      kw: plain(i.kw),
                      phase: i.phase ?? 'none',
                    }),
                  )
                  .join(', '),
        },
      ],
      t,
    )}
    <p class="declaration">${t('discomPack.earthingDeclaration')}</p>
    ${signatory(data.company, t)}
  </section>`;
}

function structuralPart(data: DiscomPackPrint, facts: DiscomPackFacts, t: PrintCopy): Html {
  const { pack } = data;
  const array = arrayOf(pack.lines);
  const structures = pack.lines.filter((l) => l.category === 'structure');
  const site = facts.customer.slice(1).filter((f) => f.value !== null);
  const material = [
    ...new Set(structures.map((l) => text(l.specs, 'material')).filter((m) => m !== null)),
  ];
  const capacities = structures.map((l) => num(l.specs, 'capacityKwp'));
  const capacity =
    structures.length === 0 || capacities.some((c) => c === null)
      ? null
      : plain(structures.reduce((sum, l, i) => sum + Number(l.qty) * (capacities[i] ?? 0), 0));
  return html`<section class="part">
    ${heading(data, t('discomPack.structuralHeading'), t, false)}
    <h3>${t('discomPack.recordedHeading')}</h3>
    ${factTable(
      [
        { label: t('discomPack.installerName'), value: data.company.legalName },
        { label: t('discomPack.customer'), value: facts.customer[0]?.value ?? null },
        {
          label: t('discomPack.siteAddress'),
          value: site.length === 0 ? null : site.map((f) => f.value).join(', '),
        },
        {
          label: t('discomPack.spec.material'),
          value: structures.length === 0 || material.length === 0 ? null : material.join(', '),
        },
        {
          label: t('discomPack.structureCapacity'),
          value: capacity === null ? null : t('discomPack.units.kwp', { value: capacity }),
        },
        {
          label: t('discomPack.arrayCarried'),
          value:
            array?.kwp == null
              ? null
              : t('discomPack.systemValue', { kwp: array.kwp, count: array.modules }),
        },
      ],
      t,
    )}
    <p class="declaration">${t('discomPack.structuralDeclaration')}</p>
    ${signatory(data.company, t)}
  </section>`;
}

/**
 * The pack's PDF: the cover and the diagram, and the two declarations on a gate after the
 * installation, each part on a new page.
 */
export function renderDiscomPack(
  data: DiscomPackPrint,
  options: TemplateOptions = {},
): PrintDocument {
  const t = printCopy();
  const facts = discomPackFacts(data, t);
  const title = t('discomPack.title');
  const page = html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta
          http-equiv="Content-Security-Policy"
          content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:"
        />
        <title>${title} ${data.pack.projectNo}</title>
        <style>
          ${trusted(baseCss(options))}${trusted(companyCss)}${trusted(css)}
        </style>
      </head>
      <body>
        ${cover(data, facts, t)} ${diagramPart(data, t)}
        ${
          declaresInstalled(data.pack.gate)
            ? html`${earthingPart(data, facts, t)} ${structuralPart(data, facts, t)}`
            : ''
        }
      </body>
    </html>`;
  const fonts = options.fonts === 'viewer' ? '' : (interFontFaces().split('\n')[0] ?? '');
  const footer = html`<div
    style="width:100%;margin:0 15mm;display:flex;justify-content:space-between;font-family:Inter,system-ui,sans-serif;font-size:8pt;color:${lightColor('text-muted')};"
  >
    <style>
      ${trusted(fonts)}
    </style>
    <span
      >${data.company.brandName} · ${data.pack.projectNo} ·
      ${t(`discomPack.gates.${data.pack.gate}`)}</span
    >
    <span
      >${t('discomPack.printed', { date: formatDate(data.printedOn) })} ·
      <span class="pageNumber"></span>/<span class="totalPages"></span
    ></span>
  </div>`.value;
  return {
    html: page.value,
    options: {
      format: 'A4',
      margin: MARGIN,
      headerTemplate: '<span></span>',
      footerTemplate: footer,
    },
  };
}
