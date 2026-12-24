'use client';

import type {
  DocumentRequirementKey,
  SubsidyFlowDto,
  SubsidyGateDto,
  SubsidyStage,
  SubsidyViewDto,
} from '@shakti/contracts';
import {
  Button,
  DateInput,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  StatusBadge,
  Textarea,
  toast,
} from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import {
  approveSubsidyGate,
  cancelSubsidy,
  completeSubsidyInstallation,
  completeSubsidySurvey,
  creditSubsidy,
  deliverSubsidyMaterial,
  enhanceSubsidyLoad,
  openSubsidy,
  rejectSubsidyGate,
  resubmitSubsidyGate,
  sanctionSubsidyLoad,
  signoffSubsidyQc,
  signSubsidyAgreement,
  submitSubsidyGate,
  updateSubsidyApplication,
} from '../../actions/subsidy';
import { formatDate } from '../../screens/format';
import {
  GATE_STATE_TONE,
  isGatedStage,
  mayMove,
  stageMove,
  type StageMove,
  type SubsidyRights,
} from '../../screens/subsidy';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { useDiscomPacks, type DiscomPacksRead } from './use-discom-packs';
import { useVisitsToCome, VisitsToComeLine } from './visits-to-come';

interface ProjectFacts {
  entityId: number;
  id: string;
  projectNo: string;
  /** The customer's Documents section, for a caller who reads the customer. */
  documentsHref: Route | null;
}

/** The commands the stage buttons run, by the move's key (`subsidy.actions`). */
const MOVES = {
  surveyDone: completeSubsidySurvey,
  startLoadIncrease: enhanceSubsidyLoad,
  loadSanctioned: sanctionSubsidyLoad,
  agreementSigned: signSubsidyAgreement,
  materialDelivered: deliverSubsidyMaterial,
  installationDone: completeSubsidyInstallation,
  signOffQc: signoffSubsidyQc,
} as const satisfies Partial<Record<StageMove, unknown>>;

// J10 DISCOM packs: a gate's packs, loaded on demand.
const PaperGaps = dynamic(() => import('../files/paper-gaps').then((m) => m.PaperGaps));
const DiscomPacks = dynamic(() => import('./discom-packs').then((m) => m.DiscomPacks));

type Asking =
  | { kind: 'approve'; gate: SubsidyGateDto }
  | { kind: 'return'; gate: SubsidyGateDto }
  | { kind: 'credit' }
  | { kind: 'cancel' };

function Frame({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const common = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>{children}</DialogContent>
    </Dialog>
  );
}

/**
 * The project page's Subsidy tab (docs/03-roadmap-appendix/phase4.md §7.1, PRD PRJ-02): the PM
 * Surya Ghar stage, the move it offers to whoever may make it, the documents it needs, each gate
 * with its documents, its moves (send, send again, record the approval or the return with its
 * reason) and its history, and the portal's and the bill's details. Each move goes through its
 * command, then the page is read again.
 */
export function SubsidyPanel({
  project,
  view,
  rights,
  me,
}: {
  project: ProjectFacts;
  view: SubsidyViewDto;
  rights: SubsidyRights;
  /** The caller's id: a gate's submitter does not record its approval. */
  me: string;
}) {
  const t = useTranslations('subsidy');
  const router = useRouter();
  const open = useCommand(openSubsidy);

  if (view.flow === null) {
    return (
      <div className="flex flex-col gap-3">
        <p>{t('tab.notOpen')}</p>
        {rights.manage ? (
          <div>
            <Button
              pending={open.pending}
              onClick={() => {
                open.run({ entityId: project.entityId, projectId: project.id }, () => {
                  toast.success(t('actions.started'));
                  router.refresh();
                });
              }}
            >
              {t('actions.startSteps')}
            </Button>
          </div>
        ) : (
          <p className="text-text-muted">{t('tab.notOpenAsk')}</p>
        )}
        <FailureMessage failure={open.failure} />
      </div>
    );
  }
  return <Flow project={project} view={view} flow={view.flow} rights={rights} me={me} />;
}

function Flow({
  project,
  view,
  flow,
  rights,
  me,
}: {
  project: ProjectFacts;
  view: SubsidyViewDto;
  flow: SubsidyFlowDto;
  rights: SubsidyRights;
  me: string;
}) {
  const t = useTranslations('subsidy');
  const router = useRouter();
  const [asking, setAsking] = useState<Asking | undefined>();
  const names = Object.fromEntries(view.people.map((p) => [p.id, p.name]));
  const nameOf = (id: string | null) => (id === null ? undefined : names[id]) ?? t('tab.someone');
  const ended = flow.stage === 'completed' || flow.stage === 'cancelled';
  const required = (stage: SubsidyStage): DocumentRequirementKey[] =>
    view.requirements.filter((r) => r.stepKey === stage).map((r) => r.requirementKey);
  const ref = { entityId: project.entityId, projectId: project.id };
  // J10: the gates' packs, read once for every card, again whenever a gate moves.
  const packs = useDiscomPacks(
    project.entityId,
    project.id,
    flow.gates.map((g) => g.stateChangedAt).join(' '),
  );

  function done(message: string) {
    setAsking(undefined);
    toast.success(message);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-text-muted text-sm">{t('tab.intro')}</p>
      <section
        aria-labelledby="subsidy-stage"
        className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="subsidy-stage" className="text-text-muted text-sm font-medium">
              {t('tab.stage')}
            </h2>
            <p className="text-lg font-semibold">{t(`stages.${flow.stage}`)}</p>
          </div>
          {rights.manage && !ended ? (
            <Button
              variant="secondary"
              onClick={() => {
                setAsking({ kind: 'cancel' });
              }}
            >
              {t('actions.cancelSteps')}
            </Button>
          ) : null}
        </div>
        {flow.stage === 'completed' && flow.subsidyCreditedOn !== null ? (
          <p role="status">{t('tab.completed', { date: formatDate(flow.subsidyCreditedOn) })}</p>
        ) : null}
        {flow.stage === 'cancelled' && flow.cancelReason !== null ? (
          <p role="status">{t('tab.cancelled', { reason: flow.cancelReason })}</p>
        ) : null}
        {ended ? null : (
          <>
            <Documents
              title={t('tab.documentsTitle')}
              required={required(flow.stage)}
              missing={flow.stageMissingDocuments}
              documentsHref={project.documentsHref}
            />
            <NextStep
              project={project}
              flow={flow}
              rights={rights}
              onCredit={() => {
                setAsking({ kind: 'credit' });
              }}
              onMoved={() => {
                done(t('actions.moved'));
              }}
            />
          </>
        )}
      </section>

      <section aria-labelledby="subsidy-gates" className="flex flex-col gap-3">
        <h2 id="subsidy-gates" className="text-base font-semibold">
          {t('tab.gatesTitle')}
        </h2>
        <ol className="flex flex-col gap-3">
          {flow.gates.map((gate) => (
            <GateCard
              key={gate.id}
              entityId={project.entityId}
              packs={packs}
              gate={gate}
              atStage={flow.stage === gate.gate}
              connection={[
                flow.discom,
                flow.consumerNo,
                flow.portalApplicationNo,
                flow.sanctionedLoadKw,
              ].join('|')}
              required={required(gate.gate)}
              documentsHref={project.documentsHref}
              rights={rights}
              me={me}
              nameOf={nameOf}
              onAsk={setAsking}
              onDone={done}
            />
          ))}
        </ol>
        <FailureMessage failure={packs.failure} />
      </section>

      <Details
        key={`${flow.stage}-${flow.sanctionedLoadKw ?? ''}`}
        projectRef={ref}
        flow={flow}
        editable={rights.write && !ended}
        onSaved={() => {
          done(t('actions.saved'));
        }}
      />

      {asking?.kind === 'approve' || asking?.kind === 'return' ? (
        <DecideDialog
          kind={asking.kind}
          entityId={project.entityId}
          projectId={project.id}
          gate={asking.gate}
          load={flow.sanctionedLoadKw}
          onClose={() => {
            setAsking(undefined);
          }}
          onDone={() => {
            done(asking.kind === 'approve' ? t('actions.approved') : t('actions.returned'));
          }}
        />
      ) : null}
      {asking?.kind === 'credit' ? (
        <CreditDialog
          projectRef={ref}
          onClose={() => {
            setAsking(undefined);
          }}
          onDone={() => {
            done(t('actions.credited'));
          }}
        />
      ) : null}
      {asking?.kind === 'cancel' ? (
        <CancelDialog
          projectRef={ref}
          projectNo={project.projectNo}
          onClose={() => {
            setAsking(undefined);
          }}
          onDone={() => {
            done(t('actions.cancelled'));
          }}
        />
      ) : null}
    </div>
  );
}

/** The stage's one move as a button, for whoever may make it; else who makes it. */
function NextStep({
  project,
  flow,
  rights,
  onCredit,
  onMoved,
}: {
  project: ProjectFacts;
  flow: SubsidyFlowDto;
  rights: SubsidyRights;
  onCredit: () => void;
  onMoved: () => void;
}) {
  const t = useTranslations('subsidy');
  const next = stageMove(flow.stage, flow.loadEnhancementRequired);
  const command = next !== undefined && next.move !== 'subsidyReceived' ? MOVES[next.move] : null;
  const move = useCommand(command ?? completeSubsidySurvey);
  if (isGatedStage(flow.stage)) {
    return <p className="text-text-muted text-sm">{t('tab.nextNone')}</p>;
  }
  if (next === undefined) return null;
  if (!mayMove(next.holder, rights)) {
    return (
      <p className="text-text-muted text-sm">
        {next.holder === 'qc' ? t('tab.nextQc') : t('tab.nextManager')}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-text-muted text-sm font-medium">{t('tab.nextTitle')}</h3>
      <div>
        <Button
          pending={move.pending}
          onClick={() => {
            if (next.move === 'subsidyReceived') {
              onCredit();
              return;
            }
            move.run({ entityId: project.entityId, projectId: project.id }, onMoved);
          }}
        >
          {t(`actions.${next.move}`)}
        </Button>
      </div>
      <FailureMessage failure={move.failure} />
    </div>
  );
}

/** A stage's mandatory documents, each filed or missing, and where to file them. */
function Documents({
  title,
  required,
  missing,
  documentsHref,
}: {
  title: string;
  required: readonly DocumentRequirementKey[];
  missing: readonly DocumentRequirementKey[];
  documentsHref: Route | null;
}) {
  const t = useTranslations('subsidy.tab');
  const documents = useTranslations('documents');
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-text-muted text-sm font-medium">{title}</h3>
      {required.length === 0 ? (
        <p className="text-text-muted text-sm">{t('documentsNone')}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {required.map((key) => {
            const isMissing = missing.includes(key);
            return (
              <li key={key} className="flex flex-wrap items-center gap-2 text-sm">
                <StatusBadge tone={isMissing ? 'warning' : 'success'}>
                  {isMissing ? t('missing') : t('filed')}
                </StatusBadge>
                <span>{documents(`requirement.${key}`)}</span>
              </li>
            );
          })}
        </ul>
      )}
      {missing.length > 0 ? (
        documentsHref === null ? (
          <p className="text-text-muted text-sm">{t('documentsWhere')}</p>
        ) : (
          <Link href={documentsHref} className="text-accent-text text-sm hover:underline">
            {t('documentsLink')}
          </Link>
        )
      ) : null}
    </div>
  );
}

function GateCard({
  entityId,
  packs,
  gate,
  atStage,
  connection,
  required,
  documentsHref,
  rights,
  me,
  nameOf,
  onAsk,
  onDone,
}: {
  entityId: number;
  packs: DiscomPacksRead;
  gate: SubsidyGateDto;
  atStage: boolean;
  /** The connection's details as last saved: what the pack lacks is asked again when they change. */
  connection: string;
  required: readonly DocumentRequirementKey[];
  documentsHref: Route | null;
  rights: SubsidyRights;
  me: string;
  nameOf: (id: string | null) => string;
  onAsk: (asking: Asking) => void;
  onDone: (message: string) => void;
}) {
  const t = useTranslations('subsidy');
  const send = useCommand(gate.state === 'rejected' ? resubmitSubsidyGate : submitSubsidyGate);
  const headingId = `gate-${gate.gate}`;
  const canSend =
    atStage && rights.write && (gate.state === 'pending' || gate.state === 'rejected');
  const canDecide = atStage && rights.decide && gate.state === 'submitted';
  const own = gate.submittedBy === me;
  return (
    <li
      aria-labelledby={headingId}
      className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={headingId} className="font-semibold">
          {t(`gates.${gate.gate}`)}
        </h3>
        <StatusBadge tone={GATE_STATE_TONE[gate.state]}>
          {t(`gateStates.${gate.state}`)}
        </StatusBadge>
      </div>
      {gate.submittedAt === null ? null : (
        <p className="text-text-muted text-sm" data-dynamic>
          {t('tab.sentBy', { name: nameOf(gate.submittedBy), date: formatDate(gate.submittedAt) })}
        </p>
      )}
      {gate.decidedAt === null ? null : (
        <p className="text-text-muted text-sm" data-dynamic>
          {gate.state === 'approved'
            ? t('tab.approvedBy', {
                name: nameOf(gate.decidedBy),
                date: formatDate(gate.decidedAt),
              })
            : t('tab.returnedBy', {
                name: nameOf(gate.decidedBy),
                date: formatDate(gate.decidedAt),
              })}
        </p>
      )}
      {gate.rejectionReason === null ? null : (
        <p role="status">{t('tab.returnReason', { reason: gate.rejectionReason })}</p>
      )}
      {gate.state === 'approved' ? null : atStage ? (
        <Documents
          title={t('tab.documentsTitle')}
          required={required}
          missing={gate.missingDocuments}
          documentsHref={documentsHref}
        />
      ) : (
        <p className="text-text-muted text-sm">{t('tab.waitsForStage')}</p>
      )}
      {/* Sending the gate prepares its pack too, so what the pack lacks is said above both. */}
      {atStage && rights.write ? (
        <PaperGaps
          paper={{ paper: 'discom_pack', entityId, gateId: gate.id }}
          version={connection}
        />
      ) : null}
      {canSend || canDecide ? (
        <div className="flex flex-wrap gap-2">
          {canSend ? (
            <Button
              pending={send.pending}
              onClick={() => {
                send.run({ entityId, gateId: gate.id }, () => {
                  onDone(t('actions.sent'));
                });
              }}
            >
              {gate.state === 'rejected' ? t('actions.sendAgain') : t('actions.sendForApproval')}
            </Button>
          ) : null}
          {canDecide && !own ? (
            <Button
              onClick={() => {
                onAsk({ kind: 'approve', gate });
              }}
            >
              {t('actions.recordApproval')}
            </Button>
          ) : null}
          {canDecide ? (
            <Button
              variant="secondary"
              onClick={() => {
                onAsk({ kind: 'return', gate });
              }}
            >
              {t('actions.recordReturn')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {canDecide && own ? (
        <p className="text-text-muted text-sm">{t('tab.ownSubmission')}</p>
      ) : null}
      <FailureMessage failure={send.failure} />
      {/* J10 DISCOM packs: the gate's packs, prepared by whoever writes the project at its stage. */}
      <DiscomPacks
        entityId={entityId}
        gateId={gate.id}
        packs={packs.ofGate(gate.id)}
        canPrepare={atStage && rights.write}
        onPrepared={packs.add}
        onReady={packs.refresh}
      />
      <History gate={gate} nameOf={nameOf} />
    </li>
  );
}

/** Every move of a gate, oldest first, with a return's reason. */
function History({
  gate,
  nameOf,
}: {
  gate: SubsidyGateDto;
  nameOf: (id: string | null) => string;
}) {
  const t = useTranslations('subsidy');
  const headingId = `gate-${gate.gate}-history`;
  return (
    <div className="flex flex-col gap-1">
      <h4 id={headingId} className="text-text-muted text-sm font-medium">
        {t('tab.historyTitle')}
      </h4>
      {gate.history.length === 0 ? (
        <p className="text-text-muted text-sm">{t('tab.historyNone')}</p>
      ) : (
        <ol aria-labelledby={headingId} className="flex flex-col gap-1 text-sm">
          {gate.history.map((h) => (
            <li key={h.id} data-dynamic>
              <span>
                {t('tab.historyLine', {
                  event: t(`events.${h.event}`),
                  name: nameOf(h.actorId),
                  date: formatDate(h.at),
                })}
              </span>
              {h.reason === null ? null : (
                <span className="text-text-muted block">
                  {t('tab.returnReason', { reason: h.reason })}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9/-]*$/;
const LOAD = /^\d{1,6}(\.\d{1,2})?$/;

/** The portal's and the bill's details, editable by whoever writes the project. */
function Details({
  projectRef,
  flow,
  editable,
  onSaved,
}: {
  projectRef: { entityId: number; projectId: string };
  flow: SubsidyFlowDto;
  editable: boolean;
  onSaved: () => void;
}) {
  const t = useTranslations('subsidy.details');
  const { run, pending, failure } = useCommand(updateSubsidyApplication);
  const fields = [
    'portalApplicationNo',
    'consumerNo',
    'discom',
    'sanctionedLoadKw',
    'registeredOn',
    'feasibilityApprovedOn',
    'netMeterInstalledOn',
    'inspectedOn',
  ] as const;
  const { fieldError, formFailure } = useFieldFailure(failure, fields);
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const locked = flow.sanctionedLoadLockedAt !== null;
  // Frozen while the feasibility approval waits for its decision; a return opens it again.
  const underReview =
    !locked && flow.gates.some((g) => g.gate === 'feasibility' && g.state === 'submitted');
  const frozen = locked || underReview;
  const atSurvey = flow.stage === 'survey';
  const dates = [
    'registeredOn',
    'feasibilityApprovedOn',
    'netMeterInstalledOn',
    'inspectedOn',
  ] as const;

  if (!editable) {
    const shown = (value: string | null) => value ?? t('notRecorded');
    return (
      <section aria-labelledby="subsidy-details" className="flex flex-col gap-3">
        <h2 id="subsidy-details" className="text-base font-semibold">
          {t('title')}
        </h2>
        <dl className="border-border bg-surface grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
          <Fact label={t('portalApplicationNo')}>{shown(flow.portalApplicationNo)}</Fact>
          <Fact label={t('consumerNo')}>{shown(flow.consumerNo)}</Fact>
          <Fact label={t('discom')}>{shown(flow.discom)}</Fact>
          <Fact label={t('sanctionedLoadKw')}>{shown(flow.sanctionedLoadKw)}</Fact>
          <Fact label={t('loadEnhancementRequired')}>
            {flow.loadEnhancementRequired ? t('yes') : t('no')}
          </Fact>
          {[...dates, 'subsidyCreditedOn' as const].map((key) => (
            <Fact key={key} label={t(key)}>
              {flow[key] === null ? t('notRecorded') : formatDate(flow[key])}
            </Fact>
          ))}
        </dl>
      </section>
    );
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const text = (name: string) => {
      const value = formText(data, name);
      return value === '' ? null : value;
    };
    const portalApplicationNo = text('portalApplicationNo');
    const consumerNo = text('consumerNo');
    const load = frozen ? flow.sanctionedLoadKw : text('sanctionedLoadKw');
    const bad = new Set<string>();
    if (portalApplicationNo !== null && !REFERENCE.test(portalApplicationNo)) {
      bad.add('portalApplicationNo');
    }
    if (consumerNo !== null && !REFERENCE.test(consumerNo)) bad.add('consumerNo');
    if (!frozen && load !== null && (!LOAD.test(load) || Number(load) <= 0)) {
      bad.add('sanctionedLoadKw');
    }
    for (const key of dates) {
      if (formText(data, key) === '' && formText(data, `${key}Typed`) !== '') bad.add(key);
    }
    setWrong(bad);
    if (bad.size > 0) return;
    run(
      {
        ...projectRef,
        portalApplicationNo,
        consumerNo,
        discom: text('discom'),
        sanctionedLoadKw: load,
        loadEnhancementRequired: atSurvey
          ? data.get('loadEnhancementRequired') === 'on'
          : flow.loadEnhancementRequired,
        registeredOn: text('registeredOn'),
        feasibilityApprovedOn: text('feasibilityApprovedOn'),
        netMeterInstalledOn: text('netMeterInstalledOn'),
        inspectedOn: text('inspectedOn'),
      },
      onSaved,
    );
  }

  const error = (name: (typeof fields)[number], sentence: string) =>
    wrong.has(name) ? sentence : fieldError(name);

  return (
    <section aria-labelledby="subsidy-details" className="flex flex-col gap-3">
      <h2 id="subsidy-details" className="text-base font-semibold">
        {t('title')}
      </h2>
      <p className="text-text-muted text-sm">{t('intro')}</p>
      <form
        onSubmit={submit}
        noValidate
        className="border-border bg-surface flex flex-col gap-4 rounded-lg border p-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="subsidy-portal-no"
            label={t('portalApplicationNo')}
            helper={t('referenceHelper')}
            error={error('portalApplicationNo', t('referenceWrong'))}
          >
            <Input
              name="portalApplicationNo"
              defaultValue={flow.portalApplicationNo ?? ''}
              maxLength={40}
              autoComplete="off"
            />
          </Field>
          <Field
            id="subsidy-consumer-no"
            label={t('consumerNo')}
            helper={t('referenceHelper')}
            error={error('consumerNo', t('referenceWrong'))}
          >
            <Input
              name="consumerNo"
              defaultValue={flow.consumerNo ?? ''}
              maxLength={30}
              autoComplete="off"
            />
          </Field>
          <Field id="subsidy-discom" label={t('discom')} error={fieldError('discom')}>
            <Input name="discom" defaultValue={flow.discom ?? ''} maxLength={80} />
          </Field>
          <Field
            id="subsidy-load"
            label={t('sanctionedLoadKw')}
            helper={
              locked
                ? t('sanctionedLoadLocked')
                : underReview
                  ? t('sanctionedLoadUnderReview')
                  : t('sanctionedLoadHelper')
            }
            error={error('sanctionedLoadKw', t('loadWrong'))}
          >
            <Input
              name="sanctionedLoadKw"
              inputMode="decimal"
              defaultValue={flow.sanctionedLoadKw ?? ''}
              readOnly={frozen}
              aria-readonly={frozen ? true : undefined}
            />
          </Field>
          {dates.map((key) => (
            <DateField
              key={key}
              name={key}
              label={t(key)}
              value={flow[key]}
              error={error(key, t('dateWrong'))}
            />
          ))}
        </div>
        {atSurvey ? (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="loadEnhancementRequired"
              className="accent-accent size-4"
              defaultChecked={flow.loadEnhancementRequired}
            />
            {t('loadEnhancementRequired')}
          </label>
        ) : (
          <p className="text-text-muted text-sm">
            {`${t('loadEnhancementRequired')}: ${flow.loadEnhancementRequired ? t('yes') : t('no')}. ${t('loadDecided')}`}
          </p>
        )}
        <FailureMessage failure={formFailure} />
        <div>
          <Button type="submit" pending={pending}>
            {t('save')}
          </Button>
        </div>
      </form>
    </section>
  );
}

/** A date of the portal, typed as DD-MM-YYYY; the typed text goes too, to tell a wrong date. */
function DateField({
  name,
  label,
  value,
  error,
}: {
  name: string;
  label: string;
  value: string | null;
  error: ReactNode;
}) {
  const [typed, setTyped] = useState(value === null ? '' : 'set');
  return (
    <Field id={`subsidy-${name}`} label={label} error={error}>
      <DateInput
        name={name}
        {...(value === null ? {} : { defaultValue: value })}
        onValueChange={(_iso, text) => {
          setTyped(text);
        }}
      />
      <input type="hidden" name={`${name}Typed`} value={typed} />
    </Field>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-text-muted text-sm">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function DecideDialog({
  kind,
  entityId,
  projectId,
  gate,
  load,
  onClose,
  onDone,
}: {
  kind: 'approve' | 'return';
  entityId: number;
  projectId: string;
  gate: SubsidyGateDto;
  load: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('subsidy');
  const { run, pending, failure } = useCommand(
    kind === 'approve' ? approveSubsidyGate : rejectSubsidyGate,
  );
  const { fieldError, formFailure } = useFieldFailure(failure, ['reason']);
  const [missing, setMissing] = useState(false);
  const gateName = t(`gates.${gate.gate}`);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    if (kind === 'approve') {
      run({ entityId, gateId: gate.id }, onDone);
      return;
    }
    const reason = formText(new FormData(e.currentTarget), 'reason');
    if (reason.length < 3) {
      setMissing(true);
      return;
    }
    setMissing(false);
    run({ entityId, gateId: gate.id, reason }, onDone);
  }

  return (
    <Frame onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>
            {kind === 'approve'
              ? t('dialogs.approveTitle', { gate: gateName })
              : t('dialogs.returnTitle', { gate: gateName })}
          </DialogTitle>
          <DialogDescription>
            {kind === 'approve' ? t('dialogs.approveIntro') : t('dialogs.returnIntro')}
          </DialogDescription>
        </DialogHeader>
        {kind === 'approve' && gate.gate === 'feasibility' && load !== null ? (
          <p>{t('dialogs.approveFeasibility', { load })}</p>
        ) : null}
        {/* The net meter's approval hands the project over, which makes the kit and sends it once. */}
        {kind === 'approve' && gate.gate === 'net_metering' ? (
          <PaperGaps paper={{ paper: 'handover_kit', entityId, projectId }} />
        ) : null}
        {kind === 'return' ? (
          <Field
            id="subsidy-return-reason"
            label={t('dialogs.reason')}
            helper={t('dialogs.reasonHelper')}
            error={missing ? t('dialogs.reasonMissing') : fieldError('reason')}
          >
            <Textarea
              name="reason"
              rows={3}
              maxLength={300}
              onChange={() => {
                setMissing(false);
              }}
            />
          </Field>
        ) : null}
        <FailureMessage failure={formFailure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t('dialogs.keep')}
          </Button>
          <Button type="submit" pending={pending}>
            {kind === 'approve' ? t('dialogs.approveSubmit') : t('dialogs.returnSubmit')}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}

function CreditDialog({
  projectRef,
  onClose,
  onDone,
}: {
  projectRef: { entityId: number; projectId: string };
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('subsidy.dialogs');
  const { run, pending, failure } = useCommand(creditSubsidy);
  const visits = useVisitsToCome(projectRef, failure);
  const { fieldError, formFailure } = useFieldFailure(failure, ['creditedOn']);
  const [missing, setMissing] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || visits.reading) return;
    const creditedOn = formText(new FormData(e.currentTarget), 'creditedOn');
    if (creditedOn === '') {
      setMissing(true);
      return;
    }
    setMissing(false);
    run({ ...projectRef, creditedOn, seenVisits: visits.seen }, onDone);
  }

  return (
    <Frame onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('creditTitle')}</DialogTitle>
          <DialogDescription>{t('creditIntro')}</DialogDescription>
        </DialogHeader>
        <VisitsToComeLine visits={visits} project={projectRef} />
        <Field
          id="subsidy-credited-on"
          label={t('creditedOn')}
          error={missing ? t('creditMissing') : fieldError('creditedOn')}
        >
          <DateInput name="creditedOn" />
        </Field>
        <FailureMessage failure={formFailure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t('keep')}
          </Button>
          <Button type="submit" pending={pending || visits.reading}>
            {t('creditSubmit')}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}

function CancelDialog({
  projectRef,
  projectNo,
  onClose,
  onDone,
}: {
  projectRef: { entityId: number; projectId: string };
  projectNo: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('subsidy.dialogs');
  const { run, pending, failure } = useCommand(cancelSubsidy);
  const visits = useVisitsToCome(projectRef, failure);
  const { fieldError, formFailure } = useFieldFailure(failure, ['reason']);
  const [missing, setMissing] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || visits.reading) return;
    const reason = formText(new FormData(e.currentTarget), 'reason');
    if (reason.length < 3) {
      setMissing(true);
      return;
    }
    setMissing(false);
    run({ ...projectRef, reason, seenVisits: visits.seen }, onDone);
  }

  return (
    <Frame onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('cancelTitle', { projectNo })}</DialogTitle>
          <DialogDescription>{t('cancelIntro')}</DialogDescription>
        </DialogHeader>
        <VisitsToComeLine visits={visits} project={projectRef} />
        <Field
          id="subsidy-cancel-reason"
          label={t('reason')}
          helper={t('reasonHelper')}
          error={missing ? t('reasonMissing') : fieldError('reason')}
        >
          <Textarea
            name="reason"
            rows={3}
            maxLength={300}
            onChange={() => {
              setMissing(false);
            }}
          />
        </Field>
        <FailureMessage failure={formFailure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t('keep')}
          </Button>
          <Button type="submit" pending={pending || visits.reading}>
            {t('cancelSubmit')}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}
