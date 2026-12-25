// A PM Surya Ghar gate's pack for the electricity company (J10, docs/03-roadmap-appendix/phase4.md
// §8.3, PRD PRJ-03): one A4 PDF on the company's letterhead in four parts, each starting a new
// page: the cover (the installer, the project, the customer and site, the connection, the system
// supplied beside the system sized, the installed serials and the stage's
// documents), the single-line diagram (`sld.ts`), and, for a gate after the installation only
// (`declaresInstalled()`), the earthing declaration and the structural declaration. Every value comes
// from the project's records as `app.discom_pack_for_print()` reads them; a fact they lack prints
// "Not recorded yet". What is missing is listed to the office before the pack is made
// (`paper-gaps.ts`), never on it. No price, rate, cost or value, and a document by its requirement's name and the day it was filed only. Light
// theme, Inter embedded. Only the render worker prints it (ADR 0009).
import { SUBSIDY_STAGES, type DiscomPackForPrint, type SubsidyGateKey } from '@shakti/contracts';
import type { CompanyPrint } from './company';
import { printCopy, type PrintCopy } from './copy';
import {
  discomPackFacts,
  lineFacts,
  num,
  plain,
  text,
  type DiscomPackFacts,
  type Fact,
} from './discom-pack-facts';
import { formatDate } from './format';
import { html, type Html } from './html';
import {
  footWords,
  linesTable,
  paperDocument,
  paperHead,
  signingBlock,
  unbroken,
  type PrintDocument,
} from './paper';
import { singleLineDiagram, type SldFacts, type SldInverter } from './sld';
import type { TemplateOptions } from './styles';

/** What the pack's template prints: the pack's records, its company and the day it was printed. */
export interface DiscomPackPrint {
  pack: DiscomPackForPrint;
  company: CompanyPrint;
  /** "YYYY-MM-DD" in IST. */
  printedOn: string;
}

const css = `
.part{break-before:page;}
table.facts{width:100%;break-inside:avoid;}
table.facts th{font-weight:400;text-align:left;color:var(--text-muted);padding:4px 8px 4px 0;border-bottom:1px solid var(--border);width:34%;vertical-align:top;}
table.facts td{padding:4px 0;border-bottom:1px solid var(--border);vertical-align:top;overflow-wrap:anywhere;}
h3+table.lines{margin-top:0;}
/* No page holds one row of a table by itself. */
table.lines>tbody>tr:first-child{break-after:avoid;}
table.lines>tbody>tr:last-child{break-before:avoid;}
.missing{color:var(--text-muted);font-style:italic;}
.serials p{margin:0 0 4px;}
.declaration{margin:14px 0;}
.part .signs{margin-top:28px;max-width:90mm;}
svg.sld{display:block;width:100%;height:auto;margin:16px 0 12px;}
.sld-box rect{fill:var(--bg);stroke:var(--text);stroke-width:1.5;}
.sld-missing rect{stroke:var(--text-muted);stroke-dasharray:6 4;}
.sld-link line,.sld-earth line{stroke:var(--text);stroke-width:1.5;}
.sld text{font-family:Inter,system-ui,sans-serif;text-anchor:middle;fill:var(--text);font-size:12px;}
.sld .sld-title{font-size:13px;font-weight:590;}
.sld .sld-note{fill:var(--text-muted);}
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

/** The head of each part, the letterhead strip on the cover alone. */
function heading(data: DiscomPackPrint, part: string, t: PrintCopy, strip: boolean): Html {
  const { pack, company } = data;
  return paperHead(
    {
      company,
      title: part,
      facts: [
        [t('discomPack.project'), pack.projectNo],
        [t('discomPack.gate'), t(`discomPack.gates.${pack.gate}`)],
        [t('discomPack.prepared'), formatDate(pack.requestedAt)],
      ],
      strip,
    },
    t,
  );
}

/** Where the installer signs in ink: the company, "Authorised signatory", and the lines. */
function signatory(company: CompanyPrint, t: PrintCopy): Html {
  return signingBlock([
    {
      heading: t('paper.sign.for', { company: company.legalName }),
      note: t('discomPack.signatory'),
      rows: [
        { label: t('paper.sign.signature'), tall: true },
        { label: t('paper.sign.name') },
        { label: t('paper.sign.date') },
      ],
    },
  ]);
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
        : linesTable(
            [
              t('paper.columns.item'),
              t('discomPack.columns.details'),
              { num: t('paper.columns.quantity') },
            ],
            pack.lines.map(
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
            ),
          )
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
                    ${unbroken(item.serials)}
                  </p>`,
              )
      }
    </div>
    <h3>${t('discomPack.documentsHeading', { gate: t(`discomPack.gates.${pack.gate}`) })}</h3>
    ${
      pack.documents.length === 0
        ? html`<p class="missing">${t('discomPack.noDocuments')}</p>`
        : linesTable(
            [
              t('discomPack.columns.document'),
              t('discomPack.columns.needed'),
              t('discomPack.columns.filed'),
            ],
            pack.documents.map(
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
            ),
          )
    }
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
  const body = html`${cover(data, facts, t)} ${diagramPart(data, t)}
  ${
    declaresInstalled(data.pack.gate)
      ? html`${earthingPart(data, facts, t)} ${structuralPart(data, facts, t)}`
      : ''
  }`;
  const { company, pack, printedOn } = data;
  return paperDocument(
    {
      title: `${title} ${pack.projectNo}`,
      css,
      body,
      foot: footWords(
        {
          company,
          paper: `${title}, ${t(`discomPack.gates.${pack.gate}`)}`,
          number: pack.projectNo,
          printedOn,
        },
        t,
      ),
    },
    options,
  );
}
