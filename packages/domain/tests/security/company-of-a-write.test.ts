import { isPlatformOnlyPermission, newId, type PermissionKey, type Principal } from '@shakti/contracts';
import {
  asMigrator, asPrincipal, closeDb, entityMatrixFixture, principalFor, removeEntityMatrixFixture, type EntityMatrixFixture,
} from '@shakti/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { z } from 'zod';
import { writeFileSync } from 'node:fs';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { commands } from '../../src/command/registry';
import { runCommand } from '../../src/command/run-command';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import * as I from './command-inputs';

const inputs: Record<string, unknown> = { ...I.RESTRICTED_INPUTS, ...I.PEOPLE_ONLY_INPUTS, ...I.PLATFORM_INPUTS, ...I.VISIT_TOOL_INPUTS, ...I.J2_LOAN_INPUTS };
let f: EntityMatrixFixture;
beforeAll(async () => { f = await entityMatrixFixture(); });
afterAll(async () => { await removeEntityMatrixFixture(); await closeDb(); });

function sample(s: any, name = ''): any {
  if (s.const !== undefined) return s.const;
  if (s.enum) return s.enum[0];
  const u = s.oneOf ?? s.anyOf ?? s.allOf;
  if (u) return sample(u.find((x: any) => x.type !== 'null') ?? u[0], name);
  switch (Array.isArray(s.type) ? s.type[0] : s.type) {
    case 'object': return Object.fromEntries(Object.entries(s.properties ?? {}).filter(([k]) => (s.required ?? []).includes(k)).map(([k, v]) => [k, sample(v, k)]));
    case 'array': return s.minItems ? [sample(s.items, name)] : [];
    case 'integer': case 'number': return s.minimum ?? 1;
    case 'boolean': return true;
    case 'null': return null;
    case 'string':
      if (s.format === 'uuid') return newId();
      if (s.format === 'date') return '2031-04-01';
      if (s.format === 'date-time') return '2031-04-01T06:00:00.000Z';
      if (/sha/i.test(name)) return 'ab'.repeat(32);
      if (s.pattern?.includes('\\.')) return '100.00';
      return 'x'.repeat(Math.max(s.minLength ?? 1, 3));
    default: return 'x';
  }
}
const permsOf = (c: AnyCommand): PermissionKey[] => [
  ...(typeof c.permission === 'string' ? [c.permission] : c.permission.keys),
  ...(c.alsoRequires ?? []).map((a) => a.permission), ...(c.alsoRequiresByInput?.keys ?? []),
];
const TABLE: [RegExp, string][] = [
  [/^(lead|opportunity)Ids?$/, 'opportunities'], [/^(account|customer)Ids?$/, 'accounts'], [/^contactId$/, 'contacts'], [/^siteId$/, 'customer_sites'],
  [/^threadId$/, 'whatsapp_threads'], [/^messageIds?$/, 'whatsapp_messages'], [/^quoteId$/, 'quotes'], [/orderId$/i, 'sales_orders'], [/^purchaseOrderId$/, 'purchase_orders'],
  [/^dispatchId$/, 'dispatches'], [/^projectId$/, 'projects'], [/^taskId$/, 'tasks'], [/^tagId$/, 'tags'], [/^countId$/, 'stock_counts'], [/^receiptId$/, 'goods_receipts'],
  [/^ruleId$/, 'reorder_rules'], [/^employeeId$/, 'employees'], [/^(jobId)$/, 'import_jobs'], [/^claimId$/, 'warranty_claims'], [/^returnId$/, 'stock_returns'],
  [/^loanId$/, 'customer_loans'], [/^slotId$/, 'schedule_slots'], [/^gateId$/, 'subsidy_gates'], [/^milestoneId$/, 'payment_milestones'], [/^proformaId$/, 'proformas'],
  [/^priceListId$/, 'price_lists'], [/^pipelineId$/, 'pipelines'], [/^stageIds?$/, 'pipeline_stages'], [/^knowledgeFileId$/, 'knowledge_files'], [/^directiveId$/, 'playbook_directives'],
  [/^conversationId$/, 'ask_conversations'], [/^itemId$/, 'agent_actions'], [/^reservationId$/, 'reservations'], [/^surplusId$/, 'surplus_pool'], [/^serialId$/, 'serials'],
  [/^accrualId$/, 'incentive_accruals'], [/^sheetId$/, 'salary_sheets'], [/^eventIds$/, 'attendance_events'], [/^voucherId$/, 'tally_vouchers'], [/^caseId|^requestId$/, 'privacy_requests'],
  [/^incidentId$/, 'privacy_incidents'], [/^packId$/, 'discom_packs'], [/^cmcId$/, 'cmc_register'], [/^intakeId$/, 'document_intakes'], [/^documentId$/, 'documents'], [/^fileIds?$/, 'files'],
  [/^callId$/, 'calls'], [/^sizingId$/, 'sizings'], [/^templateId$/, 'whatsapp_templates'], [/^commandId$|^groupId$/, 'voice_commands'], [/^leaveTypeId$/, 'leave_types'],
];
const BY_COMMAND: [RegExp, string][] = [
  [/^hr\.employee/, 'employees'], [/^hr\.leave/, 'leave_requests'], [/^hr\.regularisation/, 'regularisations'], [/^finance\.expense/, 'expense_claims'], [/^procurement\.quote/, 'vendor_quotes'],
  [/^crm\.lender|^crm\.loan\.lender/, 'lenders'],
];
const rowOf = (t: string) => (f.rows as any)[t]?.find((r: any) => r.entities?.length === 1 && r.entities[0] === 1)?.key ?? (f.rows as any)[t]?.find((r: any) => r.entities?.includes(1))?.key;
function named(v: any, cmd: string, k = ''): any {
  if (Array.isArray(v)) return v.map((x) => named(x, cmd, k));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([kk, x]) => [kk, kk === 'entityId' && typeof x === 'number' ? 1 : named(x, cmd, kk)]));
  if (typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v)) {
    const t = BY_COMMAND.find(([r]) => r.test(cmd) && /^(id|quoteId|lenderId|claimId)$/.test(k))?.[1] ?? TABLE.find(([r]) => r.test(k))?.[1];
    return (t && rowOf(t)) ?? v;
  }
  return v;
}
const say = (e: any) => `${e.code ?? e.name}${e.details?.reason ? ':' + e.details.reason : ''}${e.code ? '' : ' ' + String(e.message).slice(0, 80)}`;

it('sweep', { timeout: 600_000 }, async () => {
  const out: string[] = [];
  for (const [name, c] of Object.entries(commands as Record<string, AnyCommand>)) {
    const perms = permsOf(c);
    if (perms.some((p) => isPlatformOnlyPermission(p))) { out.push(`${name}\tPLATFORM`); continue; }
    let input: any = inputs[name];
    let how = 'given';
    if (input === undefined) { input = sample(z.toJSONSchema(c.input, { io: 'input', unrepresentable: 'any' })); how = 'sampled'; }
    input = named(input, name);
    const p = c.input.safeParse(input);
    if (!p.success) { out.push(`${name}\tINVALID ${how}\t${JSON.stringify(p.error.issues.map((i: any) => [i.path.join('.'), i.message]))}`); continue; }
    const who = (ids: number[]): Principal => principalFor('executive', ids, { id: f.ownerId, teamId: f.teamIds[ids[0]!]!,
      permissions: [...principalFor('executive').permissions.filter((g) => !perms.includes(g.key)), ...[...new Set(perms)].map((key) => ({ key, scope: 'all' as const }))] });
    const requestId = newId();
    let b: string; let ev = 0; const onCommitted = (e: readonly unknown[]) => { ev += e.length; };
    try { const r = await executeCommand(who([2]), { requestId }, c, input, { onCommitted }); b = 'OK ' + JSON.stringify(r)?.slice(0, 60); } catch (e) { b = say(e); }
    let narrowed = '-';
    if (typeof input?.entityId === 'number') { try { await executeCommand(who([2]), { requestId, entityIds: [1] }, c, input); narrowed = 'OK'; } catch (e) { narrowed = say(e); } }
    const [wrote] = await asMigrator((m) => m`select (select count(*)::int from audit_logs where request_id = ${requestId} and outcome = 'ok') a, ${ev}::int o`);
    let a: string;
    try { await asPrincipal(who([1]), async (ctx) => { await runCommand(c, { context: ctx, audit, outbox }, input); throw new Error('ROLLBACK'); }); a = '?'; } catch (e: any) { a = e.message === 'ROLLBACK' ? 'OK' : say(e); }
    // The form's list is of both companies: company 2's form sent with company 1's records.
    let mixed = '-';
    if (typeof input?.entityId === 'number') {
      const both: Principal = { ...who([1, 2]) };
      try { await asPrincipal(both, async (ctx) => { await runCommand(c, { context: ctx, audit, outbox }, { ...input, entityId: 2 }); throw new Error('ROLLBACK'); }); mixed = '?'; } catch (e: any) { mixed = e.message === 'ROLLBACK' ? 'OK' : say(e); }
    }
    out.push([name, typeof input?.entityId === 'number' ? 'entity' : 'none', `B=${b}`, `narrow=${narrowed}`, `ok=${wrote!.a}/${wrote!.o}`, `A=${a}`, `mixed=${mixed}`, Object.keys(input ?? {}).join(',')].join('\t'));
  }
  writeFileSync('/tmp/claude-0/s/522614892499/scratchpad/fu-two-tabs/sweep.tsv', out.join('\n'));
  expect(1).toBe(1);
});
