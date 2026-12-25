'use client';

import type { HandoverMilestone, ProjectHandoverDto } from '@shakti/contracts';
import { Button, CardList, StatusBadge, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { getProjectHandover, prepareHandoverKit } from '../../actions/project-handover';
import { formatDate } from '../../screens/format';
import {
  CMC_STATE_TONE,
  cmcRenewable,
  HANDOVER_KIT_POLL_MS,
  HANDOVER_KIT_WAIT_MS,
  HANDOVER_MESSAGES,
  SEND_TONE,
  sendShown,
} from '../../screens/handover';
import { useOpenFile } from '../files/use-open-file';
import { FailureMessage } from '../screens/failure';
import { settle } from '../screens/settle';
import { useCommand } from '../screens/use-command';
import { CmcRenewDialog } from './cmc-renew-dialog';

const PaperGaps = dynamic(() => import('../files/paper-gaps').then((m) => m.PaperGaps));

/**
 * The project's Handover tab (docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-06 and PRJ-07): the
 * handover day, each installed serial's warranty, the handover kit (being prepared, open it, or
 * prepare it again), the two WhatsApp messages the customer is sent and, for PM Surya Ghar, the
 * CMC term with Renew. Before the handover it says when the handover comes. A kit being prepared
 * is asked for every two seconds for a minute and a half; after that the tab says it is taking
 * longer than usual and offers to prepare it again. While a new kit is prepared, the kit attached
 * before still opens beside its status. The kit opens only for a reader of the customer.
 */
export function HandoverPanel({
  initial,
  projectNo,
  canOpenKit,
  canPrepare,
  canRenew,
}: {
  initial: ProjectHandoverDto;
  projectNo: string;
  /** May open the kit: it names the customer and carries the certificates (`crm.account.read`). */
  canOpenKit: boolean;
  /** May ask for the kit again (`projects.write` for the company). */
  canPrepare: boolean;
  /** May renew the CMC (`projects.write` for the company). */
  canRenew: boolean;
}) {
  const t = useTranslations('projects.handover');
  const [view, setView] = useState(initial);
  const [slow, setSlow] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const router = useRouter();
  const kitOpen = useOpenFile();
  const prepare = useCommand(prepareHandoverKit);
  const mounted = useRef(true);
  const { handover } = view;
  const waiting = handover !== null && !kitReady(handover);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // A kit being prepared: asked for again until it is ready or the wait is over.
  useEffect(() => {
    if (!waiting || slow) return;
    const started = Date.now();
    const asking = { stopped: false };
    // Read through a call: the effect's clean-up sets it while a request is out.
    const stopped = () => asking.stopped;
    const ask = async (): Promise<void> => {
      while (!stopped() && mounted.current) {
        await new Promise((resolve) => setTimeout(resolve, HANDOVER_KIT_POLL_MS));
        if (stopped()) return;
        const result = await settle(() =>
          getProjectHandover({ entityId: view.entityId, projectId: view.projectId }),
        );
        if (stopped()) return;
        if (result.ok && result.data.handover !== null && kitReady(result.data.handover)) {
          setView(result.data);
          return;
        }
        if (Date.now() - started >= HANDOVER_KIT_WAIT_MS) {
          setSlow(true);
          return;
        }
      }
    };
    void ask();
    return () => {
      asking.stopped = true;
    };
  }, [waiting, slow, view.entityId, view.projectId]);

  if (handover === null) {
    return (
      <p className="text-text-muted">
        {view.flow === 'surya_ghar' ? t('notYetSuryaGhar') : t('notYetStandard')}
      </p>
    );
  }

  function prepareAgain() {
    prepare.run({ entityId: view.entityId, projectId: view.projectId }, (asked) => {
      toast.success(t('kit.asked'));
      setSlow(false);
      setView((now) =>
        now.handover === null
          ? now
          : {
              ...now,
              handover: {
                ...now.handover,
                kitRequestedAt: new Date(asked.kitRequestedAt).toISOString(),
              },
            },
      );
    });
  }

  // The kit attached last opens even while a new one is prepared (or taking long).
  const kitFileId = canOpenKit ? handover.kitFileId : null;
  const sends = new Map(view.sends.map((s) => [s.milestone, s]));
  const kitShown = sendShown(sends.get('handover_kit'));
  const prepareButton = canPrepare ? (
    <Button size="sm" variant="secondary" pending={prepare.pending} onClick={prepareAgain}>
      {t('kit.prepareAgain')}
    </Button>
  ) : null;
  const openButton =
    kitFileId === null ? null : (
      <Button
        size="sm"
        pending={kitOpen.opening}
        onClick={() => {
          kitOpen.open(kitFileId);
        }}
      >
        {t('kit.open')}
      </Button>
    );

  return (
    <div className="flex flex-col gap-6">
      <dl className="border-border bg-surface grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
        <Fact label={t('handedOverOn')}>
          <span data-dynamic>{formatDate(handover.handedOverAt)}</span>
        </Fact>
        <Fact label={t('basis')}>{t(`bases.${handover.warrantyBasis}`)}</Fact>
      </dl>

      <Section title={t('warranty.title')}>
        {view.serials.length === 0 ? (
          <p className="text-text-muted">{t('warranty.none')}</p>
        ) : (
          <>
            <CardList
              label={t('warranty.caption')}
              items={view.serials.map((s) => ({
                key: s.serialId,
                title: s.itemName,
                fields: [
                  { id: 'serial', label: t('warranty.serial'), value: s.serialNo },
                  {
                    id: 'from',
                    label: t('warranty.from'),
                    value: <DateOrNot day={s.startsOn} />,
                  },
                  {
                    id: 'until',
                    label: t('warranty.until'),
                    value: <DateOrNot day={s.endsOn} />,
                  },
                ],
              }))}
            />
            <div className="border-border bg-surface hidden overflow-x-auto rounded-lg border md:block">
              <table className="w-full text-sm">
                <caption className="sr-only">{t('warranty.caption')}</caption>
                <thead className="text-text-muted text-left">
                  <tr className="border-border border-b">
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t('warranty.product')}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t('warranty.serial')}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t('warranty.from')}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {t('warranty.until')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {view.serials.map((s) => (
                    <tr key={s.serialId} className="border-border border-b last:border-b-0">
                      <td className="px-3 py-2">{s.itemName}</td>
                      <td className="px-3 py-2">{s.serialNo}</td>
                      <td className="px-3 py-2">
                        <DateOrNot day={s.startsOn} />
                      </td>
                      <td className="px-3 py-2">
                        <DateOrNot day={s.endsOn} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Section>

      <Section title={t('kit.title')}>
        <div className="flex flex-wrap items-center gap-3">
          {!waiting ? (
            <p className="text-text-muted">{t('kit.ready')}</p>
          ) : slow ? (
            <p role="status">{t('kit.slow')}</p>
          ) : (
            <p role="status" className="text-text-muted">
              {kitFileId === null ? t('kit.preparing') : t('kit.preparingAgain')}
            </p>
          )}
          {openButton}
          {waiting && !slow ? null : prepareButton}
        </div>
        {canPrepare ? (
          <PaperGaps
            paper={{ paper: 'handover_kit', entityId: view.entityId, projectId: view.projectId }}
          />
        ) : null}
        <FailureMessage failure={kitOpen.failure ?? prepare.failure} />
      </Section>

      <Section title={t('messages.title')}>
        <ul className="flex flex-col gap-2">
          {HANDOVER_MESSAGES.map((milestone: HandoverMilestone) => {
            const shown = sendShown(sends.get(milestone));
            return (
              <li key={milestone} className="flex flex-wrap items-center gap-2">
                <span>{t(`messages.${milestone}`)}</span>
                <StatusBadge tone={SEND_TONE[shown]}>{t(`messages.states.${shown}`)}</StatusBadge>
              </li>
            );
          })}
        </ul>
        {kitFileId !== null && (kitShown === 'notSent' || kitShown === 'held') ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-text-muted">{t('messages.kitNotSent')}</p>
            {openButton}
          </div>
        ) : null}
      </Section>

      {view.cmc === null ? null : (
        <Section title={t('cmc.title')}>
          <dl className="border-border bg-surface grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label={t('cmc.state')}>
              <StatusBadge tone={CMC_STATE_TONE[view.cmc.state]}>
                {t(`cmc.states.${view.cmc.state}`)}
              </StatusBadge>
            </Fact>
            <Fact label={t('cmc.startsOn')}>
              <span data-dynamic>{formatDate(view.cmc.startsOn)}</span>
            </Fact>
            <Fact label={t('cmc.endsOn')}>
              <span data-dynamic>{formatDate(view.cmc.endsOn)}</span>
            </Fact>
            <Fact label={t('cmc.term')}>{t('cmc.years', { count: view.cmc.termYears })}</Fact>
          </dl>
          {canRenew && cmcRenewable(view.cmc.state) ? (
            <div>
              <Button
                size="sm"
                onClick={() => {
                  setRenewing(true);
                }}
              >
                {t('cmc.renew')}
              </Button>
            </div>
          ) : null}
          {renewing ? (
            <CmcRenewDialog
              entityId={view.entityId}
              cmcId={view.cmc.id}
              projectNo={projectNo}
              endsOn={view.cmc.endsOn}
              expired={view.cmc.state === 'expired'}
              onClose={() => {
                setRenewing(false);
              }}
              onDone={(renewed) => {
                setRenewing(false);
                toast.success(t('cmc.renewed'));
                setView((now) => ({ ...now, cmc: renewed.next }));
                router.refresh();
              }}
            />
          ) : null}
        </Section>
      )}
    </div>
  );
}

/** The kit attached since it was last asked for. */
function kitReady(handover: NonNullable<ProjectHandoverDto['handover']>): boolean {
  return (
    handover.kitFileId !== null &&
    handover.kitReadyAt !== null &&
    Date.parse(handover.kitReadyAt) >= Date.parse(handover.kitRequestedAt)
  );
}

function DateOrNot({ day }: { day: string | null }) {
  const t = useTranslations('projects.handover.warranty');
  return day === null ? (
    <span className="text-text-muted">{t('notRecorded')}</span>
  ) : (
    <span data-dynamic>{formatDate(day)}</span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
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
