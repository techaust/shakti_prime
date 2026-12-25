'use client';

import type {
  HandoverMilestone,
  HandoverSignatureViewDto,
  ProjectHandoverDto,
} from '@shakti/contracts';
import { Button, EmptyState, StatusBadge, toast } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { WarrantyIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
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
import { settle } from '../screens/settle';
import { useCommand } from '../screens/use-command';
import { ActFailure } from './act-failure';
import { HandoverSignature } from './handover-signature';
import { RenewContract } from './renew-contract';

const PaperGaps = dynamic(() => import('../files/paper-gaps').then((m) => m.PaperGaps));

/**
 * Handover (docs/runs/phase7/vs-projects.md, point 19; docs/03-roadmap-appendix/phase4.md §9.1):
 * the kit, whose button stands once, with what it still needs and whether it reached the
 * customer; each product's warranty; the customer's signature; and a rooftop's maintenance
 * contract. Before the handover it says when that comes. A kit being prepared is asked for every
 * two seconds for a minute and a half, and then offered again; the kit made before it still
 * opens meanwhile. The kit opens only for a reader of the customer.
 */
export function HandoverTab({
  initial,
  signature,
  name,
  canOpenKit,
  manages,
}: {
  initial: ProjectHandoverDto;
  /** The customer's signature; undefined when it could not be read. */
  signature: HandoverSignatureViewDto | undefined;
  /** The customer and village, as the page names the project. */
  name: string;
  /** May open the kit: it names the customer and carries the certificates (`crm.account.read`). */
  canOpenKit: boolean;
  /** Prepares the kit again and renews the contract (`projects.write` for the company). */
  manages: boolean;
}) {
  const t = useTranslations('projects.handover');
  const [view, setView] = useState(initial);
  const [slow, setSlow] = useState(false);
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

  // Not signed is said once the project is handed over; a signature that could not be read, always.
  const signed =
    signature?.signature === null && handover === null ? null : (
      <Section title={t('signedTitle')}>
        {signature === undefined ? (
          <p>{t('signatureUnread')}</p>
        ) : signature.signature === null ? (
          <p className="text-text-muted">{t('notSigned')}</p>
        ) : (
          <HandoverSignature view={signature} />
        )}
      </Section>
    );

  if (handover === null) {
    return (
      <div className="flex min-w-0 flex-col gap-8">
        <EmptyState
          icon={<WarrantyIcon />}
          title={t('notYetTitle')}
          message={t(view.flow === 'surya_ghar' ? 'notYetSuryaGhar' : 'notYetStandard')}
        />
        {signed}
      </div>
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
  const sends = new Map(view.sends.map((send) => [send.milestone, send]));
  const kitShown = sendShown(sends.get('handover_kit'));
  const missed = kitFileId !== null && (kitShown === 'notSent' || kitShown === 'held');
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <Section title={t('kit.title')}>
        <div className="flex min-w-0 flex-col items-start gap-3">
          <p role="status">
            {!waiting
              ? t('kit.ready')
              : slow
                ? t(manages ? 'kit.slow' : 'kit.slowReader')
                : t(kitFileId === null ? 'kit.preparing' : 'kit.preparingAgain')}
          </p>
          {manages ? (
            <PaperGaps
              paper={{ paper: 'handover_kit', entityId: view.entityId, projectId: view.projectId }}
            />
          ) : null}
          <div className="flex flex-wrap gap-2 empty:hidden">
            {kitFileId === null ? null : (
              <Button
                variant="secondary"
                pending={kitOpen.opening}
                onClick={() => {
                  kitOpen.open(kitFileId);
                }}
              >
                {t('kit.open')}
              </Button>
            )}
            {manages && (!waiting || slow) ? (
              <Button variant="secondary" pending={prepare.pending} onClick={prepareAgain}>
                {t('kit.prepareAgain')}
              </Button>
            ) : null}
          </div>
          <ActFailure failure={kitOpen.failure ?? prepare.failure} />
          <ul aria-label={t('messages.title')} className="flex flex-col gap-2">
            {HANDOVER_MESSAGES.map((milestone: HandoverMilestone) => {
              const shown = sendShown(sends.get(milestone));
              return (
                <li key={milestone} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>{t(`messages.${milestone}`)}</span>
                  <StatusBadge tone={SEND_TONE[shown]}>{t(`messages.states.${shown}`)}</StatusBadge>
                </li>
              );
            })}
          </ul>
          {missed ? <p className="text-text-muted">{t('messages.kitNotSent')}</p> : null}
        </div>
      </Section>

      <Section
        title={t('warranty.title')}
        note={
          <span data-dynamic>
            {t(`warranty.since.${handover.warrantyBasis}`, {
              date: formatDate(handover.handedOverAt),
            })}
          </span>
        }
      >
        {view.serials.length === 0 ? (
          <p className="text-text-muted">{t('warranty.none')}</p>
        ) : (
          <PlainTable
            caption={t('warranty.caption')}
            rows={view.serials}
            rowKey={(serial) => serial.serialId}
            columns={[
              {
                id: 'product',
                header: t('warranty.product'),
                primary: true,
                cell: (serial) => serial.itemName,
              },
              {
                id: 'serial',
                header: t('warranty.serial'),
                cell: (serial) => (
                  <span className="[overflow-wrap:anywhere]">{serial.serialNo}</span>
                ),
              },
              {
                id: 'from',
                header: t('warranty.from'),
                numeric: true,
                cell: (serial) => <DateOrNot day={serial.startsOn} />,
              },
              {
                id: 'until',
                header: t('warranty.until'),
                numeric: true,
                cell: (serial) => <DateOrNot day={serial.endsOn} />,
              },
            ]}
          />
        )}
      </Section>

      {signed}

      {view.cmc === null ? null : (
        <Section title={t('cmc.title')}>
          <div className="max-w-form flex min-w-0 flex-col items-stretch gap-4">
            <Facts
              items={[
                {
                  id: 'state',
                  label: t('cmc.state'),
                  value: (
                    <StatusBadge tone={CMC_STATE_TONE[view.cmc.state]}>
                      {t(`cmc.states.${view.cmc.state}`)}
                    </StatusBadge>
                  ),
                },
                {
                  id: 'starts',
                  label: t('cmc.startsOn'),
                  value: <span data-dynamic>{formatDate(view.cmc.startsOn)}</span>,
                  numeric: true,
                },
                {
                  id: 'ends',
                  label: t('cmc.endsOn'),
                  value: <span data-dynamic>{formatDate(view.cmc.endsOn)}</span>,
                  numeric: true,
                },
                {
                  id: 'term',
                  label: t('cmc.term'),
                  value: t('cmc.years', { count: view.cmc.termYears }),
                },
              ]}
            />
            {manages && cmcRenewable(view.cmc.state) ? (
              <div>
                <RenewContract
                  variant="secondary"
                  contract={{ ...view.cmc, entityId: view.entityId }}
                  name={name}
                  onDone={(renewed) => {
                    setView((now) => ({ ...now, cmc: renewed.next }));
                  }}
                />
              </div>
            ) : null}
          </div>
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
