import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  keepReceipt,
  moneyText,
  rupees,
  typedDay,
  untouched,
  type ClaimWork,
  type DraftLine,
  type OpenClaim,
} from '../capture/capture';
import { ClaimCrossed } from '../capture/claim-crossed';
import { ClaimList, isOpen } from '../capture/claim-list';
import { ClaimPage, spendName } from '../capture/claim-page';
import {
  changeClaim,
  claimRows,
  claimWork,
  dropReceipt,
  dropSpentDrafts,
  giveUpTyped,
  handOverClaim,
  onlyTyped,
  openRefusedClaim,
  refusalOf,
  reviseClaim,
  sendClaim,
} from '../capture/claims';
import { deviceCapture, type Capture } from '../capture/device';
import { useDraftsOf } from '../capture/drafts';
import { useCaptureRecords } from '../capture/records';
import { SpendPage } from '../capture/spend-page';
import { Bones, Page } from '../components/ui';
import { dayKey, dayOf } from '../dates';
import { t } from '../i18n';
import { useJobRecords } from '../jobs/job-records';
import { jobName } from '../jobs/names';
import { useOfficeNow } from '../use-now';
import { usePhoneBack } from '../navigation/use-phone-back';
import { useSyncEngine } from '../sync/sync-context';
import { madeAt } from '../sync/uuid';

/**
 * My claims (docs/03-roadmap-appendix/phase4.md §8.5, PRD FIN-07): what is to be paid back, each
 * claim with where it stands, and a page for a claim and for each of its spends. A claim names its
 * company, chosen by a person of several before anything else in it. It is kept on the phone as it
 * is typed, several at once, and handed over as the person leaves it once each spend is complete;
 * it is sent for approval with a receipt on every spend, on their press (FLD-01).
 */
export function ExpensesScreen({
  capture = deviceCapture,
  shown = true,
  toOpen,
  onOpened,
  onChoose = () => undefined,
}: {
  capture?: Capture;
  /** The claim to open, given by another screen, until it is told that it did. */
  toOpen?: string | undefined;
  onOpened?: () => void;
  /** The router keeps the screen while another shows: what was typed is handed over then. */
  shown?: boolean;
  /** Opens Changes to check, where one of two versions of a claim is chosen. */
  onChoose?: () => void;
}) {
  const engine = useSyncEngine();
  const records = useCaptureRecords(engine);
  const jobs = useJobRecords(engine);
  const { ready, unkept, values } = useDraftsOf(engine, 'claim');
  const [claimId, setClaimId] = useState<string | undefined>(undefined);
  /** A claim begun a moment ago, with nothing in it yet: it is no draft until something is. */
  const [begun, setBegun] = useState<ClaimWork | undefined>(undefined);
  const [spendId, setSpendId] = useState<string | undefined>(undefined);
  const [camera, setCamera] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sent, setSent] = useState(false);

  const sources = {
    office: records.claims,
    waiting: records.waitingClaims,
    refused: records.refusedClaims,
    drafts: values as ClaimWork[],
    before: records.claimDrafts,
  };
  const now = useOfficeNow(engine, capture.now);
  const kept = claimId === undefined ? undefined : claimWork(claimId, sources);
  // Something of it is on the phone: what the page began with says nothing of it any more.
  if (begun !== undefined && kept !== undefined) setBegun(undefined);
  const work = kept ?? (begun?.claim?.id === claimId ? begun : undefined);
  const claim = work?.claim ?? undefined;
  const spendAt = claim?.lines.findIndex((l) => l.id === spendId) ?? -1;
  const spend = claim?.lines[spendAt];

  // Leaving the claim, by the way back, for another place of the app, or with the app itself.
  const open = useRef(claimId);
  useEffect(() => {
    open.current = claimId;
  });
  useEffect(() => {
    const handOver = (left: boolean) => {
      if (open.current !== undefined) {
        // A full phone: it stays typed, and goes at the next chance.
        void handOverClaim(engine, open.current, { left }).catch(() => undefined);
      }
    };
    if (!shown) {
      setCamera(false);
      setSent(false);
      handOver(true);
      return;
    }
    const away = AppState.addEventListener('change', (next) => {
      if (next !== 'active') handOver(false);
    });
    return () => {
      away.remove();
    };
  }, [engine, shown]);
  // A draft that says no more than what was handed over is over: the office's may be the later one.
  useEffect(() => {
    void dropSpentDrafts(engine, open.current).catch(() => undefined);
  }, [engine, records]);
  useEffect(
    () => () => {
      const id = open.current;
      if (id !== undefined) void handOverClaim(engine, id, { left: true }).catch(() => undefined);
    },
    [engine],
  );

  // Refused while it is open here, by the office's answer: it is put right where it stands.
  const refusal = claimId === undefined ? undefined : refusalOf(claimId, sources);
  const { office, waiting } = sources;
  useEffect(() => {
    if (!shown || sending || refusal === undefined) return;
    // A full phone: it stays in Changes to check, and opens at the next reading.
    void openRefusedClaim(engine, refusal.item, { office, waiting }).catch(() => undefined);
    // The refusal is found anew at each showing; it is another only when its row is.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as said above
  }, [engine, shown, sending, refusal?.item.id]);

  // A refused claim opened again takes the place of what this screen showed: a claim left open here
  // was handed over, or stays typed, as the person went.
  useEffect(() => {
    if (!shown || toOpen === undefined) return;
    setClaimId(toOpen);
    setSpendId(undefined);
    setCamera(false);
    setSent(false);
    onOpened?.();
  }, [shown, toOpen, onOpened]);

  const edit = (update: (claim: OpenClaim) => OpenClaim) => {
    if (work === undefined) return;
    changeClaim(engine, work, (now) =>
      now.claim === null ? now : { ...now, claim: update(now.claim) },
    );
  };
  const change = (id: string, patch: Partial<DraftLine>) => {
    edit((now) => ({
      ...now,
      lines: now.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  };
  const newLine = (): DraftLine => ({
    id: engine.newRecordId(),
    category: null,
    spentOn: typedDay(dayKey(now)),
    amount: '',
    description: '',
    receiptFileId: null,
    projectId: null,
  });
  const leaveClaim = () => {
    const id = claimId;
    setClaimId(undefined);
    setSpendId(undefined);
    setFailed(false);
    if (id !== undefined) {
      void handOverClaim(engine, id, { left: true }).catch(() => undefined);
    }
  };
  const leaveSpend = () => {
    setSpendId(undefined);
    if (spend !== undefined && untouched(spend)) {
      edit((now) => ({ ...now, lines: now.lines.filter((l) => l.id !== spend.id) }));
    }
  };
  usePhoneBack(
    !shown || camera || claim === undefined
      ? undefined
      : spend === undefined
        ? leaveClaim
        : leaveSpend,
  );

  if (!records.read || !jobs.read || !ready) {
    return (
      <Page title={t('expenses.title')}>
        <Bones label={t('today.reading')} />
      </Page>
    );
  }

  // What is open left the phone, or was sent from elsewhere: nothing of it opens again by itself.
  const row = claimRows(sources).find(({ id }) => id === claimId);
  const standing = row?.standing;
  const crossed = row?.crossed === true;
  if (
    claimId !== undefined &&
    !sending &&
    !crossed &&
    // A spend being typed is not taken from under the person: its claim closes as they leave it.
    !(standing === 'toChoose' && spend !== undefined) &&
    (claim === undefined || (standing !== undefined && !isOpen(standing)))
  ) {
    setClaimId(undefined);
  }
  if (spendId !== undefined && spend === undefined) setSpendId(undefined);
  if (camera && spend === undefined) setCamera(false);

  const notKept = failed ? t('drafts.notDone') : unkept ? t('drafts.notKept') : undefined;

  if (claim === undefined) {
    return (
      <ClaimList
        rows={claimRows(sources)}
        office={records.claims}
        companies={records.companies}
        sent={sent}
        notDone={failed}
        empty={
          records.companies.length === 0
            ? { title: t('today.notReachedTitle'), detail: t('expenses.noCompany') }
            : { title: t('expenses.emptyTitle'), detail: t('expenses.emptyBody') }
        }
        onNew={
          records.companies.length === 0
            ? undefined
            : () => {
                const [company, second] = records.companies;
                const id = engine.newRecordId();
                const first = newLine();
                // One company pays: the first spend at once. Of several, the person chooses first.
                const only = second === undefined ? company?.entityId : undefined;
                setSent(false);
                setBegun({
                  claim: {
                    id,
                    entityId: only ?? null,
                    known: false,
                    lines: only === undefined ? [] : [first],
                  },
                  saved: null,
                  localPhotos: [],
                });
                setClaimId(id);
                setSpendId(only === undefined ? undefined : first.id);
              }
        }
        onOpen={(id) => {
          setSent(false);
          setFailed(false);
          const back = refusalOf(id, sources);
          if (back === undefined) {
            setClaimId(id);
            return;
          }
          openRefusedClaim(engine, back.item, sources).then(
            () => {
              setClaimId(id);
            },
            () => {
              setFailed(true);
            },
          );
        }}
        onChoose={onChoose}
      />
    );
  }

  const record = records.claims.find((c) => c.id === claim.id);
  const began = record === undefined ? madeAt(claim.id) : Date.parse(record.createdAt);
  const claimName = t('expenses.claimOf', { day: dayOf(began) });
  const { entityId } = claim;

  if (crossed && work !== undefined && record !== undefined) {
    const mine = onlyTyped(work, record);
    return (
      <ClaimCrossed
        at={began}
        standing={standing ?? record.state}
        mine={claim.lines}
        office={record.lines}
        left={mine.length}
        onNewClaim={() => {
          // Spends of their own, with their receipts: what the office has stays as it is.
          const id = engine.newRecordId();
          const next: ClaimWork = {
            claim: {
              id,
              entityId,
              known: false,
              lines: mine.map((l) => ({ ...l, id: engine.newRecordId() })),
            },
            saved: null,
            localPhotos: work.localPhotos,
          };
          changeClaim(engine, next, (held) => held);
          void giveUpTyped(engine, { ...work, localPhotos: [] });
          setClaimId(id);
        }}
        onGiveUp={() => {
          void giveUpTyped(engine, work);
          leaveClaim();
        }}
        onBack={leaveClaim}
      />
    );
  }

  if (spend !== undefined && camera && entityId !== null) {
    const { id } = spend;
    return (
      <capture.Camera
        key={id}
        facing="back"
        onTaken={async (photo, replaces) => {
          const at = capture.now().toISOString();
          const local = await keepReceipt(engine, { entityId, photo, at });
          // An alert may have opened a job meanwhile: the claim is handed over by now, and a spend
          // with nothing in it but this photo was left out of it.
          const removed = { meanwhile: false };
          await reviseClaim(engine, work ?? { claim, saved: null, localPhotos: [] }, (held) => {
            if (held.claim === null) return held;
            const { lines } = held.claim;
            const there = lines.some((l) => l.id === id);
            // One with something in it is not there because the person removed it meanwhile.
            removed.meanwhile = !there && !untouched(spend);
            if (removed.meanwhile) return held;
            return {
              ...held,
              localPhotos: [...held.localPhotos.filter((p) => p !== replaces), local],
              claim: {
                ...held.claim,
                lines: there
                  ? lines.map((l) => (l.id === id ? { ...l, receiptFileId: local } : l))
                  : [...lines, { ...spend, receiptFileId: local }],
              },
            };
          });
          if (removed.meanwhile) await dropReceipt(engine, local);
          // Taken again: the earlier one goes only once the new one is kept.
          if (replaces !== undefined) await dropReceipt(engine, replaces);
          return local;
        }}
        onCancel={() => {
          setCamera(false);
        }}
        page={{
          title: t('expenses.receiptTitle'),
          who: spendWho(spend, spendAt),
          note: t('expenses.receiptNote'),
          place: null,
          onUse: () => {
            setCamera(false);
          },
        }}
      />
    );
  }

  if (spend !== undefined) {
    return (
      <SpendPage
        key={spend.id}
        line={spend}
        number={spendAt + 1}
        claimName={claimName}
        jobs={jobs.projects
          .filter((p) => p.entityId === entityId && p.state === 'active')
          .sort((a, b) => a.projectNo.localeCompare(b.projectNo))
          .map((p) => ({ id: p.id, label: jobName(p), number: p.projectNo }))}
        now={now}
        notKept={notKept}
        onChange={(patch) => {
          change(spend.id, patch);
        }}
        onPhotograph={() => {
          setCamera(true);
        }}
        onRemoveReceipt={(photoId) => {
          change(spend.id, { receiptFileId: null });
          void dropReceipt(engine, photoId);
        }}
        onRemove={() => {
          const photoId = spend.receiptFileId;
          setSpendId(undefined);
          edit((now) => ({ ...now, lines: now.lines.filter((l) => l.id !== spend.id) }));
          if (photoId !== null) void dropReceipt(engine, photoId);
        }}
        onBack={leaveSpend}
      />
    );
  }

  return (
    <ClaimPage
      key={claim.id}
      claim={claim}
      at={began}
      standing={standing ?? 'onPhone'}
      refused={work?.refused}
      onGiveUp={() => {
        if (work !== undefined) void giveUpTyped(engine, work);
        leaveClaim();
      }}
      today={dayKey(now)}
      companies={records.companies}
      placeName={(projectId) => {
        const project = jobs.projects.find((p) => p.id === projectId);
        return project === undefined ? t('jobs.aJob') : (project.village ?? jobName(project));
      }}
      notKept={notKept}
      sending={sending}
      onCompany={(chosen) => {
        if (chosen === entityId) return;
        // A job is one company's: the spends keep everything but the job of the other.
        edit((now) => ({
          ...now,
          entityId: chosen,
          lines: now.lines.map((l) => ({ ...l, projectId: null })),
        }));
      }}
      onSpend={setSpendId}
      onAdd={() => {
        const line = newLine();
        edit((now) => ({ ...now, lines: [...now.lines, line] }));
        setSpendId(line.id);
      }}
      onSend={() => {
        if (work === undefined) return;
        setSending(true);
        setFailed(false);
        sendClaim(engine, work)
          .then(
            (goes) => {
              setClaimId(undefined);
              setSent(goes);
            },
            () => {
              setFailed(true);
            },
          )
          .finally(() => {
            setSending(false);
          });
      }}
      onBack={leaveClaim}
    />
  );
}

/** `Fuel, ₹1,240.00`, as much of it as is typed. */
function spendWho(line: DraftLine, at: number): string {
  const amount = moneyText(line.amount);
  const name = spendName(line, at);
  return amount === undefined
    ? name
    : [name, t('expenses.rupees', { amount: rupees(amount) })].join(', ');
}
