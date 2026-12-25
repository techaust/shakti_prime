import { useEffect, useState } from 'react';
import {
  chooseVersion,
  giveUpRefused,
  isClaimCommand,
  openRefusedClaim,
  refusedClaim,
  takeOffRefused,
  totalOf,
} from '../capture/claims';
import type { ClaimWork } from '../capture/capture';
import { AskGiveUpClaim } from '../capture/claim-page';
import { useCaptureRecords } from '../capture/records';
import {
  Actions,
  Body,
  Bones,
  Button,
  Choice,
  ChoiceGroup,
  EmptyState,
  Fact,
  Facts,
  Notice,
  Page,
  Section,
} from '../components/ui';
import { saidWhen, whenOf } from '../dates';
import { t } from '../i18n';
import { checklistOf, useJobRecords, type JobRecords } from '../jobs/job-records';
import { changePlace, changeSubject, projectOf } from '../sync/change-names';
import { describeConflict, type ConflictRow, type Shown } from '../sync/describe';
import type { OutboxModel } from '../sync/models';
import { useSyncEngine, useSyncStatus } from '../sync/sync-context';

const shownWords = (value: Shown) => ('key' in value ? t(value.key) : value.text);

const isClaim = ({ name }: OutboxModel) => name.startsWith('finance.expense.claim.');

type Side = 'mine' | 'theirs';
/** The sides chosen, by the field of the change, each against the office's answer it was made over. */
type Choices = Readonly<Record<string, { side: Side; over: string } | undefined>>;
const NONE: Choices = {};

/** What the office has, and since when: a choice is of this one, and of no later one. */
const officeSays = (row: ConflictRow) => JSON.stringify([shownWords(row.office), row.officeAt]);
/** The side chosen for an answer, unless the office changed it since: then it is asked afresh. */
const sideOf = (row: ConflictRow, choices: Choices | undefined): Side | undefined => {
  const choice = choices?.[row.field];
  return choice?.over === officeSays(row) ? choice.side : undefined;
};

/** The answers of an edit the person has to choose between. */
const askedOf = (item: OutboxModel): ConflictRow[] => {
  const view = describeConflict(item);
  return view.canSendAgain ? view.rows.filter((row) => row.asked) : [];
};

/**
 * Changes to check (ADR 0012): every change the office did not make as sent, headed by what it was
 * and whose job. An answer someone else changed later is a choice of the two values, each with who
 * and when, and one button sends the choices; the rest is read, and taken off with a press or put
 * right on the job. Nothing leaves the phone until the person has chosen or read it here.
 */
export function ConflictsScreen({
  onToday = () => undefined,
  onKept = () => undefined,
  onChecklist = () => undefined,
  onClaim = () => undefined,
  now = () => new Date(),
}: {
  onToday?: () => void;
  onKept?: () => void;
  onChecklist?: (projectId: string, stepKey: string) => void;
  onClaim?: (claimId: string) => void;
  now?: () => Date;
}) {
  const engine = useSyncEngine();
  const status = useSyncStatus();
  const records = useJobRecords(engine);
  const own = useCaptureRecords(engine);
  const [items, setItems] = useState<readonly OutboxModel[] | undefined>(undefined);
  const [chosen, setChosen] = useState<Readonly<Record<string, Choices | undefined>>>({});
  const [pending, setPending] = useState<string | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void engine.toCheck().then((rows) => {
      if (live) setItems(rows);
    });
    return () => {
      live = false;
    };
  }, [engine, status]);

  if (items === undefined || !records.read || !own.read) {
    return (
      <Page title={t('conflicts.title')}>
        <Bones label={t('today.reading')} />
      </Page>
    );
  }
  if (items.length === 0) {
    const waits = status.waiting > 0;
    return (
      <Page title={t('conflicts.title')}>
        <EmptyState
          title={t('conflicts.emptyTitle')}
          detail={
            waits ? t('conflicts.someWait', { count: status.waiting }) : t('conflicts.allSent')
          }
          action={
            waits
              ? { label: t('conflicts.seeKept'), onPress: onKept }
              : { label: t('conflicts.goToday'), onPress: onToday }
          }
        />
      </Page>
    );
  }

  const claims = {
    office: own.claims,
    waiting: own.waitingClaims,
    drafts: own.claimDrafts,
  };
  const act = (id: string, work: () => Promise<void>) => {
    setPending(id);
    setFailed(false);
    work()
      .catch(() => {
        setFailed(true);
      })
      .finally(() => {
        setPending(undefined);
      });
  };
  const asking = items.filter((item) => askedOf(item).length > 0);
  const complete = asking.every((item) =>
    askedOf(item).every((row) => sideOf(row, chosen[item.id]) !== undefined),
  );
  const send = () => {
    act('all', async () => {
      for (const item of asking) {
        const sides = askedOf(item).map(
          (row) => [row.field, sideOf(row, chosen[item.id])] as const,
        );
        // The office changed one as the button was pressed: the page asks again.
        if (sides.some(([, side]) => side === undefined)) continue;
        const mine = sides.filter(([, side]) => side === 'mine').map(([field]) => field);
        if (isClaimCommand(item.name)) {
          await chooseVersion(engine, item, mine.length === 0 ? 'theirs' : 'mine');
        } else await engine.resolve(item.id, mine.length === 0 ? 'theirs' : { mine });
        // Sent again it may come back, over another value: that is a choice of its own.
        setChosen((all) => ({ ...all, [item.id]: undefined }));
      }
    });
  };

  return (
    <Page
      title={t('conflicts.title')}
      sub={t('conflicts.sub', { count: items.length })}
      {...(asking.length === 0
        ? {}
        : {
            actions: (
              <Actions
                main={
                  <Button
                    label={t('conflicts.send')}
                    pending={pending === 'all'}
                    missing={complete ? undefined : t('conflicts.chooseFirst')}
                    onPress={send}
                  />
                }
              />
            ),
          })}
    >
      {failed ? <Notice>{t('drafts.notDone')}</Notice> : null}
      {items.map((item) => {
        const claim = refusedClaim(item, claims);
        return (
          <ToCheck
            key={item.id}
            item={item}
            records={records}
            now={now()}
            chosen={chosen[item.id] ?? NONE}
            pending={pending === item.id}
            onChoose={(row, side) => {
              const choice = { side, over: officeSays(row) };
              setChosen((all) => ({ ...all, [item.id]: { ...all[item.id], [row.field]: choice } }));
            }}
            onTakeOff={() => {
              act(item.id, () =>
                !isClaimCommand(item.name)
                  ? engine.resolve(item.id, 'theirs')
                  : claim === undefined
                    ? takeOffRefused(engine, item.recordId)
                    : giveUpRefused(engine, item.recordId),
              );
            }}
            claim={claim}
            onOpenClaim={() => {
              act(item.id, async () => {
                if (await openRefusedClaim(engine, item.recordId)) onClaim(item.recordId);
              });
            }}
            onChecklist={onChecklist}
          />
        );
      })}
    </Page>
  );
}

/** One change: what it was and for whom, why it was not made, and what the person can do. */
function ToCheck({
  item,
  records,
  now,
  chosen,
  pending,
  onChoose,
  onTakeOff,
  claim,
  onOpenClaim,
  onChecklist,
}: {
  item: OutboxModel;
  records: JobRecords;
  now: Date;
  chosen: Choices;
  pending: boolean;
  onChoose: (row: ConflictRow, side: Side) => void;
  onTakeOff: () => void;
  /** A refused claim as the person had it; none where nothing of it can change. */
  claim: ClaimWork | undefined;
  /** Opens it again. */
  onOpenClaim: () => void;
  onChecklist: (projectId: string, stepKey: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  // What the person entered goes with these: they are asked. A sending refused by itself holds none.
  const asks = claim !== undefined || (isClaim(item) && 'lines' in item.input);
  const view = describeConflict(item);
  // A claim is its day and its total: its place says it all.
  const title = [
    isClaim(item) ? undefined : changeSubject(item, records),
    changePlace(item, records),
  ]
    .filter((part) => part !== undefined)
    .join(', ');
  const asked = askedOf(item);
  if (asked.length > 0) {
    return (
      <Section title={title}>
        <Body>{t(view.why)}</Body>
        {asked.map((row) => (
          <ChoiceGroup key={row.field} label={t(row.label)}>
            <Choice
              label={shownWords(row.mine)}
              detail={
                row.mineAt === undefined
                  ? t('conflicts.yours')
                  : t('conflicts.yoursAt', { when: saidWhen(row.mineAt, now) })
              }
              selected={sideOf(row, chosen) === 'mine'}
              onPress={() => {
                onChoose(row, 'mine');
              }}
            />
            <Choice
              label={shownWords(row.office)}
              detail={officeWords(row, now)}
              selected={sideOf(row, chosen) === 'theirs'}
              onPress={() => {
                onChoose(row, 'theirs');
              }}
            />
          </ChoiceGroup>
        ))}
        {view.rows.length > asked.length ? <Body muted>{t('conflicts.restSaved')}</Body> : null}
      </Section>
    );
  }
  const { alreadyDone, checklistStep } = view;
  const project = projectOf(item, records);
  // One that has left the phone, or a step whose checklist was taken away, has nothing to open.
  const step =
    project !== undefined &&
    checklistStep !== undefined &&
    checklistOf(records, project.id, checklistStep) !== undefined
      ? { project, key: checklistStep }
      : undefined;
  const differ = view.rows.filter(
    ({ office }) => !('key' in office && office.key === 'conflicts.gone'),
  );
  return (
    <Section title={title}>
      <Body>{t(view.why)}</Body>
      {alreadyDone !== undefined ? (
        <Facts>
          <Fact label={t('conflicts.youMarked')}>{whenOf(item.clientTime, now)}</Fact>
          {alreadyDone.at === undefined ? null : (
            <Fact
              label={
                alreadyDone.by === undefined
                  ? t('conflicts.someoneMarked')
                  : t('conflicts.theyMarked', { name: alreadyDone.by })
              }
            >
              {whenOf(alreadyDone.at, now)}
            </Fact>
          )}
        </Facts>
      ) : (
        <Body muted>{t('conflicts.madeWhen', { when: saidWhen(item.clientTime, now) })}</Body>
      )}
      {differ.map((row) => (
        <Facts key={row.field}>
          <Fact label={`${t(row.label)}. ${t('conflicts.yours')}`} long>
            {shownWords(row.mine)}
          </Fact>
          <Fact label={t('conflicts.office')} long>
            {shownWords(row.office)}
          </Fact>
        </Facts>
      ))}
      <Actions
        {...(claim !== undefined
          ? {
              main: (
                <Button
                  variant="secondary"
                  label={t('conflicts.openClaim')}
                  pending={pending}
                  onPress={onOpenClaim}
                />
              ),
            }
          : step === undefined
            ? {}
            : {
                main: (
                  <Button
                    variant="secondary"
                    label={t(
                      sentBack(records, step) ? 'conflicts.correct' : 'conflicts.openChecklist',
                    )}
                    onPress={() => {
                      onChecklist(step.project.id, step.key);
                    }}
                  />
                ),
              })}
        other={
          <Button
            variant="secondary"
            label={t('conflicts.takeOff')}
            pending={pending}
            onPress={
              asks
                ? () => {
                    setAsking(true);
                  }
                : onTakeOff
            }
          />
        }
      />
      {!asks ? null : (
        <AskGiveUpClaim
          open={asking}
          atOffice={claim?.claim?.known ?? true}
          spends={claim?.claim?.lines.length ?? 0}
          total={totalOf(claim?.claim?.lines ?? [])}
          onConfirm={() => {
            setAsking(false);
            onTakeOff();
          }}
          onClose={() => {
            setAsking(false);
          }}
        />
      )}
    </Section>
  );
}

/** `At the office, Meena Sharma, on 22-12-2026 at 17:05`, as much of it as the phone knows. */
function officeWords({ officeAt, officeBy }: ConflictRow, now: Date): string {
  if (officeAt === undefined) return t('conflicts.office');
  const when = saidWhen(officeAt, now);
  return officeBy === undefined
    ? t('conflicts.officeAt', { when })
    : t('conflicts.officeBy', { name: officeBy, when });
}

/** Whether the office sent the step's last checklist back. */
function sentBack(
  records: JobRecords,
  { project, key }: { project: JobRecords['projects'][number]; key: string },
): boolean {
  const step = records.milestones.find((m) => m.projectId === project.id && m.key === key);
  const [last] = records.inspections
    .filter((i) => i.milestoneId === step?.id)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  return last?.state === 'rejected';
}
