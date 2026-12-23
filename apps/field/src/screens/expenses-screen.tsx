import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  claimUnsaved,
  draftProblem,
  EXPENSE_CATEGORIES,
  keepReceipt,
  moneyText,
  NO_CLAIM,
  rupees,
  saveClaim,
  type ClaimWork,
  type DraftLine,
  type DraftProblem,
  type OpenClaim,
} from '../capture/capture';
import { deviceCapture, type Capture } from '../capture/device';
import { claimKind } from '../capture/draft-kinds';
import { changeDraft, useDraft, useDraftsOf } from '../capture/drafts';
import { NotKept } from '../capture/not-kept';
import { useCaptureRecords } from '../capture/records';
import { Body, Button, Choice, Field, Notice, Screen } from '../components/ui';
import { t, type MessageKey } from '../i18n';
import { PhotoState } from '../uploads/photo-state';
import { useSyncEngine, useSyncStatus } from '../sync/sync-context';
import { jobChoice } from './check-in-screen';

const STATE_KEYS: Record<string, MessageKey> = {
  draft: 'expenses.states.draft',
  submitted: 'expenses.states.submitted',
  manager_approved: 'expenses.states.manager_approved',
  approved: 'expenses.states.approved',
  rejected: 'expenses.states.rejected',
  reimbursed: 'expenses.states.reimbursed',
};

const PROBLEM_KEYS: Record<DraftProblem, MessageKey> = {
  noLines: 'expenses.problems.noLines',
  receiptMissing: 'expenses.problems.receiptMissing',
  amountInvalid: 'expenses.problems.amountInvalid',
  detailsMissing: 'expenses.problems.detailsMissing',
};

const istDay = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/**
 * My expenses (docs/03-roadmap-appendix/phase4.md §8.5, PRD FIN-07): the person's claims with each
 * one's state, and a claim made or changed while it is a draft: lines with their category, day,
 * amount, job or office spending and receipt photo, then sent for approval, which needs a receipt
 * on every line. A claim names its company, chosen by a person of several before anything else in
 * it. Made with no signal, a claim is kept on the phone and sent later (FLD-01); one being filled
 * stays through a lock, and leaving it unsaved asks first.
 */
export function ExpensesScreen({ capture = deviceCapture }: { capture?: Capture }) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useCaptureRecords(engine, version);
  const status = useSyncStatus(engine);
  // Each claim is kept under its own id; the one not left yet opens again after a lock.
  const [openId, setOpenId] = useState<string | undefined>(undefined);
  const kept = useDraftsOf<ClaimWork>(engine, 'claim').values;
  const work = useDraft(engine, claimKind(openId ?? kept[0]?.claim?.id ?? ''), null, NO_CLAIM);
  const { claim: draft, localPhotos } = work.value;
  const [leaving, setLeaving] = useState(false);
  const [cameraFor, setCameraFor] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<DraftProblem | undefined>(undefined);
  const [saved, setSaved] = useState<'draft' | 'sent' | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const several = records.companies.length > 1;
  const companyName = (entityId: number | null) =>
    records.companies.find((c) => c.entityId === entityId)?.name;

  const newLine = (): DraftLine => ({
    id: engine.newRecordId(),
    category: 'travel',
    spentOn: istDay(capture.now()),
    amount: '',
    description: '',
    receiptFileId: null,
    projectId: null,
  });
  const edit = (update: (claim: OpenClaim) => OpenClaim) => {
    work.change((now) => (now.claim === null ? now : { ...now, claim: update(now.claim) }));
  };
  const change = (id: string, patch: Partial<DraftLine>) => {
    edit((claim) => ({
      ...claim,
      lines: claim.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  };
  const open = (claim: OpenClaim) => {
    setSaved(undefined);
    setProblem(undefined);
    setLeaving(false);
    setOpenId(claim.id);
    changeDraft<ClaimWork>(engine, { kind: claimKind(claim.id), projectId: null }, () => ({
      claim,
      saved: claim,
      localPhotos: [],
    }));
  };
  const leave = () => {
    setLeaving(false);
    setProblem(undefined);
    setOpenId(undefined);
    work.clear();
  };

  const save = (submit: boolean) => {
    if (draft?.entityId == null) return;
    const claim = { ...draft, entityId: draft.entityId };
    const found = draftProblem(claim, submit);
    setProblem(found);
    setLeaving(false);
    if (found !== undefined) return;
    setSaving(true);
    void saveClaim(engine, claim, { submit, localPhotos: new Set(localPhotos) })
      .then(() => {
        setSaved(submit ? 'sent' : 'draft');
        if (submit) {
          work.clear();
          setOpenId(undefined);
        }
        else {
          // What was typed again while it was being saved stays, and is not saved yet.
          work.change((now) => ({
            ...now,
            claim: now.claim === null ? null : { ...now.claim, known: true },
            saved: { ...claim, known: true },
          }));
        }
        setVersion((v) => v + 1);
      })
      .finally(() => {
        setSaving(false);
      });
  };

  if (!work.ready) return <Screen title={t('expenses.title')}>{null}</Screen>;

  if (cameraFor !== undefined && draft?.entityId != null) {
    const { entityId } = draft;
    return (
      <Screen title={t('expenses.receiptTitle')}>
        <capture.Camera
          facing="back"
          onTaken={async (taken) => {
            const photoId = await keepReceipt(engine, {
              entityId,
              photo: taken,
              at: capture.now().toISOString(),
            });
            work.change((now) => ({ ...now, localPhotos: [...now.localPhotos, photoId] }));
            change(cameraFor, { receiptFileId: photoId });
            setCameraFor(undefined);
          }}
          onCancel={() => {
            setCameraFor(undefined);
          }}
        />
      </Screen>
    );
  }

  if (draft !== null) {
    const name = companyName(draft.entityId);
    // The receipts are filed under the claim's company as they are taken, so it stays with them.
    const choosing = several && !draft.known && draft.lines.every((l) => l.receiptFileId === null);
    const close = leaving ? (
      <>
        <Notice>{t('expenses.leaveUnsaved')}</Notice>
        <Button
          label={t('expenses.stay')}
          onPress={() => {
            setLeaving(false);
          }}
        />
        <Button variant="secondary" label={t('expenses.leave')} onPress={leave} />
      </>
    ) : (
      <Button
        variant="secondary"
        label={t('expenses.close')}
        onPress={() => {
          if (claimUnsaved(work.value)) setLeaving(true);
          else leave();
        }}
      />
    );
    const company = choosing ? (
      <View className="gap-2" accessibilityRole="radiogroup">
        <Body>{t('expenses.whichCompany')}</Body>
        {records.companies.map((c) => (
          <Choice
            key={c.entityId}
            label={c.name}
            selected={c.entityId === draft.entityId}
            onPress={() => {
              if (c.entityId === draft.entityId) return;
              // A job is one company's: the spends keep everything but the job of the other.
              edit((claim) => ({
                ...claim,
                entityId: c.entityId,
                lines: claim.lines.map((l) => ({ ...l, projectId: null })),
              }));
            }}
          />
        ))}
      </View>
    ) : name === undefined ? null : (
      <Body>{t('expenses.company', { company: name })}</Body>
    );
    if (draft.entityId === null) {
      return (
        <Screen title={t('expenses.claimTitle')}>
          {company}
          {close}
        </Screen>
      );
    }
    return (
      <Screen title={t('expenses.claimTitle')}>
        {company}
        {several && !choosing && !draft.known ? (
          <Body muted>{t('expenses.companyKept')}</Body>
        ) : null}
        {problem === undefined ? null : <Notice>{t(PROBLEM_KEYS[problem])}</Notice>}
        <NotKept draft={work} />
        {saved === 'draft' ? <Notice tone="info">{t('expenses.savedDraft')}</Notice> : null}
        {draft.lines.length === 0 ? <Body muted>{t('expenses.noLines')}</Body> : null}
        {draft.lines.map((line, index) => (
          <View key={line.id} className="gap-3 rounded-lg border border-border bg-surface p-4">
            <Body>{t('expenses.lineHeading', { number: index + 1 })}</Body>
            <View className="gap-2" accessibilityRole="radiogroup">
              <Body muted>{t('expenses.category')}</Body>
              {EXPENSE_CATEGORIES.map((category) => (
                <Choice
                  key={category}
                  label={t(`expenses.categories.${category}`)}
                  selected={line.category === category}
                  onPress={() => {
                    change(line.id, { category });
                  }}
                />
              ))}
            </View>
            <Field
              label={t('expenses.spentOn')}
              hint={t('expenses.spentOnHint')}
              value={line.spentOn}
              onChangeText={(spentOn) => {
                change(line.id, { spentOn });
              }}
            />
            <Field
              label={t('expenses.amount')}
              hint={t('expenses.amountHint')}
              keyboardType="decimal-pad"
              value={line.amount}
              onChangeText={(amount) => {
                change(line.id, { amount });
              }}
            />
            <Field
              label={t('expenses.description')}
              value={line.description}
              onChangeText={(description) => {
                change(line.id, { description });
              }}
            />
            <View className="gap-2" accessibilityRole="radiogroup">
              <Body muted>{t('expenses.for')}</Body>
              <Choice
                label={t('expenses.overhead')}
                selected={line.projectId === null}
                onPress={() => {
                  change(line.id, { projectId: null });
                }}
              />
              {records.visits
                .filter((v) => v.entityId === draft.entityId)
                .map((v) => (
                  <Choice
                    key={v.projectId}
                    label={jobChoice(v)}
                    selected={line.projectId === v.projectId}
                    onPress={() => {
                      change(line.id, { projectId: v.projectId });
                    }}
                  />
                ))}
            </View>
            <Body muted={line.receiptFileId === null}>
              {line.receiptFileId === null ? t('expenses.noReceipt') : t('expenses.receiptAdded')}
            </Body>
            {/* F5: where the receipt's photo stands. */}
            {line.receiptFileId === null ? null : <PhotoState photoId={line.receiptFileId} />}
            <Button
              variant="secondary"
              label={line.receiptFileId === null ? t('expenses.addReceipt') : t('expenses.retake')}
              onPress={() => {
                setCameraFor(line.id);
              }}
            />
            <Button
              variant="secondary"
              label={t('expenses.removeLine')}
              onPress={() => {
                edit((claim) => ({
                  ...claim,
                  lines: claim.lines.filter((l) => l.id !== line.id),
                }));
              }}
            />
          </View>
        ))}
        <Button
          variant="secondary"
          label={t('expenses.addLine')}
          onPress={() => {
            const line = newLine();
            edit((claim) => ({ ...claim, lines: [...claim.lines, line] }));
          }}
        />
        <Button
          label={t('expenses.send')}
          pending={saving}
          onPress={() => {
            save(true);
          }}
        />
        <Button
          variant="secondary"
          label={t('expenses.saveDraft')}
          pending={saving}
          onPress={() => {
            save(false);
          }}
        />
        {close}
      </Screen>
    );
  }

  return (
    <Screen title={t('expenses.title')}>
      {saved === 'sent' ? <Notice tone="info">{t('expenses.sent')}</Notice> : null}
      {status.waiting > 0 ? (
        <Body muted>{t('sync.waiting', { count: status.waiting })}</Body>
      ) : null}
      <Button
        label={t('expenses.newClaim')}
        onPress={() => {
          const [first] = records.companies;
          if (first === undefined) return;
          open({
            id: engine.newRecordId(),
            entityId: several ? null : first.entityId,
            known: false,
            lines: [newLine()],
          });
        }}
      />
      {records.companies.length === 0 ? <Body muted>{t('expenses.noCompany')}</Body> : null}
      {records.claims.length === 0 ? (
        <View className="gap-2 rounded-lg border border-border bg-surface p-6">
          <Body>{t('expenses.emptyTitle')}</Body>
          <Body muted>{t('expenses.emptyBody')}</Body>
        </View>
      ) : null}
      {records.claims.map((claim) => {
        const lines = (claim.lines ?? []) as DraftLine[];
        const state = String(claim.state);
        const label = t('expenses.claimRow', {
          day: String(claim.createdAt).slice(0, 10),
          total: rupees(String(claim.total)),
          count: lines.length,
        });
        const stateText = t(STATE_KEYS[state] ?? 'expenses.states.submitted');
        const name = several ? companyName(Number(claim.entityId)) : undefined;
        const caption = name === undefined ? stateText : `${stateText} · ${name}`;
        const openDraft = () => {
          open({
            id: claim.id,
            entityId: Number(claim.entityId),
            known: true,
            lines: lines.map((l) => ({
              id: l.id,
              category: l.category,
              spentOn: l.spentOn,
              amount: moneyText(l.amount) ?? l.amount,
              description: l.description,
              receiptFileId: l.receiptFileId,
              projectId: l.projectId,
            })),
          });
        };
        return (
          <Pressable
            key={claim.id}
            accessibilityRole={state === 'draft' ? 'button' : 'text'}
            accessibilityLabel={`${label} ${caption}`}
            disabled={state !== 'draft'}
            onPress={openDraft}
            className="gap-1 rounded-lg border border-border bg-surface p-4"
          >
            <Text className="text-body-phone text-text">{label}</Text>
            <Text className="text-caption text-text-muted">{caption}</Text>
          </Pressable>
        );
      })}
    </Screen>
  );
}
