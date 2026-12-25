'use client';

import type {
  QuoteBuilderDto,
  QuoteDto,
  QuoteLineInput,
  QuoteSuggestionDto,
  ShownTotal,
  SubsidyScheme,
} from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { RadioField } from '@shakti/ui/radio-field';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { editSuggestion } from '../../actions/agents';
import { createQuote, previewQuote, searchQuoteItems } from '../../actions/quotes';
import { SUBSIDY_SCHEMES } from '../../screens/contract-values';
import { customerHref } from '../../screens/customers';
import { quoteBuilderHref, quoteHref } from '../../screens/quotes';
import { PaperGaps } from '../files/paper-gaps';
import { lineOf, type DraftLine } from '../sales-builder/draft-lines';
import { ListMissing } from '../sales-builder/list-missing';
import { SalesBuilder, type BuilderPage } from '../sales-builder/sales-builder';
import { Day } from '../sales-lists/day';
import { useSayEarlier } from '../sales-builder/use-say-earlier';
import { usePress } from '../screens/use-press';
import { PageLayout } from '../shell/page-layout';
import { SizingSummary } from './sizing-summary';

/**
 * The lines of a suggestion, each with its item or kit as the customer's price list sells it today;
 * one that left the list since keeps its line, with `gone` as its name, and the server says why it
 * cannot be quoted.
 */
function suggestedLines(
  suggestion: QuoteSuggestionDto | undefined,
  choices: QuoteBuilderDto['choices'],
  gone: string,
): DraftLine[] {
  return (suggestion?.lines ?? []).map((line, index) => {
    const kind = line.kitId === undefined ? 'item' : 'kit';
    const id = line.kitId ?? line.itemId ?? '';
    const choice = choices.find((c) => c.kind === kind && c.id === id) ?? {
      kind,
      id,
      sku: '',
      name: gone,
      unit: 'nos' as const,
      price: null,
    };
    return lineOf(index + 1, choice, line.qty, line.worksContract);
  });
}

/**
 * The quote builder of one lead (docs/03-roadmap-appendix/phase1.md §7.3), in the form a dealer's
 * order is made in too (`SalesBuilder`): the items of the customer's price list, the subsidy scheme of
 * the whole quote, and the lead's sizing beside them. The server works out the quote after each
 * change and makes it (`createQuote`).
 *
 * AG1: opened from a suggestion of the Sizing & Quote agent, it starts with the suggested lines and
 * scheme. At Suggest the person makes the quote themselves, as from any other start. Under Needs
 * approval it is the suggestion's suggestion mode: the person changes what they need and approves
 * the suggestion with those lines (`agents.inbox.edit`), which makes the draft from the sizing the
 * agent proposed it from, and counts as edited when anything changed. A suggestion whose lead was
 * sized again since cannot be approved, so it offers no approval: the way back to the Inbox to
 * reject it, and the lead's builder without the suggestion.
 */
export function QuoteBuilder({
  builder,
  onCreated,
  suggestion,
  page,
  setsLists = false,
}: {
  builder: QuoteBuilderDto;
  /** Told of the quote made, for a screen that stays where it is; the default opens the quote. */
  onCreated?: (quote: QuoteDto) => void;
  /** AG1: the Sizing & Quote agent's suggestion the builder was opened from. */
  suggestion?: QuoteSuggestionDto;
  /** The page around it; without one it is a part of another screen, with its button under it. */
  page?: BuilderPage;
  /** The person may choose the customer's price list, or approve one. */
  setsLists?: boolean;
}) {
  const t = useTranslations('quotes.builder');
  const router = useRouter();
  const [scheme, setScheme] = useState<SubsidyScheme>(suggestion?.scheme ?? 'none');
  const [startsWith] = useState(() => suggestedLines(suggestion, builder.choices, t('notSold')));
  const [done, setDone] = useState(false);
  const approving = suggestion?.autonomy === 'needs_approval';
  const { entityId, opportunityId, unsentQuote } = builder;
  const sayEarlier = useSayEarlier('quote');
  /** Opens the quote; one an earlier press made says so, and what differs from the lines pressed. */
  const open = (quote: QuoteDto, earlier: boolean, chosen?: readonly DraftLine[]) => {
    setDone(true);
    if (earlier) sayEarlier({ number: quote.quoteNo, lines: quote.lines }, chosen);
    else toast.success(t('made', { number: quote.quoteNo }));
    if (onCreated === undefined) router.push(quoteHref(quote.entityId, quote.id));
    else onCreated(quote);
  };
  const approved = (_item: unknown, earlier: boolean) => {
    setDone(true);
    toast.success(t(earlier ? 'suggestionApprovedEarlier' : 'suggestionApproved'));
    router.push('/inbox');
  };
  const make = usePress(createQuote, {
    place: `quote:${String(entityId)}:${opportunityId}`,
    onEarlier: (quote) => {
      open(quote, true);
    },
  });
  const approve = usePress(editSuggestion, {
    place: approving ? `suggestion:${suggestion.itemId}` : undefined,
    onEarlier: (item) => {
      approved(item, true);
    },
  });

  // The approval would be refused (`quote_sizing_changed`), so it is not offered.
  const stopped =
    approving && suggestion.sizedAgain ? (
      <SizedAgain entityId={entityId} opportunityId={opportunityId} />
    ) : builder.tierName === null || builder.priceListId === null ? (
      <ListMissing
        what={builder.tierName === null ? 'tier' : 'list'}
        setsLists={setsLists}
        accountId={builder.accountId}
        entityId={entityId}
      />
    ) : undefined;
  if (stopped !== undefined) {
    return page === undefined ? (
      stopped
    ) : (
      <PageLayout {...page} width="detail">
        {stopped}
      </PageLayout>
    );
  }

  const approveSuggestion = (itemId: string, lines: QuoteLineInput[], seen: ShownTotal) => {
    approve.run(
      { entityId, itemId, changes: { lines: JSON.stringify(lines), scheme }, seen },
      approved,
    );
  };

  return (
    <SalesBuilder
      kind="quote"
      entityId={entityId}
      startsWith={startsWith}
      kitsOffered={builder.worksContractOffered}
      page={page}
      done={done}
      search={(q) => searchQuoteItems({ entityId, opportunityId, q })}
      preview={(lines) => previewQuote({ entityId, opportunityId, scheme, lines })}
      alsoOf={scheme}
      make={{
        label: t(approving ? 'approveLines' : 'createQuote'),
        pending: approving ? approve.pending : make.pending,
        run: (lines, seen, chosen) => {
          if (approving) approveSuggestion(suggestion.itemId, lines, seen);
          else {
            make.run({ entityId, opportunityId, scheme, lines, seen }, (quote, earlier) => {
              open(quote, earlier, chosen);
            });
          }
        },
        unsure: approving ? approve.unsure : make.unsure,
        lookAgain: () => {
          if (approving) approve.lookAgain(approved);
          else make.lookAgain(open);
        },
      }}
      failure={approving ? approve.failure : make.failure}
      before={
        <>
          {unsentQuote === null || done ? null : (
            <NoticeBand
              tone="plain"
              title={t('unsentTitle', { number: unsentQuote.quoteNo })}
              detail={t('unsentDetail')}
              action={
                <Button asChild variant="secondary">
                  <Link href={quoteHref(entityId, unsentQuote.id)}>{t('openUnsent')}</Link>
                </Button>
              }
            />
          )}
          {suggestion === undefined ? null : (
            <WaitBand
              tone="you"
              title={t(approving ? 'suggestionApproveTitle' : 'suggestionFilledTitle')}
              detail={
                <>
                  {t(approving ? 'suggestionApprove' : 'suggestionFilled')}
                  {suggestion.sizedAgain ? ` ${t('suggestionSizedAgain')}` : null}
                  {suggestion.liveQuote ? ` ${t('suggestionLiveQuote')}` : null}
                </>
              }
            />
          )}
          <PaperGaps paper={{ paper: 'quote', entityId }} />
        </>
      }
      under={
        <Section title={t('scheme')} note={t('schemeNote')}>
          <RadioField
            legend={t('scheme')}
            legendHidden
            look="chips"
            name="scheme"
            value={scheme}
            onValueChange={setScheme}
            options={SUBSIDY_SCHEMES.map((s) => ({ value: s, label: t(`schemes.${s}`) }))}
          />
        </Section>
      }
      underTotal={(answer) => [
        {
          id: 'validUntil',
          label: t('validUntil'),
          value: <Day at={answer.validUntil} />,
          numeric: true,
        },
      ]}
      aside={
        <>
          <Section
            title={t('sizing')}
            link={<Link href={customerHref(builder.accountId, entityId)}>{t('openLead')}</Link>}
          >
            <SizingSummary sizing={builder.sizing} />
          </Section>
          <p className="text-text-muted text-body-dense">
            {t('pricedFrom', { list: builder.tierName ?? '' })}
          </p>
        </>
      }
    />
  );
}

/** A suggestion that can no longer be approved: why, and the two ways on. */
function SizedAgain({ entityId, opportunityId }: { entityId: number; opportunityId: string }) {
  const t = useTranslations('quotes.builder');
  return (
    <WaitBand
      tone="failed"
      title={t('suggestionSizedAgain')}
      detail={t('suggestionSizedAgainNext')}
      action={
        <>
          <Button asChild variant="secondary">
            <Link href="/inbox">{t('backToInbox')}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href={quoteBuilderHref(entityId, opportunityId)}>{t('startNewQuote')}</Link>
          </Button>
        </>
      }
    />
  );
}
