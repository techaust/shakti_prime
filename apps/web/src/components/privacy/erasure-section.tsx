'use client';

import type { PrivacyItemsDto, PrivacyRequestDto, PrivacySeen } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef } from 'react';
import { PRIVACY_ERASED_RECORDS } from '../../screens/contract-values';
import { formatCount, formatDateTime } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { ErasureChoices, type Chosen } from './erasure-choices';
import { usePrivacyText } from './use-privacy-text';

/** What the last question before an erasure says of the choices made; none when none was asked. */
export interface EraseQuestion {
  chosen: Chosen | undefined;
  /** What the page showed, which the command compares with what is so when it erases. */
  seen: PrivacySeen | null;
  /** Erasing what waited for an order, after the rest was erased. */
  left: boolean;
  button: HTMLButtonElement | null;
}

/**
 * An erasure case's own part of its page (DP1, fu-erase-own): the records to choose about on a
 * customer several people share, the erasure, what an open order holds back, and once erased what
 * went and what was kept with why.
 */
export function ErasureSection({
  request,
  before,
  companies,
  canWrite,
  onErase,
}: {
  request: PrivacyRequestDto;
  /** Undefined when it could not be read: nothing is erased unseen. */
  before: PrivacyItemsDto | undefined;
  companies: Readonly<Record<number, string>>;
  canWrite: boolean;
  onErase: (question: EraseQuestion) => void;
}) {
  const t = useTranslations('privacy');
  const text = usePrivacyText();
  const leftButton = useRef<HTMLButtonElement>(null);
  const inHand = request.state === 'in_progress';
  const { erasure, erasedAt } = request;

  if (erasure === null || erasedAt === null) {
    return (
      <Frame>
        {request.leadOfSeveral ? (
          <WaitBand tone="you" title={t('erasure.nameOneTitle')} detail={t('erasure.nameOne')} />
        ) : (
          <>
            <p className="text-sm">{inHand ? t('erasure.notYet') : t('erasure.startFirst')}</p>
            {!canWrite || !inHand ? null : before === undefined ? (
              <NoticeBand tone="failed" title={t('erasure.choicesFailed')} />
            ) : (
              <ErasureChoices
                requestId={request.id}
                entityId={request.entityId}
                items={before.items}
                companies={companies}
                onErase={(chosen, choices, button) => {
                  onErase({
                    chosen: before.items.length === 0 ? undefined : chosen,
                    seen: { version: before.version, choices },
                    left: false,
                    button,
                  });
                }}
              />
            )}
            {canWrite && inHand ? (
              <p className="text-text-muted text-sm">{t('erasure.answerAfter')}</p>
            ) : null}
          </>
        )}
      </Frame>
    );
  }

  const erased = PRIVACY_ERASED_RECORDS.filter((r) => (erasure.erased[r] ?? 0) > 0);
  return (
    <Frame>
      <p className="text-sm">{t('erasure.done', { at: formatDateTime(erasedAt) })}</p>
      {erasure.waiting.length === 0 ? null : (
        <>
          <WaitBand
            tone="others"
            title={t('erasure.waitTitle')}
            detail={t('erasure.waitDetail')}
            action={
              canWrite && inHand ? (
                <Button
                  ref={leftButton}
                  variant="secondary"
                  onClick={() => {
                    onErase({
                      chosen: undefined,
                      seen: null,
                      left: true,
                      button: leftButton.current,
                    });
                  }}
                >
                  {t('erasure.eraseLeft')}
                </Button>
              ) : undefined
            }
          />
          <ul
            aria-label={t('erasure.waitListLabel')}
            className="flex list-disc flex-col gap-1 ps-6 text-sm"
          >
            {erasure.waiting.map((w) => (
              <li key={`${w.record}:${w.orderId}`}>
                {t.rich('erasure.waitLine', {
                  record: t(`waiting.${w.record}`, { count: w.count }),
                  order: () =>
                    request.waitingOrders.includes(w.orderId) ? (
                      <Link
                        href={orderHref(request.entityId, w.orderId)}
                        className="text-accent-text underline"
                      >
                        {w.orderNo}
                      </Link>
                    ) : (
                      w.orderNo
                    ),
                })}
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className="font-medium">{t('erasure.erasedTitle')}</h3>
      {erased.length > 0 ? (
        <ul className="flex list-disc flex-col gap-1 ps-6 text-sm">
          {erased.map((r) => (
            <li key={r}>
              {t(`erased.${r}`, {
                count: erasure.erased[r] ?? 0,
                shown: formatCount(erasure.erased[r] ?? 0),
              })}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm">{t('erasure.nothingErased')}</p>
      )}
      <h3 className="font-medium">{t('erasure.keptTitle')}</h3>
      <ul className="flex list-disc flex-col gap-1 ps-6 text-sm">
        {erasure.kept.map((k) => (
          <li key={`${k.record}:${k.reason}`}>
            {t('erasure.keptLine', { record: text.kept(k.record), why: text.why(k.reason) })}
          </li>
        ))}
      </ul>
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const t = useTranslations('privacy');
  return (
    <section className="flex flex-col gap-3" aria-labelledby="case-erasure">
      <h2 id="case-erasure" className="text-lg font-semibold">
        {t('erasure.title')}
      </h2>
      {children}
    </section>
  );
}
