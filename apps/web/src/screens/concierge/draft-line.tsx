'use client';

import type { ConciergeDraftDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import { rejectSuggestion } from '../../actions/agents';
import { loadConciergeDraft, recheckConciergeDraft } from '../../actions/concierge';
import { momentValues } from '../../components/date-time';
import { PartFailure } from '../../components/calling/signal';
import { useCommand, useQuery } from '../../components/screens/use-command';

export type Draft = NonNullable<ConciergeDraftDto['draft']>;

/**
 * The reply the WhatsApp Concierge drafted to the customer's newest message
 * (docs/03-roadmap-appendix/phase2.md §7.2, A3), for the person whose Agent Inbox holds it; null
 * without one (in Shadow there never is). The assistant files it some seconds after the customer
 * wrote, so it is read with the chat and each time the chat is read again (`reads`), quietly where
 * nobody asked for that. Nothing reaches the customer before the person decides, and each decision runs as that
 * person through the inbox's own.
 */
export function useDraft({
  entityId,
  threadId,
  reads: { count, quiet },
  off,
}: {
  entityId: number;
  threadId: string;
  /** How often the chat was read, and whether the last time was by itself. */
  reads: { count: number; quiet: boolean };
  /** The person cannot answer the chat, so no draft is asked for. */
  off: boolean;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const { load, failure } = useQuery<ConciergeDraftDto>();
  const read = useCallback(() => {
    if (off) return;
    load(
      () => (quiet ? recheckConciergeDraft : loadConciergeDraft)({ entityId, threadId }),
      (data) => {
        setDraft(data.draft);
      },
    );
  }, [load, entityId, threadId, off, quiet]);
  useEffect(read, [read, count]);
  const drop = useCallback(() => {
    setDraft(null);
  }, []);
  return { draft, drop, failure, read };
}

/** A draft that stands by itself: its words, when they were written, and what can be done. */
function DraftCard({ draft, children }: { draft: Draft; children: ReactNode }) {
  const t = useTranslations('messaging.draft');
  const id = useId();
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="border-border-strong flex min-w-0 flex-col items-start gap-1.5 rounded-xl border p-3.5"
      data-testid="concierge-draft"
    >
      <h3 id={`${id}-heading`} className="font-medium">
        {t('heading')}
      </h3>
      <p className="break-words whitespace-pre-wrap">{draft.body}</p>
      <p className="text-text-muted text-caption">
        {t.rich('drafted', momentValues(draft.createdAt))}
      </p>
      {children}
    </section>
  );
}

/**
 * A draft that can no longer go out, its visit being over or the customer's 24 hours past: why, and
 * the way to set it aside.
 */
export function EndedDraft({
  entityId,
  draft,
  onDiscarded,
}: {
  entityId: number;
  draft: Draft;
  onDiscarded: () => void;
}) {
  const t = useTranslations('messaging.draft');
  const { run, pending, failure } = useCommand(rejectSuggestion, `draft-discard:${draft.itemId}`);
  return (
    <DraftCard draft={draft}>
      <p>{t(draft.visitEnded ? 'visitEnded' : 'windowClosed')}</p>
      <Button
        variant="secondary"
        pending={pending}
        onClick={() => {
          run({ entityId, itemId: draft.itemId }, () => {
            toast.success(t('discarded'));
            onDiscarded();
          });
        }}
      >
        {t('discard')}
      </Button>
      <PartFailure failure={failure} />
    </DraftCard>
  );
}

/**
 * A draft under Suggest: the words and when they were drafted, and the way to the Agent Inbox,
 * where a suggestion is dismissed; no send, edit or discard here, which a suggestion does not take.
 */
export function SuggestedDraft({ draft }: { draft: Draft }) {
  const t = useTranslations('messaging.draft');
  return (
    <DraftCard draft={draft}>
      {draft.visitEnded ? <p>{t('visitEnded')}</p> : null}
      <p className="text-text-muted">{t('suggestHelper')}</p>
      <Link
        href="/inbox"
        className="text-accent-text max-md:min-h-control-phone inline-flex items-center underline-offset-4 hover:underline"
      >
        {t('openInbox')}
      </Link>
    </DraftCard>
  );
}
