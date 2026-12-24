'use client';

import type { PrivacyItemsDto, PrivacyRequestDto, PrivacySeen } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useRef, type ReactNode } from 'react';
import { formatDateTime } from '../../screens/format';
import type { Chosen } from './erasure-choices';

// Only an erasure in hand asks about records: every other case is read without this part.
const ErasureChoices = dynamic(() => import('./erasure-choices').then((m) => m.ErasureChoices));

/** What the last question before an erasure says of the choices made; none when none was asked. */
export interface EraseQuestion {
  chosen: Chosen | undefined;
  /** What the case told before the erasure; none for what waited for an order. */
  page: PrivacyItemsDto | null;
  /** What the page showed, which the command compares with what is so when it erases. */
  seen: PrivacySeen | null;
  /** Erasing what waited for an order, after the rest was erased. */
  left: boolean;
  button: HTMLButtonElement | null;
}

/**
 * An erasure case's own part of its page (DP1, fu-erase-own): the records to choose about on a
 * customer several people share, the erasure, and what an open order holds back,
 * around what the case only tells.
 */
export function ErasureSection({
  request,
  before,
  told,
  companies,
  canWrite,
  onErase,
}: {
  request: PrivacyRequestDto;
  /** Undefined when it could not be read: nothing is erased unseen. */
  before: PrivacyItemsDto | undefined;
  /** What the case only tells, drawn on the server: `ErasureBefore` or `ErasureAfter`. */
  told: ReactNode;
  companies: Readonly<Record<number, string>>;
  canWrite: boolean;
  onErase: (question: EraseQuestion) => void;
}) {
  const t = useTranslations('privacy');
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
              <>
                {told}
                <ErasureChoices
                  requestId={request.id}
                  entityId={request.entityId}
                  items={before.items}
                  companies={companies}
                  onErase={(chosen, choices, button) => {
                    onErase({
                      chosen: before.items.length === 0 ? undefined : chosen,
                      page: before,
                      seen: { version: before.version, choices },
                      left: false,
                      button,
                    });
                  }}
                />
              </>
            )}
            {canWrite && inHand ? (
              <p className="text-text-muted text-sm">{t('erasure.answerAfter')}</p>
            ) : null}
          </>
        )}
      </Frame>
    );
  }

  return (
    <Frame settled={`${erasedAt}:${String(erasure.waiting.length)}`}>
      <p className="text-sm">{t('erasure.done', { at: formatDateTime(erasedAt) })}</p>
      {erasure.waiting.length === 0 ? null : (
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
                    page: null,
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
      )}
      {told}
    </Frame>
  );
}

/** The section and its heading, which takes the focus once an erasure has changed what is under it. */
function Frame({ settled = '', children }: { settled?: string; children: ReactNode }) {
  const t = useTranslations('privacy');
  const heading = useRef<HTMLHeadingElement>(null);
  const was = useRef(settled);
  useEffect(() => {
    if (was.current === settled) return;
    was.current = settled;
    // The button that asked has gone with the old page; a person already elsewhere stays there.
    if (document.activeElement === document.body) heading.current?.focus();
  }, [settled]);
  return (
    <section className="flex flex-col gap-3" aria-labelledby="case-erasure">
      <h2
        id="case-erasure"
        ref={heading}
        tabIndex={-1}
        className="text-lg font-semibold outline-none"
      >
        {t('erasure.title')}
      </h2>
      {children}
    </section>
  );
}
