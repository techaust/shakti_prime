import {
  DomainError,
  hasGrant,
  ImportJobDto,
  isPastHeadings,
  PreviewImportJobInput,
  type AccountImportMapping,
  type AccountImportRowInput,
  type ImplementedImportKind,
  type ImportDedupeDto,
  type ImportRowErrorDto,
  type ItemImportMapping,
  type LeadImportMapping,
  type PinCodeImportMapping,
  type VendorImportMapping,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import type { CommandContext } from '../../command/context';
import { checkAccountRow, companyNames, foldAccountRows } from '../../imports/accounts';
import { assertImportJobMove } from '../../imports/job-state';
import { checkLeadRow, firstRowByPhone, matchKey, type LeadRowLookups } from '../../imports/leads';
import { checkPinCodeRow } from '../../imports/pin-codes';
import { checkVendorRow, vendorsByGstin } from '../../imports/vendors';
import { previewOpeningStock } from '../../imports/opening-stock-preview';
import { previewInstalledBase } from '../../imports/installed-base';
import { itemsBySku, skusByBarcode } from '../../imports/commit-items';
import { planItemRow, readItemRow } from '../../imports/items';
import { vendorsNamed } from '../../queries/procurement/vendor-read';
import {
  assertEntityInScope,
  assertGroupImport,
  assertItemImport,
  assertInstalledBaseImport,
  assertVendorImport,
  assertNotPurged,
  countRows,
  implementedKind,
  jobState,
  loadJob,
  parseMappingFor,
  toImportJobDto,
  updateJob,
  type LoadedJob,
} from './shared';

/** Rows updated, and phones or names looked up, per statement. */
const CHUNK = 1000;
/** Existing customers suggested per row, at most. */
const MAX_SUGGESTIONS = 5;

interface RowFinding {
  row_no: number;
  state: 'valid' | 'invalid' | 'skipped';
  normalised_json: unknown;
  errors_json: ImportRowErrorDto[];
  dedupe_json: ImportDedupeDto | null;
}

interface FileRow {
  rowNo: number;
  raw: Record<string, string>;
}

/**
 * The pipelines and lead sources a row may name in this entity, as the caller sees them, and which
 * of the file's referral codes an active partner of the company has, each asked once of
 * `app.referral_partner_for_code()` (the definer `crm.lead.create` credits a lead through).
 */
async function lookups(
  tx: RequestTx,
  entityId: number,
  mayMakeDealer: boolean,
  codes: readonly string[],
): Promise<LeadRowLookups> {
  const p = schema.pipelines;
  const pipelines = await tx
    .select({ key: p.key })
    .from(p)
    .where(and(eq(p.isActive, true), or(isNull(p.entityId), eq(p.entityId, entityId))));
  const s = schema.leadSources;
  const sources = await tx.select({ code: s.code }).from(s).where(eq(s.isActive, true));
  const asked = [...new Set(codes.map((c) => c.trim().toUpperCase()).filter((c) => c !== ''))];
  const partners =
    asked.length === 0
      ? []
      : ((await tx.execute(sql`
          select x.code from jsonb_array_elements_text(${JSON.stringify(asked)}::jsonb) as x(code)
           where app.referral_partner_for_code(x.code, ${entityId}::smallint) is not null`)) as unknown as {
          code: string;
        }[]);
  return {
    pipelineKeys: new Set(pipelines.map((r) => r.key)),
    sourceCodes: new Set(sources.map((r) => r.code)),
    mayMakeDealer,
    referralCodes: new Set(partners.map((r) => r.code)),
  };
}

/**
 * Whether the caller may add a dealer (DOM-1): only a holder of `sales.credit.write` at company
 * scope, as on Account 360 and the lead form; any other row naming a dealer is refused.
 */
function mayMakeDealer(ctx: CommandContext): boolean {
  return hasGrant(ctx.principal.permissions, 'sales.credit.write', 'entity');
}

/** Leaves out the customers a job has added itself, with its leads or as its customers. */
function notAddedBy(accountId: SQL, jobId: string | undefined): SQL {
  if (jobId === undefined) return sql`true`;
  return sql`not exists (select 1 from import_rows mr
                          where mr.created_id = ${accountId} and mr.job_id = ${jobId}::uuid)
             and not exists (select 1 from opportunities mo
                               join import_rows mr on mr.created_id = mo.id and mr.job_id = ${jobId}::uuid
                              where mo.account_id = ${accountId})`;
}

/** Customers the caller can see with each phone: the dedupe suggestions of design §8. */
async function existingByPhone(
  tx: RequestTx,
  phones: readonly string[],
  exceptJob?: string,
): Promise<Map<string, ImportDedupeDto['existing']>> {
  const found = new Map<string, ImportDedupeDto['existing']>();
  const cp = schema.contactPhones;
  const ac = schema.accountContacts;
  const a = schema.accounts;
  const unique = [...new Set(phones)];
  for (let start = 0; start < unique.length; start += CHUNK) {
    const rows = await tx
      .select({ phone: cp.e164, contactId: cp.contactId, accountId: ac.accountId })
      .from(cp)
      .innerJoin(ac, eq(ac.contactId, cp.contactId))
      .innerJoin(a, and(eq(a.id, ac.accountId), isNull(a.archivedAt)))
      .where(
        and(
          inArray(cp.e164, unique.slice(start, start + CHUNK)),
          notAddedBy(sql`${a.id}`, exceptJob),
        ),
      )
      .orderBy(asc(cp.e164), asc(ac.accountId));
    for (const row of rows) {
      const list = found.get(row.phone) ?? [];
      const seen = list.some((m) => m.accountId === row.accountId && m.contactId === row.contactId);
      if (!seen && list.length < MAX_SUGGESTIONS) {
        list.push({ accountId: row.accountId, contactId: row.contactId, matchedBy: 'phone' });
      }
      found.set(row.phone, list);
    }
  }
  return found;
}

function pairKey(pair: { name: string; village: string }): string {
  return `${pair.village}\u0000${pair.name}`;
}

/**
 * Customers the caller can see whose contact has the row's name and whose site is in the row's
 * village, compared through `matchKey` on both sides: the second dedupe suggestion of design §8,
 * for the many farmers a file lists without the number the office already has. The database
 * keeps each side's key as a stored column (`customer_sites.village_key`, `contacts.name_key`),
 * so each equality is an index condition under the policies (docs/05-database.md §4.2) and the
 * search stays fast however many customers the group has (docs/04-architecture-appendix/import-scale.md).
 */
export async function existingByNameAndVillage(
  tx: RequestTx,
  pairs: readonly { name: string; village: string }[],
  exceptJob?: string,
): Promise<Map<string, ImportDedupeDto['existing']>> {
  const found = new Map<string, ImportDedupeDto['existing']>();
  const unique = [...new Map(pairs.map((p) => [pairKey(p), p])).values()];
  for (let start = 0; start < unique.length; start += CHUNK) {
    const wanted = JSON.stringify(unique.slice(start, start + CHUNK));
    const rows = (await tx.execute(sql`
      with wanted as (
        select distinct x.village, x.name from jsonb_to_recordset(${wanted}::jsonb) as x(village text, name text)
      )
      select distinct w.village, w.name, ac.account_id as "accountId", ac.contact_id as "contactId"
        from wanted w
        join customer_sites s on s.village_key = w.village and s.archived_at is null
        join accounts a on a.id = s.account_id and a.archived_at is null
        join account_contacts ac on ac.account_id = s.account_id
        join contacts c on c.id = ac.contact_id and c.archived_at is null and c.name_key = w.name
       where ${notAddedBy(sql`a.id`, exceptJob)}
       order by w.village, w.name, "accountId", "contactId"`)) as unknown as {
      village: string;
      name: string;
      accountId: string;
      contactId: string;
    }[];
    for (const row of rows) {
      const key = pairKey(row);
      const list = found.get(key) ?? [];
      if (list.length < MAX_SUGGESTIONS) {
        list.push({
          accountId: row.accountId,
          contactId: row.contactId,
          matchedBy: 'name_village',
        });
      }
      found.set(key, list);
    }
  }
  return found;
}

/** Phone matches first, then name and village matches of another customer, five at most. */
function suggestions(
  byPhone: ImportDedupeDto['existing'],
  byNameVillage: ImportDedupeDto['existing'],
): ImportDedupeDto['existing'] {
  const merged = [...byPhone];
  for (const match of byNameVillage) {
    const seen = merged.some(
      (m) => m.accountId === match.accountId && m.contactId === match.contactId,
    );
    if (!seen && merged.length < MAX_SUGGESTIONS) merged.push(match);
  }
  return merged;
}

interface Candidate {
  rowNo: number;
  phone: string;
  name: string;
  village: string | undefined;
}

/** The existing customers a row may already be: all of them, and those with its phone. */
interface Suggestions {
  (rowNo: number): ImportDedupeDto['existing'];
  byPhone(rowNo: number): ImportDedupeDto['existing'];
}

/**
 * The existing customers each valid row may already be, by its phone and its name and village; those
 * `exceptJob` has added itself are left out.
 */
async function customerSuggestions(
  tx: RequestTx,
  valid: readonly Candidate[],
  exceptJob?: string,
): Promise<Suggestions> {
  const byPhone = await existingByPhone(
    tx,
    valid.map((v) => v.phone),
    exceptJob,
  );
  const pairs = new Map<number, { name: string; village: string }>();
  for (const v of valid) {
    const name = matchKey(v.name);
    const village = matchKey(v.village);
    if (name !== '' && village !== '') pairs.set(v.rowNo, { name, village });
  }
  const namesakes = await existingByNameAndVillage(tx, [...pairs.values()], exceptJob);
  const phoneOf = new Map(valid.map((v) => [v.rowNo, v.phone]));
  const phoneMatches = (rowNo: number) => byPhone.get(phoneOf.get(rowNo) ?? '') ?? [];
  const all = (rowNo: number) => {
    const pair = pairs.get(rowNo);
    return suggestions(
      phoneMatches(rowNo),
      pair === undefined ? [] : (namesakes.get(pairKey(pair)) ?? []),
    );
  };
  return Object.assign(all, { byPhone: phoneMatches });
}

function invalid(rowNo: number, errors: ImportRowErrorDto[]): RowFinding {
  return {
    row_no: rowNo,
    state: 'invalid',
    normalised_json: null,
    errors_json: errors,
    dedupe_json: null,
  };
}

/**
 * Leads (design §8): every row through the `crm.lead.create` input and the entity's pipelines and
 * lead sources; a repeat of an earlier row's phone is skipped; an existing customer is suggested.
 */
async function previewLeads(
  ctx: CommandContext,
  rows: readonly FileRow[],
  mapping: LeadImportMapping,
  entityId: number,
): Promise<RowFinding[]> {
  const codeColumn = mapping.columns.referralCode;
  const codes = codeColumn === undefined ? [] : rows.map((row) => row.raw[codeColumn] ?? '');
  const known = await lookups(ctx.tx, entityId, mayMakeDealer(ctx), codes);
  const checked = rows.map((row) => ({
    rowNo: row.rowNo,
    check: checkLeadRow(row.raw, mapping, entityId, known),
  }));
  const repeats = firstRowByPhone(checked.map((c) => ({ rowNo: c.rowNo, phone: c.check.phone })));
  const existing = await customerSuggestions(
    ctx.tx,
    checked.flatMap(({ rowNo, check }): Candidate[] =>
      check.state === 'valid'
        ? [
            {
              rowNo,
              phone: check.phone,
              name: check.input.contact?.name ?? '',
              village: check.input.site?.village,
            },
          ]
        : [],
    ),
  );
  return checked.map(({ rowNo, check }) => {
    if (check.state === 'invalid') return invalid(rowNo, check.errors);
    const inFileRowNo = repeats.get(rowNo) ?? null;
    const matches = existing(rowNo);
    return {
      row_no: rowNo,
      state: inFileRowNo === null ? 'valid' : 'skipped',
      normalised_json: check.input,
      errors_json: [],
      dedupe_json:
        inFileRowNo === null && matches.length === 0 ? null : { inFileRowNo, existing: matches },
    };
  });
}

/**
 * Customers (design §6.3): each row through `AccountImportRowInput`, its company named by code or
 * name among the request's companies; rows of one customer fold into the first, which takes on
 * every company they name and every different site they give; an existing customer is suggested,
 * as for leads, and one the importer can see with the row's mobile number is the customer the row
 * is added to (`existingAccountId`), instead of a new one.
 */
async function previewAccounts(
  ctx: CommandContext,
  rows: readonly FileRow[],
  mapping: AccountImportMapping,
  entityId: number,
): Promise<RowFinding[]> {
  const e = schema.entities;
  const companies = companyNames(
    await ctx.tx
      .select({ id: e.id, code: e.code, brandName: e.brandName, legalName: e.legalName })
      .from(e)
      .where(and(inArray(e.id, [...ctx.entityIds]), isNull(e.archivedAt))),
  );
  const checked = rows.map((row) => ({
    rowNo: row.rowNo,
    check: checkAccountRow(row.raw, mapping, entityId, companies, mayMakeDealer(ctx)),
  }));
  const folded = foldAccountRows(checked);
  const existing = await customerSuggestions(
    ctx.tx,
    checked.flatMap(({ rowNo, check }): Candidate[] =>
      check.state === 'valid' && !folded.repeats.has(rowNo)
        ? [
            {
              rowNo,
              phone: check.phone,
              name: check.input.contact.name,
              village: check.input.site?.village,
            },
          ]
        : [],
    ),
  );
  // The owner's rule (05-10-2026): a number a customer the importer can see already has links
  // the row to that customer, so no second record is made.
  const linkOf = (firstRowNo: number) => existing.byPhone(firstRowNo)[0]?.accountId;
  return checked.map(({ rowNo, check }) => {
    if (check.state === 'invalid') return invalid(rowNo, check.errors);
    const inFileRowNo = folded.repeats.get(rowNo) ?? null;
    if (inFileRowNo !== null) {
      // A row linked to an existing customer adds only its companies: the sites stay as they are.
      const site =
        check.input.site !== undefined && linkOf(inFileRowNo) !== undefined
          ? ('kept' as const)
          : folded.sites.get(rowNo);
      return {
        row_no: rowNo,
        state: 'skipped',
        normalised_json: check.input,
        errors_json: [],
        dedupe_json: { inFileRowNo, existing: [], ...(site === undefined ? {} : { site }) },
      };
    }
    const matches = existing(rowNo);
    const linkedTo = linkOf(rowNo);
    // Kept on a linked row, so a customer archived since the check is made anew with them all.
    const moreSites = folded.moreSites.get(rowNo);
    const input: AccountImportRowInput = {
      ...check.input,
      entityIds: folded.companies.get(rowNo) ?? check.input.entityIds,
      ...(moreSites === undefined ? {} : { moreSites }),
      ...(linkedTo === undefined ? {} : { existingAccountId: linkedTo }),
    };
    return {
      row_no: rowNo,
      state: 'valid',
      normalised_json: input,
      errors_json: [],
      dedupe_json:
        matches.length === 0
          ? null
          : {
              inFileRowNo: null,
              existing: matches,
              ...(linkedTo === undefined
                ? {}
                : {
                    linkedTo,
                    ...(check.input.site === undefined ? {} : { site: 'kept' as const }),
                  }),
            },
    };
  });
}

/** The PIN code master (CRM-02): each office checked; an office listed twice is skipped. */
function previewPinCodes(rows: readonly FileRow[], mapping: PinCodeImportMapping): RowFinding[] {
  const first = new Map<string, number>();
  return rows.map((row) => {
    const check = checkPinCodeRow(row.raw, mapping);
    if (check.state === 'invalid') return invalid(row.rowNo, check.errors);
    const earlier = first.get(check.key);
    if (earlier === undefined) first.set(check.key, row.rowNo);
    return {
      row_no: row.rowNo,
      state: earlier === undefined ? 'valid' : 'skipped',
      normalised_json: check.input,
      errors_json: [],
      dedupe_json: earlier === undefined ? null : { inFileRowNo: earlier, existing: [] },
    };
  });
}

/**
 * U1: a vendor list. Each row is checked; a GSTIN listed twice is skipped after its first row, and
 * a GSTIN of an archived vendor is refused, since an import changes no archived vendor, unless the
 * rollback of an earlier import archived it, which this import then brings back. A GSTIN already
 * in the master updates that vendor when the rows are added, which the row names; one entered since
 * the file was brought in is pointed out. A row with no GSTIN is one new vendor
 * whatever its name, so the vendors, archived ones too, and the other row of the file that share
 * its name are suggested, as an import of customers suggests a namesake: the person decides, and the row
 * stays ready.
 */
async function previewVendors(
  tx: RequestTx,
  rows: readonly FileRow[],
  mapping: VendorImportMapping,
  /** When the file was brought in. */
  since: Date,
): Promise<RowFinding[]> {
  const checks = rows.map((row) => ({ rowNo: row.rowNo, check: checkVendorRow(row.raw, mapping) }));
  const known = await vendorsByGstin(
    tx,
    checks.flatMap(({ check }) => (check.gstin === null ? [] : [check.gstin])),
  );
  const namesakes = await vendorsNamed(
    tx,
    checks.flatMap(({ check }) =>
      check.state === 'valid' && check.gstin === null ? [check.input.vendor.name] : [],
    ),
    { archivedToo: true },
  );
  const first = new Map<string, number>();
  // The first two rows that add or update a vendor of each name: enough to name another row to any.
  const rowsNamed = new Map<string, number[]>();
  const findings = checks.map(({ rowNo, check }): RowFinding => {
    if (check.state === 'invalid') return invalid(rowNo, check.errors);
    const vendor = check.gstin === null ? undefined : known.get(check.gstin);
    if (vendor !== undefined && !vendor.isActive && !vendor.archivedByRollback) {
      return invalid(rowNo, [{ field: 'gstin', code: 'vendor_archived' }]);
    }
    const earlier = check.gstin === null ? undefined : first.get(check.gstin);
    if (check.gstin !== null && earlier === undefined) first.set(check.gstin, rowNo);
    const name = matchKey(check.input.vendor.name);
    if (earlier === undefined && name !== '') {
      const named = rowsNamed.get(name) ?? [];
      if (named.length < 2) rowsNamed.set(name, [...named, rowNo]);
    }
    return {
      row_no: rowNo,
      state: earlier === undefined ? 'valid' : 'skipped',
      normalised_json: check.input,
      errors_json: [],
      dedupe_json:
        earlier !== undefined
          ? { inFileRowNo: earlier, existing: [] }
          : vendor !== undefined
            ? {
                inFileRowNo: null,
                existing: [],
                updates: vendor.id,
                ...(new Date(vendor.createdAt) > since ? { enteredSince: true as const } : {}),
              }
            : null,
    };
  });
  return findings.map((finding, index) => {
    const check = checks[index]?.check;
    if (finding.state !== 'valid' || check?.state !== 'valid' || check.gstin !== null) {
      return finding;
    }
    const name = matchKey(check.input.vendor.name);
    const vendors = (namesakes.get(name) ?? []).map((v) => v.id);
    const sameNameRowNo = rowsNamed.get(name)?.find((rowNo) => rowNo !== finding.row_no);
    if (vendors.length === 0 && sameNameRowNo === undefined) return finding;
    return {
      ...finding,
      dedupe_json: {
        inFileRowNo: null,
        existing: [],
        ...(vendors.length === 0 ? {} : { vendors }),
        ...(sameNameRowNo === undefined ? {} : { sameNameRowNo }),
      },
    };
  });
}

/** Whether a ready row may already be on the list, and is not added to the record it matched. */
function isSuggested(finding: RowFinding): boolean {
  const dedupe = finding.dedupe_json;
  if (dedupe === null) return false;
  return (
    dedupe.existing.length > 0 ||
    dedupe.vendors !== undefined ||
    dedupe.sameNameRowNo !== undefined ||
    dedupe.enteredSince === true
  );
}

/**
 * The catalogue's items (phase3 §6.1, C5): each row read and checked as the item it makes or
 * changes, against the catalogue as it stands; a code listed again later in the file is skipped;
 * a barcode another item of the catalogue or an earlier row of the file has refuses the row.
 */
async function previewItems(
  ctx: CommandContext,
  rows: readonly FileRow[],
  mapping: ItemImportMapping,
): Promise<RowFinding[]> {
  const read = rows.map((row) => ({ rowNo: row.rowNo, read: readItemRow(row.raw, mapping) }));
  const valid = read.flatMap((r) => (r.read.state === 'valid' ? [r.read.input] : []));
  const existing = await itemsBySku(
    ctx.tx,
    valid.map((v) => v.sku),
  );
  const holders = await skusByBarcode(
    ctx.tx,
    valid.flatMap((v) => (v.given.barcode === undefined ? [] : [v.given.barcode])),
  );
  const firstBySku = new Map<string, number>();
  const firstByBarcode = new Map<string, number>();
  return read.map(({ rowNo, read: r }): RowFinding => {
    if (r.state === 'invalid') return invalid(rowNo, r.errors);
    const earlier = firstBySku.get(r.input.sku);
    if (earlier !== undefined) {
      return {
        row_no: rowNo,
        state: 'skipped',
        normalised_json: r.input,
        errors_json: [],
        dedupe_json: { inFileRowNo: earlier, existing: [] },
      };
    }
    const item = existing.get(r.input.sku);
    const plan = planItemRow(r.input, item);
    if (plan.kind === 'refused') return invalid(rowNo, plan.errors);
    const barcode = r.input.given.barcode;
    if (barcode !== undefined) {
      const holder = holders.get(barcode);
      if ((holder !== undefined && holder !== r.input.sku) || firstByBarcode.has(barcode)) {
        return invalid(rowNo, [{ field: 'barcode', code: 'barcode_taken' }]);
      }
      firstByBarcode.set(barcode, rowNo);
    }
    firstBySku.set(r.input.sku, rowNo);
    return {
      row_no: rowNo,
      state: 'valid',
      normalised_json: item === undefined ? r.input : { ...r.input, existingItemId: item.id },
      errors_json: [],
      dedupe_json: null,
    };
  });
}

/**
 * The companies through which the caller sees each customer a row is linked to: the relationships
 * the policies let them read, every one in the request. The worker that adds the rows acts for
 * these too, so it meets each customer as the preview did.
 */
async function companiesSeenThrough(
  tx: RequestTx,
  findings: readonly RowFinding[],
): Promise<number[]> {
  const linked = [...new Set(findings.flatMap((f) => f.dedupe_json?.linkedTo ?? []))];
  const ae = schema.accountEntities;
  const seen = new Set<number>();
  for (let start = 0; start < linked.length; start += CHUNK) {
    const rows = await tx
      .selectDistinct({ entityId: ae.entityId })
      .from(ae)
      .where(inArray(ae.accountId, linked.slice(start, start + CHUNK)));
    for (const row of rows) seen.add(row.entityId);
  }
  return [...seen].sort((x, y) => x - y);
}

/**
 * The companies the ready rows of a job name, the job's own first, each once, then those through
 * which the caller sees a customer a row is linked to.
 */
function jobCompanies(
  entityId: number,
  findings: readonly RowFinding[],
  seenThrough: readonly number[],
): number[] {
  const ids = [entityId];
  for (const f of findings) {
    if (f.state !== 'valid') continue;
    const named = (f.normalised_json as { entityIds?: number[] }).entityIds;
    for (const id of named ?? []) if (!ids.includes(id)) ids.push(id);
  }
  for (const id of seenThrough) if (!ids.includes(id)) ids.push(id);
  return ids;
}

/** What a check of a job's rows found, and the job as it left it. */
interface CheckedJob {
  job: LoadedJob;
  /** For the audit row of the command that ran the check. */
  found: {
    state: 'previewed';
    validRows: number;
    invalidRows: number;
    skippedRows: number;
    suggested: number;
    linked: number;
    companies: number | null;
  };
}

/**
 * The rows a check reads. Once some of a job's rows are added, only the ones that wait: the ready
 * rows its batches held back, each with the matches it was shown, and the rows of the file that
 * repeat one of them. The rows added stay as they are, and so does a row the adding refused.
 */
async function rowsToCheck(tx: RequestTx, { job }: LoadedJob): Promise<(FileRow & ShownRow)[]> {
  const r = schema.importRows;
  const waiting = sql`(${r.state} = 'valid' or (${r.state} = 'skipped' and exists (
    select 1 from import_rows held
     where held.job_id = ${r.jobId} and held.state = 'valid'
       and held.row_no = (${r.dedupeJson} ->> 'inFileRowNo')::int)))`;
  return (await tx
    .select({ rowNo: r.rowNo, raw: r.rawJson, shown: r.dedupeJson })
    .from(r)
    .where(and(eq(r.jobId, job.id), job.committedRows > 0 ? waiting : undefined))
    .orderBy(asc(r.rowNo))) as (FileRow & ShownRow)[];
}

/**
 * Checks the rows of a mapped job against the records as they stand and keeps what it finds, on
 * the rows and in the job's counts; the job is then `previewed`. The preview runs it; so does the
 * start of adding when a customer or vendor a row may be has come since (`rowsMatchedSince`), and
 * the last batch when some rows were held back for one. A job with rows added is checked for the
 * rows that wait alone (`rowsToCheck`). The worker acts for the companies the rows name, which can
 * be fewer than the person checked them in, so a customer shown before stays shown.
 */
export async function checkJobRows(ctx: CommandContext, loaded: LoadedJob): Promise<CheckedJob> {
  const { entityId } = loaded.job;
  const kind = implementedKind(loaded.job);
  const all = await rowsToCheck(ctx.tx, loaded);
  // A row with more parts than the headings may have been cut at a comma, so none of its cells is
  // read: it is one to correct, whatever it says.
  const past = (loaded.job.columnsJson as string[]).filter(isPastHeadings);
  const isCut = (row: FileRow) => past.some((column) => (row.raw[column] ?? '') !== '');
  const rows = past.length === 0 ? all : all.filter((row) => !isCut(row));

  const mapping = loaded.job.mappingJson;
  const findings =
    kind === 'leads'
      ? await previewLeads(ctx, rows, parseMappingFor('leads', mapping), entityId)
      : kind === 'accounts'
        ? await previewAccounts(ctx, rows, parseMappingFor('accounts', mapping), entityId)
        : kind === 'vendors'
          ? await previewVendors(
              ctx.tx,
              rows,
              parseMappingFor('vendors', mapping),
              loaded.job.createdAt,
            )
          : kind === 'pin_codes'
            ? previewPinCodes(rows, parseMappingFor('pin_codes', mapping))
            : kind === 'items'
              ? await previewItems(ctx, rows, parseMappingFor('items', mapping))
              : // H1 stock ledger, and R3's installed base
                (kind === 'installed_base'
                  ? await previewInstalledBase(
                      ctx.tx,
                      rows,
                      parseMappingFor('installed_base', mapping),
                      entityId,
                      ctx.now,
                    )
                  : await previewOpeningStock(
                      ctx.tx,
                      rows,
                      parseMappingFor('opening_stock', mapping),
                      entityId,
                    )
                ).map((finding, index): RowFinding => {
                  const rowNo = rows[index]?.rowNo ?? 0;
                  return finding.state === 'invalid'
                    ? invalid(rowNo, finding.errors)
                    : {
                        row_no: rowNo,
                        state: 'valid',
                        normalised_json: finding.input,
                        errors_json: [],
                        dedupe_json: null,
                      };
                });

  if (loaded.job.state === 'committing') {
    findings.forEach((finding, index) => {
      const before = rows[index]?.shown?.existing ?? [];
      if (finding.state !== 'valid' || before.length === 0) return;
      finding.dedupe_json = {
        ...(finding.dedupe_json ?? { inFileRowNo: null }),
        existing: suggestions(finding.dedupe_json?.existing ?? [], before),
      };
    });
  }

  if (rows.length < all.length) {
    for (const row of all.filter(isCut)) {
      findings.push(invalid(row.rowNo, [{ field: 'row', code: 'more_than_headings' }]));
    }
  }

  for (let start = 0; start < findings.length; start += CHUNK) {
    const chunk = JSON.stringify(findings.slice(start, start + CHUNK));
    await ctx.tx.execute(sql`
      update import_rows r
         set state = x.state, normalised_json = x.normalised_json, errors_json = x.errors_json,
             dedupe_json = x.dedupe_json, held_back = false, updated_by = ${ctx.principal.id}
        from jsonb_to_recordset(${chunk}::jsonb)
             as x(row_no int, state text, normalised_json jsonb, errors_json jsonb, dedupe_json jsonb)
       where r.job_id = ${loaded.job.id} and r.row_no = x.row_no`);
  }

  // A row added counts as ready still, so the rows added are never more than the ready ones.
  const counts = {
    validRows:
      (await countRows(ctx.tx, loaded.job.id, 'valid')) +
      (await countRows(ctx.tx, loaded.job.id, 'committed')),
    invalidRows: await countRows(ctx.tx, loaded.job.id, 'invalid'),
    skippedRows: await countRows(ctx.tx, loaded.job.id, 'skipped'),
  };
  const found =
    kind === 'pin_codes' || kind === 'items'
      ? null
      : jobCompanies(entityId, findings, await companiesSeenThrough(ctx.tx, findings));
  // The undo acts for the companies of the rows added too.
  const companyIds =
    found === null || loaded.job.committedRows === 0
      ? found
      : [...new Set([...(loaded.job.entityIds ?? []), ...found])];
  const job = await updateJob(ctx.tx, loaded, {
    state: 'previewed',
    ...counts,
    entityIds: companyIds,
    updatedBy: ctx.principal.id,
  });

  return {
    job,
    found: {
      state: 'previewed',
      ...counts,
      suggested: findings.filter(isSuggested).length,
      linked: findings.filter((f) => f.dedupe_json?.linkedTo !== undefined).length,
      companies: companyIds?.length ?? null,
    },
  };
}

/** What a check showed on a row. */
interface ShownRow {
  shown: ImportDedupeDto | null;
}

/** A ready row as its look-up reads it again. */
interface ReadyRow extends ShownRow {
  rowNo: number;
  phone: string | null;
  name: string | null;
  village: string | null;
  gstin: string | null;
}

/** The kinds that add a customer or a vendor another job may be adding as well. */
export function addsPeopleOrVendors(kind: ImplementedImportKind): boolean {
  return kind === 'leads' || kind === 'accounts' || kind === 'vendors';
}

/**
 * The ready rows, all of a job's or those given, that may be a customer or vendor nobody was shown:
 * the same look-up the check makes, by phone, by name and village, by a vendor's name and by its
 * GSTIN, against what the check kept on each row. So a customer or vendor who came since the check is seen before
 * a second one is added: when adding starts, and again as each batch goes in. What the job has
 * added itself is no news, nor is one more of a name whose row shows as many as it can. The other
 * kinds match nothing by name.
 */
export async function rowsMatchedSince(
  tx: RequestTx,
  loaded: LoadedJob,
  among?: readonly number[],
): Promise<number[]> {
  const kind = implementedKind(loaded.job);
  if (!addsPeopleOrVendors(kind)) return [];
  const r = schema.importRows;
  const cell = (path: string) => sql<string | null>`${r.normalisedJson} #>> ${path}::text[]`;
  const rows = (await tx
    .select({
      rowNo: r.rowNo,
      phone: cell('{contact,phone}'),
      name: cell(kind === 'vendors' ? '{vendor,name}' : '{contact,name}'),
      village: cell('{site,village}'),
      gstin: cell('{vendor,gstin}'),
      shown: r.dedupeJson,
    })
    .from(r)
    .where(
      and(
        eq(r.jobId, loaded.job.id),
        eq(r.state, 'valid'),
        among === undefined ? undefined : inArray(r.rowNo, [...among]),
      ),
    )
    .orderBy(asc(r.rowNo))) as ReadyRow[];
  if (kind === 'vendors') {
    const known = await vendorsByGstin(
      tx,
      rows.flatMap((row) => row.gstin ?? []),
    );
    // A vendor who has the row's GSTIN by now, where the check showed none, or another.
    const taken = rows.flatMap((row) => {
      const vendor = row.gstin === null ? undefined : known.get(row.gstin);
      return vendor === undefined || vendor.id === row.shown?.updates ? [] : [row.rowNo];
    });
    const unnumbered = rows.filter((row) => row.gstin === null);
    const named = await vendorsNamed(
      tx,
      unnumbered.map((row) => row.name ?? ''),
      { archivedToo: true, exceptJob: loaded.job.id },
    );
    const alike = unnumbered.flatMap((row) => {
      const shown = row.shown?.vendors ?? [];
      const now = named.get(matchKey(row.name)) ?? [];
      const news = shown.length < MAX_SUGGESTIONS && now.some((v) => !shown.includes(v.id));
      return news ? [row.rowNo] : [];
    });
    return [...taken, ...alike].sort((a, b) => a - b);
  }
  const now = await customerSuggestions(
    tx,
    rows.map((row) => ({
      rowNo: row.rowNo,
      phone: row.phone ?? '',
      name: row.name ?? '',
      village: row.village ?? undefined,
    })),
    loaded.job.id,
  );
  return rows.flatMap((row) => {
    const shown = row.shown?.existing ?? [];
    const byPhone = shown.filter((s) => s.matchedBy === 'phone');
    // A customer shown for its name alone who has the row's number by now is news as well: a row
    // of a customers file is then added to that customer.
    const news = now(row.rowNo).some((m) =>
      m.matchedBy === 'phone'
        ? byPhone.length < MAX_SUGGESTIONS && !byPhone.some((s) => s.accountId === m.accountId)
        : shown.length < MAX_SUGGESTIONS && !shown.some((s) => s.accountId === m.accountId),
    );
    return news ? [row.rowNo] : [];
  });
}

/**
 * `imports.job.preview` (IMP-01): every row checked through the input its commit uses, with the
 * findings of each kind: leads and customers with dedupe suggestions by phone and by name and
 * village, each labelled with its reason, and a repeat of an earlier row skipped (for customers,
 * folded into it); offices of the PIN code master checked against the directory's form; vendors
 * with no GSTIN suggested the vendors and the other row of their name. A match
 * with an existing customer or vendor is only suggested, and the row still imports as a new one, except a
 * customers row with the mobile number of a customer the caller can see, which is added to that
 * customer. The job records the companies its ready rows name, its own first, and those through
 * which the caller sees a customer a row is linked to: adding the rows and undoing them need a
 * request that acts for every one.
 */
export const previewImportJob = defineCommand({
  name: 'imports.job.preview',
  permission: 'imports.write',
  minScope: 'entity',
  input: PreviewImportJobInput,
  output: ImportJobDto,
  auditFields: [
    'state',
    'validRows',
    'invalidRows',
    'skippedRows',
    'suggested',
    'linked',
    'companies',
  ],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const loaded = await loadJob(ctx.tx, input.entityId, input.jobId, true);
    const before = jobState(loaded.job);
    assertImportJobMove(before, 'previewed');
    // Only a job left before adding is purged with nowhere to go; a finished one says its state.
    assertNotPurged(loaded.job);
    if (loaded.job.mappingJson === null) {
      throw new DomainError('conflict', 'the job has no mapping', { reason: 'import_job_state' });
    }
    const kind = implementedKind(loaded.job);
    if (kind === 'pin_codes') await assertGroupImport(ctx);
    if (kind === 'vendors') assertVendorImport(ctx.principal);
    if (kind === 'items') await assertItemImport(ctx);
    if (kind === 'installed_base') assertInstalledBaseImport(ctx.principal);

    const checked = await checkJobRows(ctx, loaded);

    ctx.audit({
      aggregateType: 'import_job',
      aggregateId: loaded.job.id,
      entityId: input.entityId,
      before: { state: before },
      after: checked.found,
    });

    return toImportJobDto(checked.job);
  },
});
