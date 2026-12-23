'use client';

import type {
  LineAvailabilityDto,
  QuoteBuilderDto,
  QuoteDto,
  QuoteLineInput,
  QuotePreviewDto,
  QuoteSuggestionDto,
  SubsidyScheme,
} from '@shakti/contracts';
import { Button, Field, Input, Select, toast } from '@shakti/ui';
import { Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { editSuggestion } from '../../actions/agents';
import { createQuote, previewQuote } from '../../actions/quotes';
import { previewLineAvailability } from '../../actions/reservations';
import { QUOTE_MAX_QTY, SUBSIDY_SCHEMES } from '../../screens/contract-values';
import { isOneOf } from '../../screens/customers';
import { formatCount, formatDate, formatRupees } from '../../screens/format';
import { quoteBuilderHref, quoteHref } from '../../screens/quotes';
import { PaperGaps } from '../files/paper-gaps';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { QuoteLinesTable, QuoteTotals } from './quote-tables';
import { SizingSummary } from './sizing-summary';

/** One line as the builder holds it: the chosen item or kit as `item:<id>` or `kit:<id>`. */
interface DraftLine {
  key: number;
  choice: string;
  qty: string;
  worksContract: boolean;
}

/** A quantity the quote takes: above zero, at most three decimals. */
const QUANTITY = /^\d{1,9}(\.\d{1,3})?$/;

/** A line with no item, or no quantity above zero. */
function lineMissing(line: DraftLine): boolean {
  const qty = line.qty.trim();
  return line.choice.split(':')[1] === undefined || !QUANTITY.test(qty) || Number(qty) <= 0;
}

/** A quantity past the most one line takes, which the server refuses too. */
function tooLarge(line: DraftLine): boolean {
  const qty = line.qty.trim();
  return QUANTITY.test(qty) && Number(qty) > QUOTE_MAX_QTY;
}

/** The lines as the commands take them, or undefined while a line is not filled in. */
function linesOf(draft: readonly DraftLine[]): QuoteLineInput[] | undefined {
  const lines: QuoteLineInput[] = [];
  for (const line of draft) {
    const qty = line.qty.trim();
    const [kind, id] = line.choice.split(':');
    if (id === undefined || lineMissing(line) || tooLarge(line)) return undefined;
    lines.push({
      ...(kind === 'kit' ? { kitId: id } : { itemId: id }),
      qty,
      worksContract: line.worksContract,
    });
  }
  return lines.length === 0 ? undefined : lines;
}

/** The builder's lines filled in from a suggestion's, or one empty line. */
function initialLines(suggestion: QuoteSuggestionDto | undefined): DraftLine[] {
  const lines = (suggestion?.lines ?? []).map((line, index) => ({
    key: index + 1,
    choice: line.kitId === undefined ? `item:${line.itemId ?? ''}` : `kit:${line.kitId}`,
    qty: line.qty,
    worksContract: line.worksContract,
  }));
  return lines.length === 0 ? [{ key: 1, choice: '', qty: '1', worksContract: false }] : lines;
}

/**
 * The quote builder (docs/03-roadmap-appendix/phase1.md §7.3): the person picks items or kits from the
 * customer's price list and the quantities; the server works out the quote (`previewQuote`) and
 * makes it (`createQuote`) with the prices of the list and the tax of the engine. No amount is
 * typed or worked out here.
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
}: {
  builder: QuoteBuilderDto;
  /** Told of the quote made, for a screen that stays where it is; the default opens the quote. */
  onCreated?: (quote: QuoteDto) => void;
  /** AG1: the Sizing & Quote agent's suggestion the builder was opened from. */
  suggestion?: QuoteSuggestionDto;
}) {
  const t = useTranslations('quotes.builder');
  const router = useRouter();
  const [lines, setLines] = useState<DraftLine[]>(() => initialLines(suggestion));
  const [scheme, setScheme] = useState<SubsidyScheme>(suggestion?.scheme ?? 'none');
  const approving = suggestion?.autonomy === 'needs_approval';
  // The approval would be refused (`quote_sizing_changed`), so it is not offered.
  const approvable = !approving || !suggestion.sizedAgain;
  const approve = useCommand(editSuggestion);
  const [preview, setPreview] = useState<QuotePreviewDto | undefined>();
  // H2: the worked-out lines' availability, as the reader may see it; none when it cannot be read.
  const [availability, setAvailability] = useState<LineAvailabilityDto | undefined>();
  const stock = useQuery<LineAvailabilityDto>();
  const [incomplete, setIncomplete] = useState(false);
  const work = useQuery<QuotePreviewDto>();
  const make = useCommand(createQuote);
  const ready = builder.tierName !== null && builder.priceListId !== null;

  function change(key: number, patch: Partial<DraftLine>) {
    setPreview(undefined);
    setAvailability(undefined);
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function input() {
    const filled = linesOf(lines);
    setIncomplete(filled === undefined);
    return filled === undefined
      ? undefined
      : {
          entityId: builder.entityId,
          opportunityId: builder.opportunityId,
          scheme,
          lines: filled,
        };
  }

  function workOut() {
    const wanted = input();
    if (wanted === undefined) return;
    work.load(() => previewQuote(wanted), setPreview);
    setAvailability(undefined);
    stock.load(
      () =>
        previewLineAvailability({
          entityId: wanted.entityId,
          lines: wanted.lines.map((line, i) => ({
            position: i + 1,
            ...(line.kitId === undefined ? {} : { kitId: line.kitId }),
            ...(line.itemId === undefined ? {} : { itemId: line.itemId }),
            qty: line.qty,
          })),
        }),
      setAvailability,
    );
  }

  function approveSuggestion() {
    const wanted = input();
    if (wanted === undefined || suggestion === undefined || approve.pending) return;
    approve.run(
      {
        entityId: suggestion.entityId,
        itemId: suggestion.itemId,
        changes: { lines: JSON.stringify(wanted.lines), scheme: wanted.scheme },
      },
      () => {
        toast.success(t('suggestionApproved'));
        router.push('/inbox');
      },
    );
  }

  function makeQuote() {
    if (approving) {
      approveSuggestion();
      return;
    }
    const wanted = input();
    if (wanted === undefined || make.pending) return;
    make.run(wanted, (quote) => {
      toast.success(t('made', { number: quote.quoteNo }));
      if (onCreated === undefined) router.push(quoteHref(quote.entityId, quote.id));
      else onCreated(quote);
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {suggestion === undefined ? null : (
        <div
          role="note"
          className="border-border bg-surface-2 flex flex-col gap-1 rounded-md border p-3 text-sm"
        >
          <p>{approving ? t('suggestionApprove') : t('suggestionFilled')}</p>
          {suggestion.sizedAgain ? (
            <p className="text-danger">{t('suggestionSizedAgain')}</p>
          ) : null}
          {suggestion.liveQuote ? <p>{t('suggestionLiveQuote')}</p> : null}
          {approvable ? null : (
            <>
              <p>{t('suggestionSizedAgainNext')}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button asChild variant="secondary">
                  <Link href="/inbox">{t('backToInbox')}</Link>
                </Button>
                <Button asChild variant="secondary">
                  <Link href={quoteBuilderHref(builder.entityId, builder.opportunityId)}>
                    {t('startNewQuote')}
                  </Link>
                </Button>
              </div>
            </>
          )}
        </div>
      )}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-text-muted text-sm">{t('lead')}</dt>
          <dd className="break-words">{builder.pipelineName}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-text-muted text-sm">{t('tier')}</dt>
          <dd className="break-words">{builder.tierName ?? t('tierNone')}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-text-muted text-sm">{t('sizing')}</dt>
          <dd>
            <SizingSummary sizing={builder.sizing} />
          </dd>
        </div>
      </dl>

      {builder.tierName === null ? (
        <p role="note" className="text-text-muted">
          {t('tierMissing')}
        </p>
      ) : builder.priceListId === null ? (
        <p role="note" className="text-text-muted">
          {t('listMissing')}
        </p>
      ) : builder.choices.length === 0 ? (
        <p role="note" className="text-text-muted">
          {t('noChoices')}
        </p>
      ) : null}

      {ready && builder.choices.length > 0 ? (
        <section aria-labelledby="quote-lines" className="flex flex-col gap-4">
          <h2 id="quote-lines" className="text-h3">
            {t('linesHeading')}
          </h2>
          <div className="max-w-xs">
            <Field id="quote-scheme" label={t('scheme')}>
              <Select
                value={scheme}
                onChange={(e) => {
                  const value = e.currentTarget.value;
                  if (isOneOf(SUBSIDY_SCHEMES, value)) {
                    setPreview(undefined);
                    setScheme(value);
                  }
                }}
              >
                {SUBSIDY_SCHEMES.map((s) => (
                  <option key={s} value={s}>
                    {t(`schemes.${s}`)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <ol className="flex flex-col gap-3">
            {lines.map((line, index) => (
              <li
                key={line.key}
                className="border-border grid grid-cols-1 items-start gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,3fr)_minmax(14rem,1fr)]"
              >
                <Field id={`quote-line-${String(line.key)}-item`} label={t('item')}>
                  <Select
                    value={line.choice}
                    onChange={(e) => {
                      change(line.key, { choice: e.currentTarget.value });
                    }}
                  >
                    <option value="">{t('itemChoose')}</option>
                    {builder.choices.map((c) => (
                      <option key={`${c.kind}:${c.id}`} value={`${c.kind}:${c.id}`}>
                        {t(c.kind === 'kit' ? 'kitOption' : 'itemOption', {
                          name: c.name,
                          sku: c.sku,
                          price: formatRupees(c.price),
                        })}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  id={`quote-line-${String(line.key)}-qty`}
                  label={t('quantity')}
                  actions={
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={t('removeLine', { n: index + 1 })}
                      disabled={lines.length === 1}
                      onClick={() => {
                        setPreview(undefined);
                        setLines((all) => all.filter((l) => l.key !== line.key));
                      }}
                    >
                      <X aria-hidden className="size-4" />
                      {t('remove')}
                    </Button>
                  }
                  error={
                    incomplete && tooLarge(line)
                      ? t('quantityTooLarge', { max: formatCount(QUOTE_MAX_QTY) })
                      : undefined
                  }
                >
                  <Input
                    inputMode="decimal"
                    value={line.qty}
                    maxLength={13}
                    autoComplete="off"
                    onChange={(e) => {
                      change(line.key, { qty: e.currentTarget.value });
                    }}
                  />
                </Field>
                {builder.worksContractOffered ? (
                  <label className="flex items-start gap-2 text-sm sm:col-span-2">
                    <input
                      type="checkbox"
                      className="accent-accent mt-0.5 size-4"
                      checked={line.worksContract}
                      onChange={(e) => {
                        change(line.key, { worksContract: e.currentTarget.checked });
                      }}
                    />
                    <span className="flex flex-col">
                      <span>{t('worksContract')}</span>
                      <span className="text-text-muted text-xs">{t('worksContractHelper')}</span>
                    </span>
                  </label>
                ) : null}
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setPreview(undefined);
                setLines((all) => [
                  ...all,
                  {
                    key: Math.max(...all.map((l) => l.key)) + 1,
                    choice: '',
                    qty: '1',
                    worksContract: false,
                  },
                ]);
              }}
            >
              <Plus aria-hidden className="size-4" />
              {t('addLine')}
            </Button>
            <Button variant="secondary" pending={work.pending} onClick={workOut}>
              {t('workOut')}
            </Button>
          </div>
          {incomplete && lines.some(lineMissing) ? (
            <p role="alert" className="text-danger text-sm">
              {t('linesIncomplete')}
            </p>
          ) : null}
          <FailureMessage failure={work.failure} />
        </section>
      ) : null}

      {preview === undefined ? null : (
        <section aria-labelledby="quote-preview" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="quote-preview" className="text-h3">
              {t('previewHeading')}
            </h2>
            <p className="text-text-muted text-sm">{t('previewNote')}</p>
            <p className="text-text-muted text-sm">
              {t('validUntil', { date: formatDate(preview.validUntil) })}
            </p>
          </div>
          <QuoteLinesTable
            lines={preview.lines}
            caption={t('linesCaption')}
            availability={availability}
          />
          <QuoteTotals totals={preview.totals} supplyKind={preview.supplyKind} />
          <FailureMessage failure={approving ? approve.failure : make.failure} />
          {approvable ? <PaperGaps paper={{ paper: 'quote', entityId: builder.entityId }} /> : null}
          {approvable ? (
            <div className="flex flex-wrap gap-2">
              <Button pending={approving ? approve.pending : make.pending} onClick={makeQuote}>
                {approving ? t('approveLines') : t('createQuote')}
              </Button>
            </div>
          ) : null}
        </section>
      )}
    </div>
  );
}
