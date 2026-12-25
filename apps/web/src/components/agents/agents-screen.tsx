'use client';

import type {
  AgentAutonomy,
  AgentRoleKey,
  AgentSettingDto,
  AgentSettingsDto,
  AppliedAutonomyDto,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  Select,
  StatusBadge,
  toast,
  type DataGridColumn,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import {
  agentSettings,
  setAgentConfig,
  setKillSwitch,
  signOffPromotion,
} from '../../actions/agents';
import {
  actionTypeName,
  formatShare,
  moneyFromPaise,
  paiseFromRupees,
  rupeesFromPaise,
} from '../../screens/agents';
import { AGENT_AUTONOMY_LEVELS, agentNameKey } from '../../screens/contract-values';
import { formatCount, formatDate, formatRupees } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { settle } from '../screens/settle';
import { useCommand } from '../screens/use-command';
import { useSentCommas } from '../screens/use-sent-commas';
import { VoiceSpendSection } from './voice-spend-section';

/** Autonomy an agent may be given for every action type: Automatic is per action type only. */
const AGENT_LEVELS = AGENT_AUTONOMY_LEVELS.filter((a) => a !== 'automatic');

/**
 * Admin › Agents (docs/03-roadmap-appendix/phase1.md §7.1): every agent at the level being viewed, the company
 * chosen at the top or the whole group, with its kill switch, and for an Executive its autonomy,
 * its daily spending limit and the autonomy of each action type. Each autonomy shows what applies
 * now and where it comes from, and its empty choice names what it would inherit; at a company the
 * group's limit is shown too, since both apply. Automatic is never chosen from a list (AU1): at a
 * company each action type shows its promotion figures, and an Executive signs off one whose record
 * meets the rule (`agents.promotion.signoff`), with the figures shown again before it is final; the
 * last time it went back to asking for approval by itself is shown with why. A switch takes effect
 * from the agent's next action; suggestions already in an inbox wait and cannot be approved while
 * it is off. Every change sends only the field it changes.
 */
export function AgentsScreen({
  initial,
  canSetAutonomy,
  canSignOff,
  canStopVoice,
  companyName,
}: {
  initial: AgentSettingsDto;
  /** Holds `agents.autonomy.write`; the controls are read-only otherwise. */
  canSetAutonomy: boolean;
  /** Holds `agents.promotion.signoff` (the Executive, AU1): may let an agent act on its own. */
  canSignOff: boolean;
  /** Holds `admin.flags.write` (the Executive): may stop Talk to Shakti for everyone. */
  canStopVoice: boolean;
  /** The company being viewed, or undefined for the group. */
  companyName: string | undefined;
}) {
  const t = useTranslations('agents');
  const [settings, setSettings] = useState(initial);
  const config = useCommand(setAgentConfig);
  const switches = useCommand(setKillSwitch);
  const signOff = useCommand(signOffPromotion);
  /** The action type whose sign-off is being confirmed. */
  const [confirming, setConfirming] = useState<
    | { row: AgentSettingDto; type: AgentSettingDto['actionTypes'][number]; label: string }
    | undefined
  >(undefined);
  const rule = settings.promotionRule;
  const level = settings.entityId;
  const name = (agent: AgentRoleKey) => t(`names.${agentNameKey(agent)}`);
  const autonomyName = (a: AgentAutonomy) => t(`autonomy.${a}`);
  /** The empty choice: what applies with no setting at this level. */
  const inheritLabel = (inherited: AppliedAutonomyDto) =>
    t(`admin.inherit.${inherited.source}`, { autonomy: autonomyName(inherited.autonomy) });
  /** What applies now and where it comes from, with a stored Automatic's note. */
  const appliesNow = (applied: AppliedAutonomyDto) => (
    <p className="text-text-muted text-xs">
      {t('admin.appliesNow', {
        autonomy: autonomyName(applied.autonomy),
        source: t(`admin.source.${applied.source}`),
      })}
      {applied.automaticHeld ? ` ${t('admin.automaticHeld')}` : null}
    </p>
  );

  /** Reads the screen again after a change, so every derived status is the database's. */
  function reload(message: string) {
    toast.success(message);
    void settle(() => agentSettings(level === null ? undefined : { entityId: level })).then(
      (result) => {
        if (result.ok) setSettings(result.data);
      },
    );
  }

  function setSwitch(agent: AgentRoleKey | null, enabled: boolean) {
    switches.run({ agent, entityId: level, enabled }, () => {
      reload(
        agent === null
          ? t(enabled ? 'admin.allRunningToast' : 'admin.allStoppedToast')
          : t(enabled ? 'admin.agentRunning' : 'admin.agentStopped', { agent: name(agent) }),
      );
    });
  }

  function setAutonomy(row: AgentSettingDto, actionType: string | null, typed: string) {
    const autonomy = typed === '' ? null : (typed as AgentAutonomy);
    // Only the autonomy changes: the limit and the switch keep their values.
    config.run({ agent: row.agent, actionType, entityId: level, autonomy }, () => {
      reload(t('admin.autonomySaved', { agent: name(row.agent) }));
    });
  }

  const columns: DataGridColumn<AgentSettingDto>[] = [
    { id: 'agent', header: t('admin.columns.agent'), cell: (r) => name(r.agent), primary: true },
    {
      id: 'status',
      header: t('admin.columns.status'),
      cell: (r) =>
        r.stopped ? (
          <StatusBadge tone="danger">{t('admin.stopped')}</StatusBadge>
        ) : (
          <StatusBadge tone="success">{t('admin.running')}</StatusBadge>
        ),
    },
    {
      id: 'autonomy',
      header: t('admin.columns.autonomy'),
      cell: (r) => (
        <div className="flex min-w-56 flex-col gap-1">
          {canSetAutonomy ? (
            <Select
              aria-label={t('admin.autonomyLabel', { agent: name(r.agent) })}
              value={r.autonomy ?? ''}
              disabled={config.pending}
              onChange={(e) => {
                setAutonomy(r, null, e.target.value);
              }}
            >
              <option value="">{inheritLabel(r.inherited)}</option>
              {/* A stored Automatic is shown as it is stored, and cannot be chosen again. */}
              {(r.autonomy === 'automatic' ? AGENT_AUTONOMY_LEVELS : AGENT_LEVELS).map((a) => (
                <option key={a} value={a} disabled={a === 'automatic'}>
                  {autonomyName(a)}
                </option>
              ))}
            </Select>
          ) : null}
          {appliesNow(r.effective)}
        </div>
      ),
    },
    {
      id: 'cap',
      header: t('admin.columns.cap'),
      cell: (r) =>
        canSetAutonomy ? (
          <CapForm row={r} level={level} name={name(r.agent)} onSaved={reload} />
        ) : (
          <div className="flex flex-col gap-1">
            {r.dailySpendCapPaise === null ? null : (
              <span>{formatRupees(moneyFromPaise(r.dailySpendCapPaise))}</span>
            )}
            <CapNote row={r} />
          </div>
        ),
    },
    {
      id: 'spent',
      header: t('admin.columns.spent'),
      numeric: true,
      // data-dynamic: today's spend changes with every run, so screenshots mask it.
      cell: (r) => <span data-dynamic>{formatRupees(moneyFromPaise(r.spentTodayPaise))}</span>,
    },
    {
      id: 'runs',
      header: t('admin.columns.runs'),
      numeric: true,
      cell: (r) => <span data-dynamic>{formatCount(r.runsToday)}</span>,
    },
    {
      id: 'actions',
      header: t('admin.columns.actions'),
      align: 'end',
      cell: (r) =>
        r.enabled ? (
          <Button
            size="sm"
            variant="secondary"
            aria-label={t('admin.stopLabel', { agent: name(r.agent) })}
            disabled={switches.pending}
            onClick={() => {
              setSwitch(r.agent, false);
            }}
          >
            {t('admin.stop')}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            aria-label={t('admin.runLabel', { agent: name(r.agent) })}
            disabled={switches.pending}
            onClick={() => {
              setSwitch(r.agent, true);
            }}
          >
            {t('admin.run')}
          </Button>
        ),
    },
  ];

  const withActions = settings.agents.filter((a) => a.actionTypes.length > 0);

  return (
    <div className="flex flex-col gap-8">
      <p className="text-text-muted">
        {companyName === undefined
          ? t('admin.levelGroup')
          : t('admin.levelCompany', { company: companyName })}
      </p>
      <section aria-labelledby="agents-all" className="flex flex-col gap-3">
        <h2 id="agents-all" className="text-h3">
          {t('admin.allHeading')}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <p role="status">{settings.allEnabled ? t('admin.allRunning') : t('admin.allStopped')}</p>
          <Button
            variant={settings.allEnabled ? 'danger' : 'secondary'}
            disabled={switches.pending}
            onClick={() => {
              setSwitch(null, !settings.allEnabled);
            }}
          >
            {settings.allEnabled ? t('admin.stopAll') : t('admin.runAll')}
          </Button>
        </div>
      </section>
      <FailureMessage failure={switches.failure ?? config.failure} />
      {canSetAutonomy ? null : <p className="text-text-muted">{t('admin.readOnly')}</p>}
      <DataGrid
        caption={t('admin.caption')}
        columns={columns}
        rows={settings.agents}
        rowKey={(r) => r.agent}
        empty={<EmptyState message={t('admin.noActionTypes')} />}
      />
      <VoiceSpendSection
        voice={settings.voice}
        atGroup={level === null}
        canStop={canStopVoice}
        onChanged={reload}
      />
      {withActions.map((row) => (
        <section
          key={row.agent}
          aria-labelledby={`agent-actions-${agentNameKey(row.agent)}`}
          className="flex flex-col gap-3"
        >
          <h2 id={`agent-actions-${agentNameKey(row.agent)}`} className="text-h3">
            {t('admin.actionTypesHeading', { agent: name(row.agent) })}
          </h2>
          <ul className="flex flex-col gap-3">
            {row.actionTypes.map((type) => {
              const key = actionTypeName(type.actionType);
              const label = key === undefined ? type.actionType : t(`actionTypes.${key}`);
              return (
                <li
                  key={type.actionType}
                  className="border-border flex flex-col gap-4 rounded-lg border p-4"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="font-medium">{label}</p>
                    {type.shadowOnly ? null : (
                      <>
                        <p className="text-text-muted text-sm">
                          {t('admin.decisions', {
                            days: formatCount(rule.windowDays),
                            approved: formatCount(type.unedited),
                            decided: formatCount(type.decided),
                          })}
                          {type.uneditedShare === null
                            ? null
                            : ` ${t('admin.share', { share: formatShare(type.uneditedShare) })}`}
                        </p>
                        <p className="text-text-muted text-sm">
                          {t('admin.decisionsDetail', {
                            edited: formatCount(type.edited),
                            rejected: formatCount(type.rejected),
                          })}
                        </p>
                        <p className="text-text-muted text-sm">
                          {!type.automaticAvailable
                            ? t('admin.automaticNever')
                            : level === null
                              ? t('admin.ruleGroup')
                              : type.effective.autonomy === 'automatic'
                                ? t('admin.actsOnItsOwn')
                                : type.meetsRule
                                  ? t('admin.ruleMet')
                                  : t('admin.ruleNotMet', {
                                      decided: formatCount(rule.minDecided),
                                      days: formatCount(rule.windowDays),
                                      share: formatShare(rule.minUneditedShare),
                                    })}
                        </p>
                        {type.lastDemotion === null ? null : (
                          <p className="text-sm">
                            {t('admin.lastDemotion', {
                              date: formatDate(type.lastDemotion.at),
                              cause: t(`demotionCause.${type.lastDemotion.cause}`),
                            })}
                          </p>
                        )}
                        {canSignOff &&
                        level !== null &&
                        type.meetsRule &&
                        type.effective.autonomy !== 'automatic' ? (
                          <div>
                            <Button
                              size="sm"
                              aria-label={t('admin.signOffLabel', {
                                agent: name(row.agent),
                                action: label,
                              })}
                              disabled={signOff.pending}
                              onClick={() => {
                                setConfirming({ row, type, label });
                              }}
                            >
                              {t('admin.signOff')}
                            </Button>
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                  {/* As wide as the chosen setting's whole label on a wide screen, at least 18rem;
                      the line under the box wraps to the box rather than widening it. */}
                  <div className="flex w-full max-w-full flex-col gap-1 md:w-max md:min-w-72">
                    {type.shadowOnly ? (
                      <p className="text-text-muted text-sm">{t('admin.shadowOnly')}</p>
                    ) : canSetAutonomy ? (
                      <Select
                        aria-label={t('admin.actionTypeLabel', {
                          agent: name(row.agent),
                          action: label,
                        })}
                        value={type.autonomy ?? ''}
                        className="md:w-auto md:min-w-full"
                        disabled={config.pending}
                        onChange={(e) => {
                          setAutonomy(row, type.actionType, e.target.value);
                        }}
                      >
                        <option value="">{inheritLabel(type.inherited)}</option>
                        {/* Automatic comes only from the sign-off: shown when set, never chosen. */}
                        {(type.autonomy === 'automatic' ? AGENT_AUTONOMY_LEVELS : AGENT_LEVELS).map(
                          (a) => (
                            <option key={a} value={a} disabled={a === 'automatic'}>
                              {autonomyName(a)}
                            </option>
                          ),
                        )}
                      </Select>
                    ) : null}
                    <div className="w-0 min-w-full">{appliesNow(type.effective)}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {confirming === undefined || level === null ? null : (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirming(undefined);
          }}
        >
          <DialogContent closeLabel={t('admin.signOffClose')}>
            <DialogHeader>
              <DialogTitle>
                {t('admin.signOffTitle', { agent: name(confirming.row.agent) })}
              </DialogTitle>
              <DialogDescription>
                {t('admin.signOffBody', {
                  agent: name(confirming.row.agent),
                  action: confirming.label,
                  company: companyName ?? '',
                })}
              </DialogDescription>
            </DialogHeader>
            <p>
              {t('admin.decisions', {
                days: formatCount(rule.windowDays),
                approved: formatCount(confirming.type.unedited),
                decided: formatCount(confirming.type.decided),
              })}
            </p>
            <p className="text-text-muted text-sm">
              {t('admin.signOffAfter', {
                share: formatShare(settings.demotionRule.minUneditedShare),
                days: formatCount(settings.demotionRule.windowDays),
              })}
            </p>
            <DialogFooter>
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirming(undefined);
                }}
              >
                {t('admin.signOffCancel')}
              </Button>
              <Button
                pending={signOff.pending}
                onClick={() => {
                  const { row, type } = confirming;
                  signOff.run(
                    { entityId: level, agent: row.agent, actionType: type.actionType },
                    () => {
                      setConfirming(undefined);
                      reload(t('admin.signedOff', { agent: name(row.agent) }));
                    },
                  );
                }}
              >
                {t('admin.signOffSubmit')}
              </Button>
            </DialogFooter>
            <FailureMessage failure={signOff.failure} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/** An agent's daily spending limit in rupees, saved on its own. */
function CapForm({
  row,
  level,
  name,
  onSaved,
}: {
  row: AgentSettingDto;
  level: number | null;
  name: string;
  onSaved: (message: string) => void;
}) {
  const t = useTranslations('agents');
  const { run, pending, failure } = useCommand(setAgentConfig);
  const [invalid, setInvalid] = useState(false);
  const commas = useSentCommas();
  const id = `cap-${agentNameKey(row.agent)}`;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const paise = paiseFromRupees(formText(new FormData(e.currentTarget), 'cap'));
    commas.keep(e.currentTarget, ['cap']);
    if (paise === undefined) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    // Only the limit changes: the autonomy and the switch keep their values.
    run({ agent: row.agent, actionType: null, entityId: level, dailySpendCapPaise: paise }, () => {
      onSaved(t('admin.capSaved', { agent: name }));
    });
  }

  return (
    <form onSubmit={submit} className="flex min-w-56 flex-col gap-1" noValidate>
      <Field
        id={id}
        label={t('admin.capLabel', { agent: name })}
        error={invalid ? (commas.said('cap') ?? t('admin.capInvalid')) : undefined}
        className="[&>label]:sr-only"
        actions={
          <Button type="submit" size="sm" variant="secondary" pending={pending}>
            {t('admin.saveCap')}
          </Button>
        }
      >
        <Input
          name="cap"
          inputMode="decimal"
          defaultValue={rupeesFromPaise(row.dailySpendCapPaise)}
          autoComplete="off"
        />
      </Field>
      <CapNote row={row} />
      <FailureMessage failure={failure} />
    </form>
  );
}

/**
 * What limits the agent besides the limit set here: at a company the group's limit applies as
 * well; with no limit at all the agent makes no calls.
 */
function CapNote({ row }: { row: AgentSettingDto }) {
  const t = useTranslations('agents');
  const group = row.groupCapPaise;
  if (group !== null) {
    const amount = formatRupees(moneyFromPaise(group));
    return (
      <p className="text-text-muted text-xs">
        {row.dailySpendCapPaise === null
          ? t('admin.groupCapOnly', { amount })
          : t('admin.groupCapToo', { amount })}
      </p>
    );
  }
  return row.dailySpendCapPaise === null ? (
    <p className="text-text-muted text-xs">{t('admin.capNone')}</p>
  ) : null;
}
