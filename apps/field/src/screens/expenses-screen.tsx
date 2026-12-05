import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  draftProblem,
  EXPENSE_CATEGORIES,
  keepReceipt,
  moneyText,
  saveClaim,
  type DraftClaim,
  type DraftLine,
  type DraftProblem,
} from '../capture/capture';
import { deviceCapture, type Capture } from '../capture/device';
import { useCaptureRecords } from '../capture/records';
import { Body, Button, Field, Notice, Screen } from '../components/ui';
import { t, type MessageKey } from '../i18n';
import { PhotoState } from '../uploads/photo-state';
import { useSyncEngine, useSyncStatus } from '../sync/sync-context';
import { Choice } from './check-in-screen';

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
 * on every line. Made with no signal, a claim is kept on the phone and sent later (FLD-01).
 */
export function ExpensesScreen({ capture = deviceCapture }: { capture?: Capture }) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useCaptureRecords(engine, version);
  const status = useSyncStatus(engine);
  const [draft, setDraft] = useState<DraftClaim | undefined>(undefined);
  const [localPhotos, setLocalPhotos] = useState<ReadonlySet<string>>(new Set());
  const [cameraFor, setCameraFor] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<DraftProblem | undefined>(undefined);
  const [saved, setSaved] = useState<'draft' | 'sent' | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const company = records.companies[0]?.entityId;

  const newLine = (): DraftLine => ({
    id: engine.newRecordId(),
    category: 'travel',
    spentOn: istDay(capture.now()),
    amount: '',
    description: '',
    receiptFileId: null,
    projectId: null,
  });
  const change = (id: string, patch: Partial<DraftLine>) => {
    setDraft((d) =>
      d === undefined
        ? d
        : { ...d, lines: d.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) },
    );
  };

  const save = (submit: boolean) => {
    if (draft === undefined) return;
    const found = draftProblem(draft, submit);
    setProblem(found);
    if (found !== undefined) return;
    setSaving(true);
    void saveClaim(engine, draft, { submit, localPhotos })
      .then(() => {
        setSaved(submit ? 'sent' : 'draft');
        setDraft(submit ? undefined : { ...draft, known: true });
        setVersion((v) => v + 1);
      })
      .finally(() => {
        setSaving(false);
      });
  };

  if (cameraFor !== undefined && draft !== undefined) {
    return (
      <Screen title={t('expenses.receiptTitle')}>
        <capture.Camera
          facing="back"
          onTaken={(taken) => {
            const line = cameraFor;
            setCameraFor(undefined);
            void keepReceipt(engine, {
              entityId: draft.entityId,
              photo: taken,
              at: capture.now().toISOString(),
            }).then((photoId) => {
              setLocalPhotos((s) => new Set([...s, photoId]));
              change(line, { receiptFileId: photoId });
            });
          }}
          onCancel={() => {
            setCameraFor(undefined);
          }}
        />
      </Screen>
    );
  }

  if (draft !== undefined) {
    return (
      <Screen title={t('expenses.claimTitle')}>
        {problem === undefined ? null : <Notice>{t(PROBLEM_KEYS[problem])}</Notice>}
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
                    label={v.label === '' ? t('checkIn.aJob') : v.label}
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
                setDraft({ ...draft, lines: draft.lines.filter((l) => l.id !== line.id) });
              }}
            />
          </View>
        ))}
        <Button
          variant="secondary"
          label={t('expenses.addLine')}
          onPress={() => {
            setDraft({ ...draft, lines: [...draft.lines, newLine()] });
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
        <Button
          variant="secondary"
          label={t('expenses.close')}
          onPress={() => {
            setDraft(undefined);
            setProblem(undefined);
          }}
        />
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
          if (company === undefined) return;
          setSaved(undefined);
          setProblem(undefined);
          setDraft({
            id: engine.newRecordId(),
            entityId: company,
            known: false,
            lines: [newLine()],
          });
        }}
      />
      {company === undefined ? <Body muted>{t('expenses.noCompany')}</Body> : null}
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
          total: String(claim.total),
          count: lines.length,
        });
        const open = () => {
          setSaved(undefined);
          setProblem(undefined);
          setDraft({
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
            accessibilityLabel={`${label} ${t(STATE_KEYS[state] ?? 'expenses.states.submitted')}`}
            disabled={state !== 'draft'}
            onPress={open}
            className="gap-1 rounded-lg border border-border bg-surface p-4"
          >
            <Text className="text-body-phone text-text">{label}</Text>
            <Text className="text-caption text-text-muted">
              {t(STATE_KEYS[state] ?? 'expenses.states.submitted')}
            </Text>
          </Pressable>
        );
      })}
    </Screen>
  );
}
