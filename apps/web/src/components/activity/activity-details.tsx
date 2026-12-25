'use client';

import type { AuditLogDto } from '@shakti/contracts';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  StatusBadge,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { PermissionNameKey, RoleNameKey } from '../../i18n/types';
import { actionTypeName } from '../../screens/agents';
import {
  actionKey,
  auditChanges,
  CONFIRM_METHODS,
  eventNameKey,
  SIGN_IN_DETAILS,
  type ChangeRow,
  type ChangeValue,
  type CodeGroup,
  WEEKDAY_CODES,
} from '../../screens/audit';
import { oneOf, wordsOf } from '../../screens/words';
import {
  BANK_PART_CODES,
  COMMISSION_BASES,
  DISPOSITION_NEXT_ACTIONS,
  ACCOUNT_TYPES,
  AGENT_ACTION_STATE_VALUES,
  AGENT_AUTONOMY_LEVELS,
  AGENT_FILTER_REASON_VALUES,
  AGENT_ROLES,
  AGENT_RUN_OUTCOME_VALUES,
  AGENT_DEMOTION_CAUSE_VALUES,
  agentNameKey,
  KNOWLEDGE_FILE_STATE_VALUES,
  KNOWLEDGE_SENSITIVITY_VALUES,
  KNOWLEDGE_SOURCE_VALUES,
  PLAYBOOK_AUDIENCE_VALUES,
  PLAYBOOK_RESOLUTION_VALUES,
  PLAYBOOK_STATE_VALUES,
  PLAYBOOK_TYPE_VALUES,
  CONSENT_CHANNELS,
  CONTACT_ROLES,
  ENTITY_CHANNEL_KINDS,
  INGEST_ASSIGNEES,
  INGEST_CHANNELS,
  INGEST_OUTCOMES,
  INGEST_SOURCE_PROVIDERS,
  CALL_PURPOSE_VALUES,
  CALL_TRANSCRIPT_FAILURE_VALUES,
  PROVIDER_CALL_STATUS_VALUES,
  COPILOT_NOTE_KIND_VALUES,
  TEMPLATE_OCCASION_VALUES,
  INBOUND_CALL_SERIES_VALUES,
  VOICE_SESSION_MODE_VALUES,
  WHATSAPP_HANDOFF_REASONS,
  WHATSAPP_MESSAGE_KINDS,
  CLICK_TO_DIAL_FLAG,
  WHATSAPP_TEMPLATE_CATEGORIES,
  WHATSAPP_TEMPLATE_PURPOSES,
  WHATSAPP_MILESTONES,
  QUOTE_SEND_CHANNELS,
  WHATSAPP_TEMPLATE_STATUSES,
  WHATSAPP_THREAD_HANDLERS,
  CONSENT_PURPOSES,
  CONSENT_SOURCES,
  CONTRASTS,
  CUSTOMER_LANGUAGES,
  DUPLICATE_REASONS,
  DUPLICATE_STATES,
  FILE_PURPOSES,
  FILE_SANITISING,
  FILE_SCAN_VERDICTS,
  FILE_STATUSES,
  IMPLEMENTED_IMPORT_KINDS,
  IMPORT_JOB_STATES,
  QUOTE_STATES,
  SALES_ORDER_STATES,
  TARGET_METRICS,
  TARGET_PERIODS,
  TARGET_SCOPES,
  WEBHOOK_PROVIDERS,
  QUOTE_ACCEPTED_VIA,
  COMMISSION_ACCRUAL_STATES,
  OPPORTUNITY_LOST_REASONS,
  OPPORTUNITY_NURTURE_REASONS,
  OPPORTUNITY_STATES,
  PDF_DOCUMENT_TYPES,
  PRICE_TIER_CODES,
  SAVED_VIEW_SCREENS,
  SCORE_FACTORS,
  SEGMENTS,
  SESSION_REVOKE_REASONS,
  STAGE_EXIT_FIELDS,
  SIZING_KINDS,
  SIZING_REASONS,
  SITE_TYPES,
  TASK_KINDS,
  TASK_STATES,
  THEMES,
  USER_STATUSES,
  // H1 stock ledger
  BIN_KINDS,
  STOCK_REASONS,
  TALLY_CONNECTOR_ALERTS,
  TALLY_SNAPSHOT_STATES,
  WAREHOUSE_KINDS,
  // R3 warranty claims
  WARRANTY_CLAIM_STATES,
  WARRANTY_SETTLEMENTS,
  // U2 purchase orders
  GOODS_RECEIPT_STATES,
  PURCHASE_ORDER_SENT_VIA,
  PURCHASE_ORDER_STATES,
  // HR1 people and leave
  LEAVE_MOVEMENT_KINDS,
  LEAVE_REQUEST_STATES,
  // F4 attendance and expense capture
  ATTENDANCE_EVENT_TYPES,
  ATTENDANCE_SITE_KINDS,
  EXPENSE_CLAIM_STATES,
  // HR2 attendance review and regularisation
  CHECK_IN_REVIEW_DECISIONS,
  REGULARISATION_STATES,
  // H2 reservations
  RESERVATION_STATES,
  // VC1 Voice Command mode
  VOICE_COMMAND_STATE_VALUES,
  // D2 dispatch
  DISPATCH_KINDS,
  DISPATCH_STATES,
  // R2 returns and the surplus pool
  RETURN_ANSWERS,
  RETURN_DECISIONS,
  RETURN_KINDS,
  RETURN_STATES,
  SURPLUS_STATES,
  // J2 customer loans
  CUSTOMER_LOAN_STATES,
  LOAN_DISPATCH_GATES,
  // Q1 labels
  LABEL_KINDS,
  AGEING_KINDS,
  // RP1a the report library
  REPORT_KEYS,
  REPORT_GROUPS,
  // H4 the stock reports
  INVENTORY_REPORTS,
  PURCHASE_ORDER_REPORT_VIEWS,
} from '../../screens/contract-values';
// J3 customer documents and requirements
import {
  DOCUMENT_KINDS,
  DOCUMENT_REQUIREMENT_KEYS,
  DOCUMENT_STEPS,
} from '../../screens/document-values';
// J7 document collection on WhatsApp
import {
  DOCUMENT_INTAKE_STATES,
  DOCUMENT_REVIEW_REASONS,
} from '../../screens/document-collection-values';
import { formatDate, formatDateTime, formatRupees } from '../../screens/format';
import { fileTypeKey, SCAN_STATUSES } from '../../screens/files';
import { LEAD_IMPORT_FIELDS } from '../../screens/import-wizard';
import { isScopeChoice, permissionMessageKey } from '../../screens/roles';
import { useErrorWords } from '../../i18n/use-error-words';
import { useCatalogueText } from '../catalogue/use-spec-text';
import { useDeviceName } from '../users/device-name';
import { OUTCOME_TONE } from './outcome';

/** The names the page brings, so that a value reads as words. */
interface Names {
  companies: Record<number, string>;
  /** Every screen's name by its id, for feedback about one. */
  screenNames: Record<string, string>;
}

/**
 * The Activity log's detail sheet for one row, loaded on demand by the log screen and shown while
 * it is mounted; closing it calls `onClose`.
 */
export function ActivityDetailsSheet({
  row,
  companies,
  screenNames,
  closeLabel,
  returnFocusTo,
  onClose,
}: {
  row: AuditLogDto;
  closeLabel: string;
  /** Where focus goes when the sheet closes: the row's View button. */
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
} & Names) {
  return (
    <Sheet
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <SheetContent closeLabel={closeLabel} returnFocusTo={returnFocusTo}>
        <ActivityDetails row={row} companies={companies} screenNames={screenNames} />
      </SheetContent>
    </Sheet>
  );
}

/**
 * One recorded action in a side sheet: who, when, where from, the result and, field by field,
 * what changed. Values read as words, amounts and dates; ids and raw data are never shown.
 */
export function ActivityDetails({ row, companies, screenNames }: { row: AuditLogDto } & Names) {
  const t = useTranslations('activity');
  const errorWords = useErrorWords(row.errorCode ?? undefined);
  const deviceName = useDeviceName();
  const changes = auditChanges(row.before, row.after, row.aggregateType);
  const named = changes.filter((c) => c.field !== undefined);
  const other = changes.filter((c) => c.field === undefined);
  const why =
    row.errorCode === null ? undefined : errorWords(row.errorCode, { fact: true, known: true });

  const facts: [string, ReactNode][] = [
    [t('sheet.when'), formatDateTime(row.createdAt)],
    [t('sheet.person'), row.actorName ?? t('system')],
    [
      t('sheet.company'),
      row.entityId === null ? t('noCompany') : (companies[row.entityId] ?? t('noCompany')),
    ],
    [
      t('sheet.outcome'),
      <StatusBadge key="outcome" tone={OUTCOME_TONE[row.outcome]}>
        {t(`outcome.${row.outcome}`)}
      </StatusBadge>,
    ],
  ];
  if (why !== undefined) facts.push([t('sheet.why'), why]);
  if (row.ip !== null)
    facts.push([
      t('sheet.address'),
      <span key="ip" className="break-all">
        {row.ip}
      </span>,
    ]);
  if (row.device !== null) facts.push([t('sheet.device'), deviceName(row.device)]);
  if (row.requestId !== null) {
    facts.push([
      t('sheet.reference'),
      <span key="reference" className="break-all">
        {row.requestId}
      </span>,
    ]);
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle>
          {t('sheet.title', { action: t(`actions.${actionKey(row.command)}`) })}
        </SheetTitle>
        <SheetDescription>{formatDateTime(row.createdAt)}</SheetDescription>
      </SheetHeader>
      <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-2">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-text-muted text-sm">{label}</dt>
            <dd className="min-w-0">{value}</dd>
          </div>
        ))}
      </dl>
      <section className="flex flex-col gap-3">
        <h3 className="text-h3">{t('sheet.changes')}</h3>
        {named.length === 0 && other.length === 0 ? (
          <p className="text-text-muted">{t('sheet.noChanges')}</p>
        ) : (
          <ChangeList rows={named} companies={companies} screenNames={screenNames} />
        )}
        {other.length === 0 ? null : (
          <>
            <h4 className="font-semibold">{t('sheet.other')}</h4>
            <ChangeList rows={other} companies={companies} screenNames={screenNames} />
          </>
        )}
      </section>
    </>
  );
}

function ChangeList({ rows, companies, screenNames }: { rows: ChangeRow[] } & Names) {
  const t = useTranslations('activity');
  if (rows.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((c) => (
        <li
          key={c.field ?? c.label}
          className="border-border flex flex-col gap-1 rounded-lg border p-3 text-sm"
        >
          <span className="font-medium">
            {c.field === undefined ? c.label : t(`fields.${c.field}`)}
          </span>
          <span className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2">
            <span className="text-text-muted">{t('sheet.before')}</span>
            <Value value={c.before} companies={companies} screenNames={screenNames} />
            <span className="text-text-muted">{t('sheet.after')}</span>
            <Value value={c.after} companies={companies} screenNames={screenNames} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Value({ value, companies, screenNames }: { value: ChangeValue } & Names) {
  const t = useTranslations('activity');
  const common = useTranslations('common');
  const users = useTranslations('users');
  const roles = useTranslations('roles');
  const roleEditor = useTranslations('adminRoles');
  const theme = useTranslations('theme');
  const code = useCodeText(screenNames);
  const leadField = useLeadFieldName();
  const settings = useTranslations('pipelineSettings');
  const catalogue = useCatalogueText();
  const text = (() => {
    switch (value.kind) {
      case 'empty':
        return <span className="text-text-muted">{t('sheet.empty')}</span>;
      case 'text':
        return value.text;
      case 'number':
        return String(value.value);
      case 'yesNo':
        return value.value ? common('yes') : common('no');
      case 'money':
        return /^-?\d+(\.\d{1,2})?$/.test(value.amount) ? formatRupees(value.amount) : value.amount;
      case 'time':
        return formatDateTime(value.iso);
      case 'date':
        return /^\d{4}-\d{2}-\d{2}$/.test(value.iso) ? formatDate(value.iso) : value.iso;
      case 'percent':
        return t('values.percent', { value: value.value });
      case 'code':
        return code(value.group, value.value);
      case 'stageFields':
        return value.fields
          .map((f) => (oneOf(STAGE_EXIT_FIELDS, f) ? settings(`stageField.${f}`) : wordsOf(f)))
          .join(', ');
      case 'codes':
        return value.values.map((v) => code(value.group, v)).join(t('values.listSeparator'));
      case 'specs':
        return (
          <span className="flex flex-col">
            {value.entries.map((e) => (
              <span key={e.key}>
                {t('values.spec', {
                  name: catalogue.specLabel(e.key),
                  value: catalogue.specValue(e.key, e.value),
                })}
              </span>
            ))}
          </span>
        );
      case 'mapping':
        return (
          <span className="flex flex-col">
            {value.columns.map((c) => (
              <span key={`column-${c.field}`}>
                {t('values.mappingColumn', { field: leadField(c.field), column: c.column })}
              </span>
            ))}
            {value.defaults.map((d) => (
              <span key={`default-${d.field}`}>
                {t('values.mappingDefault', { field: leadField(d.field), value: wordsOf(d.value) })}
              </span>
            ))}
          </span>
        );
      case 'userStatus': {
        const status = value.value;
        return oneOf(USER_STATUSES, status) ? users(`status.${status}`) : wordsOf(status);
      }
      case 'theme': {
        const choice = value.value;
        return oneOf(THEMES, choice) ? theme(choice) : wordsOf(choice);
      }
      case 'contrast': {
        const choice = value.value;
        return oneOf(CONTRASTS, choice) ? t(`values.contrast.${choice}`) : wordsOf(choice);
      }
      case 'role':
        return roles.has(value.value as RoleNameKey)
          ? roles(value.value as RoleNameKey)
          : wordsOf(value.value);
      case 'viewSettings':
        return t('values.viewSettings', {
          hidden: value.hidden,
          filters: value.filters,
          sorted: value.sorted ? 'yes' : 'no',
          density: value.density,
        });
      case 'endReason': {
        const ended = value.value;
        return oneOf(SESSION_REVOKE_REASONS, ended)
          ? users(`sessions.reason.${ended}`)
          : wordsOf(ended);
      }
      case 'grants':
        return value.grants.length === 0 ? (
          <span className="text-text-muted">{roleEditor('scope.none')}</span>
        ) : (
          <span className="flex flex-col">
            {value.grants.map((g) => {
              const name = permissionMessageKey(g.permission);
              return (
                <span key={g.permission}>
                  {t('values.grant', {
                    permission: roleEditor.has(
                      `permissions.${name}` as `permissions.${PermissionNameKey}`,
                    )
                      ? roleEditor(`permissions.${name}` as `permissions.${PermissionNameKey}`)
                      : wordsOf(g.permission),
                    scope: isScopeChoice(g.scope)
                      ? roleEditor(`scope.${g.scope}`)
                      : wordsOf(g.scope),
                  })}
                </span>
              );
            })}
          </span>
        );
      case 'roles':
        return value.roles.length === 0 ? (
          <span className="text-text-muted">{users('rolesField.none')}</span>
        ) : (
          <span className="flex flex-col">
            {value.roles.map((r) => (
              <span key={r.entityId}>
                {users(r.team === null ? 'roleIn' : 'roleInTeam', {
                  company: companies[r.entityId] ?? '',
                  role: roles.has(r.roleKey as RoleNameKey)
                    ? roles(r.roleKey as RoleNameKey)
                    : r.roleKey,
                  team: r.team ?? '',
                })}
              </span>
            ))}
          </span>
        );
    }
  })();
  return <span className="min-w-0 break-words">{text}</span>;
}

/** A lead field of an import's column matching, by its name on the import screens. */
function useLeadFieldName(): (field: string) => string {
  const imports = useTranslations('imports');
  return (field) => {
    return oneOf(LEAD_IMPORT_FIELDS, field) ? imports(`fields.${field}`) : wordsOf(field);
  };
}

/**
 * A coded value in words, from the catalogue that names it on its own screen; a code no
 * catalogue names yet reads in plain words rather than as raw data.
 */
function useCodeText(
  screenNames: Names['screenNames'],
): (group: CodeGroup, value: string) => string {
  const t = useTranslations('activity');
  const leads = useTranslations('leads');
  const leadBoard = useTranslations('leadBoard');
  const imports = useTranslations('imports');
  const errorWords = useErrorWords(true);
  const settings = useTranslations('pipelineSettings');
  const sizing = useTranslations('sizing');
  const customers = useTranslations('customers');
  const priceMaster = useTranslations('priceMaster');
  const catalogue = useCatalogueText();
  const files = useTranslations('files');
  const duplicates = useTranslations('duplicates');
  const quotes = useTranslations('quotes');
  const orders = useTranslations('orders');
  const loans = useTranslations('loans');
  const agents = useTranslations('agents');
  const knowledge = useTranslations('knowledge');
  const playbook = useTranslations('playbook');
  const targets = useTranslations('targets');
  const integrations = useTranslations('integrations');
  const documents = useTranslations('documents');
  return (group, value) => {
    switch (group) {
      case 'state': {
        if (oneOf(OPPORTUNITY_STATES, value)) return leads(`state.${value}`);
        if (oneOf(TASK_STATES, value)) return customers(`tasks.state.${value}`);
        if (oneOf(AGENT_ACTION_STATE_VALUES, value)) return agents(`actionState.${value}`);
        if (oneOf(DUPLICATE_STATES, value)) return duplicates(`state.${value}`);
        if (oneOf(IMPORT_JOB_STATES, value)) return imports(`state.${value}`);
        return oneOf(QUOTE_STATES, value) ? quotes(`state.${value}`) : wordsOf(value);
      }
      case 'leadState':
        return oneOf(OPPORTUNITY_STATES, value) ? leads(`state.${value}`) : wordsOf(value);
      case 'taskState':
        return oneOf(TASK_STATES, value) ? customers(`tasks.state.${value}`) : wordsOf(value);
      case 'agentActionState':
        return oneOf(AGENT_ACTION_STATE_VALUES, value)
          ? agents(`actionState.${value}`)
          : wordsOf(value);
      case 'duplicateState':
        return oneOf(DUPLICATE_STATES, value) ? duplicates(`state.${value}`) : wordsOf(value);
      case 'importState':
        return oneOf(IMPORT_JOB_STATES, value) ? imports(`state.${value}`) : wordsOf(value);
      case 'quoteState':
        return oneOf(QUOTE_STATES, value) ? quotes(`state.${value}`) : wordsOf(value);
      case 'orderState':
        return oneOf(SALES_ORDER_STATES, value) ? orders(`state.${value}`) : wordsOf(value);
      case 'acceptedVia':
        return oneOf(QUOTE_ACCEPTED_VIA, value) ? orders(`acceptedVia.${value}`) : wordsOf(value);
      case 'webhookProvider':
        return oneOf(WEBHOOK_PROVIDERS, value)
          ? integrations(`webhooks.providers.${value}`)
          : wordsOf(value);
      case 'targetScope':
        return oneOf(TARGET_SCOPES, value) ? targets(`scope.${value}`) : wordsOf(value);
      case 'targetMetric':
        return oneOf(TARGET_METRICS, value) ? targets(`metric.${value}`) : wordsOf(value);
      case 'targetPeriod':
        return oneOf(TARGET_PERIODS, value) ? targets(`period.${value}`) : wordsOf(value);
      case 'commissionState':
        return oneOf(COMMISSION_ACCRUAL_STATES, value)
          ? orders(`commissionState.${value}`)
          : wordsOf(value);
      case 'lostReason':
        return oneOf(OPPORTUNITY_LOST_REASONS, value)
          ? leadBoard(`lostReason.${value}`)
          : wordsOf(value);
      case 'nurtureReason':
        return oneOf(OPPORTUNITY_NURTURE_REASONS, value)
          ? leadBoard(`nurtureReason.${value}`)
          : wordsOf(value);
      case 'importKind':
        return oneOf(IMPLEMENTED_IMPORT_KINDS, value) ? imports(`kinds.${value}`) : wordsOf(value);
      case 'fileType':
        return value.toUpperCase();
      case 'segment':
        return oneOf(SEGMENTS, value) ? t(`values.segment.${value}`) : wordsOf(value);
      case 'errorCode':
        return errorWords(value, { fact: true }) ?? '';
      case 'signInDetail':
        return oneOf(SIGN_IN_DETAILS, value) ? t(`values.signInDetail.${value}`) : wordsOf(value);
      case 'method':
        return oneOf(CONFIRM_METHODS, value) ? t(`values.method.${value}`) : wordsOf(value);
      case 'eventType': {
        const name = eventNameKey(value);
        // A type the catalogue does not know yet reads in plain words, not as its dotted code.
        return name === undefined ? wordsOf(value.replaceAll('.', ' ')) : t(`events.${name}`);
      }
      case 'accountType':
        return oneOf(ACCOUNT_TYPES, value) ? leads(`accountType.${value}`) : wordsOf(value);
      case 'contactRole':
        return oneOf(CONTACT_ROLES, value) ? customers(`contacts.role.${value}`) : wordsOf(value);
      case 'language':
        return oneOf(CUSTOMER_LANGUAGES, value) ? leads(`language.${value}`) : wordsOf(value);
      case 'siteType':
        return oneOf(SITE_TYPES, value) ? leads(`siteType.${value}`) : wordsOf(value);
      case 'consentChannel':
        return oneOf(CONSENT_CHANNELS, value)
          ? customers(`consent.channel.${value}`)
          : wordsOf(value);
      case 'channelKind':
        return oneOf(ENTITY_CHANNEL_KINDS, value)
          ? t(`values.channelKind.${value}`)
          : wordsOf(value);
      case 'whatsappMessageKind':
        return oneOf(WHATSAPP_MESSAGE_KINDS, value)
          ? t(`values.whatsappMessageKind.${value}`)
          : wordsOf(value);
      case 'whatsappHandler':
        return oneOf(WHATSAPP_THREAD_HANDLERS, value)
          ? t(`values.whatsappHandler.${value}`)
          : wordsOf(value);
      case 'whatsappHandoffReason':
        return oneOf(WHATSAPP_HANDOFF_REASONS, value)
          ? t(`values.whatsappHandoffReason.${value}`)
          : wordsOf(value);
      case 'feature':
        return value === CLICK_TO_DIAL_FLAG ? t('values.feature.clickToDial') : wordsOf(value);
      case 'whatsappTemplateCategory':
        return oneOf(WHATSAPP_TEMPLATE_CATEGORIES, value)
          ? t(`values.whatsappTemplateCategory.${value}`)
          : wordsOf(value);
      case 'whatsappTemplateStatus':
        return oneOf(WHATSAPP_TEMPLATE_STATUSES, value)
          ? t(`values.whatsappTemplateStatus.${value}`)
          : wordsOf(value);
      case 'whatsappTemplatePurpose':
        return oneOf(WHATSAPP_TEMPLATE_PURPOSES, value)
          ? t(`values.whatsappTemplatePurpose.${value}`)
          : wordsOf(value);
      case 'whatsappMilestone':
        return oneOf(WHATSAPP_MILESTONES, value)
          ? t(`values.whatsappMilestone.${value}`)
          : wordsOf(value);
      case 'quoteSendChannel':
        return oneOf(QUOTE_SEND_CHANNELS, value)
          ? t(`values.quoteSendChannel.${value}`)
          : wordsOf(value);
      case 'leadChannel':
        return oneOf(INGEST_CHANNELS, value) ? t(`values.leadChannel.${value}`) : wordsOf(value);
      case 'ingestOutcome':
        return oneOf(INGEST_OUTCOMES, value) ? t(`values.ingestOutcome.${value}`) : wordsOf(value);
      case 'ingestAssignee':
        return oneOf(INGEST_ASSIGNEES, value)
          ? t(`values.ingestAssignee.${value}`)
          : wordsOf(value);
      case 'sourceProvider':
        return oneOf(INGEST_SOURCE_PROVIDERS, value)
          ? t(`values.sourceProvider.${value}`)
          : wordsOf(value);
      case 'callPurpose':
        return oneOf(CALL_PURPOSE_VALUES, value)
          ? t(`values.callPurpose.${value}`)
          : wordsOf(value);
      case 'callStatus':
        return oneOf(PROVIDER_CALL_STATUS_VALUES, value)
          ? t(`values.callStatus.${value}`)
          : wordsOf(value);
      case 'transcriptFailure':
        return oneOf(CALL_TRANSCRIPT_FAILURE_VALUES, value)
          ? t(`values.transcriptFailure.${value}`)
          : wordsOf(value);
      case 'copilotNoteKind':
        return oneOf(COPILOT_NOTE_KIND_VALUES, value)
          ? t(`values.copilotNoteKind.${value}`)
          : wordsOf(value);
      case 'templateOccasion':
        return oneOf(TEMPLATE_OCCASION_VALUES, value)
          ? t(`values.templateOccasion.${value}`)
          : wordsOf(value);
      case 'inboundLine':
        return oneOf(INBOUND_CALL_SERIES_VALUES, value)
          ? t(`values.inboundLine.${value}`)
          : wordsOf(value);
      case 'voiceMode':
        return oneOf(VOICE_SESSION_MODE_VALUES, value)
          ? t(`values.voiceMode.${value}`)
          : wordsOf(value);
      case 'consentPurpose':
        return oneOf(CONSENT_PURPOSES, value)
          ? customers(`consent.purpose.${value}`)
          : wordsOf(value);
      case 'consentSource':
        return oneOf(CONSENT_SOURCES, value)
          ? customers(`consent.source.${value}`)
          : wordsOf(value);
      case 'taskKind':
        return oneOf(TASK_KINDS, value) ? customers(`tasks.kind.${value}`) : wordsOf(value);
      case 'screen':
        return oneOf(SAVED_VIEW_SCREENS, value) ? t(`values.screen.${value}`) : wordsOf(value);
      // HP1: the screen feedback was about, by its name in the menu.
      case 'helpScreen':
        return screenNames[value] ?? t('values.helpScreen.general');
      case 'nextAction':
        return oneOf(DISPOSITION_NEXT_ACTIONS, value)
          ? settings(`nextAction.${value}`)
          : wordsOf(value);
      case 'scoreFactor':
        return oneOf(SCORE_FACTORS, value) ? settings(`factor.${value}`) : wordsOf(value);
      case 'commissionBasis':
        return oneOf(COMMISSION_BASES, value) ? settings(`basis.${value}`) : wordsOf(value);
      case 'sizingKind':
        return oneOf(SIZING_KINDS, value) ? sizing(`kind.${value}`) : wordsOf(value);
      case 'sizingReason':
        return oneOf(SIZING_REASONS, value) ? sizing(`reason.${value}`) : wordsOf(value);
      case 'itemCategory':
        return catalogue.category(value);
      case 'itemUnit':
        return catalogue.unit(value);
      // J1 projects, J5 scheduling, J4 subsidy, TC3 reconciliation, DP1 privacy rights and AG2's
      // late steps: a value its catalogue does not name reads in plain words.
      case 'projectState':
      case 'projectFlow':
      case 'milestoneState':
      case 'subsidyScheme':
      case 'slotState':
      case 'surveyState':
      case 'awayKind':
      case 'subsidyStage':
      case 'subsidyGate':
      case 'subsidyGateState':
      case 'cmcState':
      case 'voucherState':
      case 'paymentMilestoneState':
      case 'reconMethod':
      case 'reconRef':
      case 'reconUndo':
      case 'privacyRequestKind':
      case 'privacySubjectKind':
      case 'privacyRequestState':
      case 'privacyItemKind':
      case 'privacyItemChoice':
      case 'slaDismissReason': {
        const key = `values.${group}.${value}` as Parameters<typeof t>[0];
        return t.has(key) ? t(key) : wordsOf(value);
      }
      case 'hubKind':
        return oneOf(WAREHOUSE_KINDS, value) ? t(`values.hubKind.${value}`) : wordsOf(value);
      case 'binKind':
        return oneOf(BIN_KINDS, value) ? t(`values.binKind.${value}`) : wordsOf(value);
      case 'stockReason':
        return oneOf(STOCK_REASONS, value) ? t(`values.stockReason.${value}`) : wordsOf(value);
      // J3 customer documents and requirements
      case 'documentKind':
        return oneOf(DOCUMENT_KINDS, value) ? documents(`kind.${value}`) : wordsOf(value);
      case 'documentRequirement':
        return oneOf(DOCUMENT_REQUIREMENT_KEYS, value)
          ? documents(`requirement.${value}`)
          : wordsOf(value);
      case 'documentStep':
        return oneOf(DOCUMENT_STEPS, value) ? documents(`step.${value}`) : wordsOf(value);
      case 'documentState':
        return value === 'filed' || value === 'unfiled'
          ? documents(`state.${value}`)
          : wordsOf(value);
      // J7 document collection on WhatsApp
      case 'documentIntakeState':
        return oneOf(DOCUMENT_INTAKE_STATES, value)
          ? documents(`intakeState.${value}`)
          : wordsOf(value);
      case 'documentReviewReason':
        return oneOf(DOCUMENT_REVIEW_REASONS, value)
          ? documents(`reviewReason.${value}`)
          : wordsOf(value);
      case 'warrantyClaimState':
        return oneOf(WARRANTY_CLAIM_STATES, value)
          ? t(`values.warrantyClaimState.${value}`)
          : wordsOf(value);
      case 'warrantySettlement':
        return oneOf(WARRANTY_SETTLEMENTS, value)
          ? t(`values.warrantySettlement.${value}`)
          : wordsOf(value);
      case 'tallyAlert':
        return oneOf(TALLY_CONNECTOR_ALERTS, value)
          ? t(`values.tallyAlert.${value}`)
          : wordsOf(value);
      case 'tallySnapshotState':
        return oneOf(TALLY_SNAPSHOT_STATES, value)
          ? t(`values.tallySnapshotState.${value}`)
          : wordsOf(value);
      case 'purchaseOrderState':
        return oneOf(PURCHASE_ORDER_STATES, value)
          ? t(`values.purchaseOrderState.${value}`)
          : wordsOf(value);
      case 'receiptState':
        return oneOf(GOODS_RECEIPT_STATES, value)
          ? t(`values.receiptState.${value}`)
          : wordsOf(value);
      case 'poSentVia':
        return oneOf(PURCHASE_ORDER_SENT_VIA, value)
          ? t(`values.poSentVia.${value}`)
          : wordsOf(value);
      // HR1 people and leave
      case 'leaveState':
        return oneOf(LEAVE_REQUEST_STATES, value)
          ? t(`values.leaveState.${value}`)
          : wordsOf(value);
      case 'leaveMovementKind':
        return oneOf(LEAVE_MOVEMENT_KINDS, value)
          ? t(`values.leaveMovementKind.${value}`)
          : wordsOf(value);
      case 'bankPart':
        return oneOf(BANK_PART_CODES, value) ? t(`values.bankPart.${value}`) : wordsOf(value);
      case 'weekday':
        return oneOf(WEEKDAY_CODES, value) ? t(`values.weekday.${value}`) : wordsOf(value);
      // F4 attendance and expense capture
      case 'attendanceType':
        return oneOf(ATTENDANCE_EVENT_TYPES, value)
          ? t(`values.attendanceType.${value}`)
          : wordsOf(value);
      case 'attendanceSiteKind':
        return oneOf(ATTENDANCE_SITE_KINDS, value)
          ? t(`values.attendanceSiteKind.${value}`)
          : wordsOf(value);
      case 'expenseClaimState':
        return oneOf(EXPENSE_CLAIM_STATES, value)
          ? t(`values.expenseClaimState.${value}`)
          : wordsOf(value);
      // HR2 attendance review and regularisation
      case 'regularisationState':
        return oneOf(REGULARISATION_STATES, value)
          ? t(`values.regularisationState.${value}`)
          : wordsOf(value);
      case 'checkInReview':
        return oneOf(CHECK_IN_REVIEW_DECISIONS, value)
          ? t(`values.checkInReview.${value}`)
          : wordsOf(value);
      case 'reservationState':
        return oneOf(RESERVATION_STATES, value)
          ? t(`values.reservationState.${value}`)
          : wordsOf(value);
      case 'voiceCommandState':
        return oneOf(VOICE_COMMAND_STATE_VALUES, value)
          ? t(`values.voiceCommandState.${value}`)
          : wordsOf(value);
      case 'dispatchState':
        return oneOf(DISPATCH_STATES, value) ? t(`values.dispatchState.${value}`) : wordsOf(value);
      case 'dispatchKind':
        return oneOf(DISPATCH_KINDS, value) ? t(`values.dispatchKind.${value}`) : wordsOf(value);
      case 'returnState':
        return oneOf(RETURN_STATES, value) ? t(`values.returnState.${value}`) : wordsOf(value);
      case 'returnKind':
        return oneOf(RETURN_KINDS, value) ? t(`values.returnKind.${value}`) : wordsOf(value);
      case 'returnAnswer':
        return oneOf(RETURN_ANSWERS, value) ? t(`values.returnAnswer.${value}`) : wordsOf(value);
      case 'returnDecision':
        return oneOf(RETURN_DECISIONS, value)
          ? t(`values.returnDecision.${value}`)
          : wordsOf(value);
      case 'surplusState':
        return oneOf(SURPLUS_STATES, value) ? t(`values.surplusState.${value}`) : wordsOf(value);
      case 'loanState':
        return oneOf(CUSTOMER_LOAN_STATES, value) ? loans(`state.${value}`) : wordsOf(value);
      case 'loanDispatchGate':
        return oneOf(LOAN_DISPATCH_GATES, value) ? loans(`dispatchGate.${value}`) : wordsOf(value);
      case 'labelKind':
        return oneOf(LABEL_KINDS, value) ? t(`values.labelKind.${value}`) : wordsOf(value);
      // J6: a value its catalogue does not name reads in plain words.
      case 'qcInspectionState':
      case 'costLineKind':
      case 'vendorKind': {
        const key = `values.${group}.${value}` as Parameters<typeof t>[0];
        return t.has(key) ? t(key) : wordsOf(value);
      }
      case 'ageingKind':
        return oneOf(AGEING_KINDS, value) ? t(`values.ageingKind.${value}`) : wordsOf(value);
      case 'reportKey':
        return oneOf(REPORT_KEYS, value) ? t(`values.reportKey.${value}`) : wordsOf(value);
      case 'reportGroup':
        return oneOf(REPORT_GROUPS, value) ? t(`values.reportGroup.${value}`) : wordsOf(value);
      case 'inventoryReport':
        return oneOf(INVENTORY_REPORTS, value)
          ? t(`values.inventoryReport.${value}`)
          : wordsOf(value);
      case 'poReportView':
        return oneOf(PURCHASE_ORDER_REPORT_VIEWS, value)
          ? t(`values.poReportView.${value}`)
          : wordsOf(value);
      case 'priceTier':
        return oneOf(PRICE_TIER_CODES, value) ? priceMaster(`tiers.${value}`) : wordsOf(value);
      case 'fileStatus':
        return oneOf(FILE_STATUSES, value) ? files(`status.${value}`) : wordsOf(value);
      case 'filePurpose':
        return oneOf(FILE_PURPOSES, value) ? files(`purpose.${value}`) : wordsOf(value);
      case 'contentType': {
        const type = fileTypeKey(value);
        return type === undefined ? wordsOf(value.replaceAll('/', ' ')) : files(`types.${type}`);
      }
      case 'scanVerdict':
        return oneOf(FILE_SCAN_VERDICTS, value) ? files(`verdict.${value}`) : wordsOf(value);
      case 'sanitising':
        return oneOf(FILE_SANITISING, value) ? files(`sanitising.${value}`) : wordsOf(value);
      case 'scanStatus':
        return oneOf(SCAN_STATUSES, value) ? files(`scanStatus.${value}`) : wordsOf(value);
      case 'documentType':
        return oneOf(PDF_DOCUMENT_TYPES, value)
          ? t(`values.documentType.${value}`)
          : wordsOf(value);
      case 'duplicateReason':
        return oneOf(DUPLICATE_REASONS, value) ? duplicates(`reason.${value}`) : wordsOf(value);
      case 'agent':
        return oneOf(AGENT_ROLES, value) ? agents(`names.${agentNameKey(value)}`) : wordsOf(value);
      case 'agentAction': {
        // An action type is named as the agents screens name it, else as the Activity log names
        // the command it runs.
        const typeKey = actionTypeName(value);
        if (typeKey !== undefined) return agents(`actionTypes.${typeKey}`);
        const key = actionKey(value);
        return key === 'other' ? wordsOf(value.replaceAll('.', ' ')) : t(`actions.${key}`);
      }
      case 'autonomy':
        return oneOf(AGENT_AUTONOMY_LEVELS, value) ? agents(`autonomy.${value}`) : wordsOf(value);
      case 'runOutcome':
        return oneOf(AGENT_RUN_OUTCOME_VALUES, value) ? agents(`outcome.${value}`) : wordsOf(value);
      case 'agentFilterReason':
        return oneOf(AGENT_FILTER_REASON_VALUES, value)
          ? agents(`filterReason.${value}`)
          : wordsOf(value);
      case 'agentDemotionCause':
        return oneOf(AGENT_DEMOTION_CAUSE_VALUES, value)
          ? agents(`demotionCause.${value}`)
          : wordsOf(value);
      case 'knowledgeState':
        return oneOf(KNOWLEDGE_FILE_STATE_VALUES, value)
          ? knowledge(`state.${value}`)
          : wordsOf(value);
      case 'knowledgeSensitivity':
        return oneOf(KNOWLEDGE_SENSITIVITY_VALUES, value)
          ? knowledge(`sensitivity.${value}`)
          : wordsOf(value);
      case 'knowledgeSource':
        return oneOf(KNOWLEDGE_SOURCE_VALUES, value)
          ? knowledge(`source.${value}`)
          : wordsOf(value);
      case 'playbookType':
        return oneOf(PLAYBOOK_TYPE_VALUES, value) ? playbook(`type.${value}`) : wordsOf(value);
      case 'playbookAudience':
        return oneOf(PLAYBOOK_AUDIENCE_VALUES, value)
          ? playbook(`audience.${value}`)
          : wordsOf(value);
      case 'playbookState':
        return oneOf(PLAYBOOK_STATE_VALUES, value) ? playbook(`state.${value}`) : wordsOf(value);
      case 'playbookResolution':
        return oneOf(PLAYBOOK_RESOLUTION_VALUES, value)
          ? playbook(`resolution.${value}`)
          : wordsOf(value);
    }
  };
}
