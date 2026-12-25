'use client';

import type {
  LineAvailabilityDto,
  PricedSearchDto,
  QuoteChoiceDto,
  QuoteLineDto,
  QuoteTotalsDto,
  ShownTotal,
  SupplyKind,
} from '@shakti/contracts';
import { Button, Field, type CardField } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { SuggestBox } from '@shakti/ui/suggest-box';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { ActionResult } from '../../actions/result';
import { previewLineAvailability } from '../../actions/reservations';
import { PRICED_SEARCH_LIMIT } from '../../screens/contract-values';
import { formatRupees } from '../../screens/format';
import { useRefusal } from '../sales-lists/use-refusal';
import { FailureMessage } from '../screens/failure';
import { mayBeSaved, settle } from '../screens/settle';
import { useAsRead } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import {
  added,
  afterRemoving,
  complete,
  inputOf,
  linesKey,
  problemOf,
  type DraftLine,
} from './draft-lines';
import { LineEditor, LineHeadings, quantityId } from './line-editor';
import { ShortTotal, SpokenTotal } from './short-total';
import { SalesTotals } from './totals';
import { runningTotal, type RunningTotal } from './running-total';

/** What the server answers for the lines: the document it would make of them now. */
interface Preview {
  lines: readonly QuoteLineDto[];
  totals: QuoteTotalsDto;
  supplyKind: SupplyKind;
}

/** The page around the form, when the form is a page and not a part of one. */
export interface BuilderPage {
  title: ReactNode;
  description?: ReactNode;
  back: PageBack;
}

export interface SalesBuilderProps<P extends Preview> {
  kind: 'quote' | 'order';
  entityId: number;
  /** Filled in from a suggestion; none for a new form. */
  startsWith: readonly DraftLine[];
  /** Kits and work sold as one job have a tax rule for this kind of work (PRICE-4). */
  kitsOffered: boolean;
  /** Finds the priced items, and the kits where they are offered. */
  search: (words: string) => Promise<ActionResult<PricedSearchDto>>;
  /** Works the lines out as the document would be made of them now. */
  preview: (lines: ReturnType<typeof inputOf>[]) => Promise<ActionResult<P>>;
  /** What else the total depends on, such as the subsidy scheme. */
  alsoOf?: string;
  /**
   * The button that makes the document, of the total the page shows. While nobody knows whether the
   * last press made it (`unsure`, `usePress()`), the page offers `lookAgain` in its place.
   */
  make: {
    label: string;
    pending: boolean;
    /** `chosen`: the lines with their names, for what an earlier press made in place of this one. */
    run: (
      lines: ReturnType<typeof inputOf>[],
      seen: ShownTotal,
      chosen: readonly DraftLine[],
    ) => void;
    unsure: boolean;
    lookAgain: () => void;
  };
  /** Why the document was not made. */
  failure: CommandFailure | undefined;
  /** The document is made, so nothing is lost by leaving. */
  done: boolean;
  /** Over the lines: what the person should know first. */
  before?: ReactNode;
  /** Over the lines, from what the server last answered: that the order would be held. */
  warning?: (answer: P | undefined) => ReactNode;
  /** Under the lines: the scheme of a quote. */
  under?: ReactNode;
  /** In the box with the total, under it: until when it holds. */
  underTotal?: (answer: P) => readonly CardField[];
  /** In a box of its own under the total: a dealer's credit. */
  besideTotal?: (answer: P | undefined, old: boolean) => ReactNode;
  /** At the side, under the boxes. */
  aside?: ReactNode;
  page?: BuilderPage | undefined;
}

/** The lines as the hook asked about them, with the answer. */
interface Worked<P> {
  keys: readonly number[];
  preview: P;
}

/** The running total of the lines, asked of the server a moment after each change. */
function useRunningTotal<P>(
  lines: readonly DraftLine[],
  alsoOf: string,
  preview: (lines: ReturnType<typeof inputOf>[]) => Promise<ActionResult<P>>,
) {
  const [total, setTotal] = useState<RunningTotal<Worked<P>>>({
    answer: undefined,
    working: false,
    failure: undefined,
  });
  const [asker] = useState(() => runningTotal<Worked<P>>(setTotal));
  const filled = complete(lines);
  const of = filled.length === 0 ? undefined : `${alsoOf} ${linesKey(filled)}`;
  useEffect(() => {
    asker.start();
    return asker.stop;
  }, [asker]);
  useEffect(() => {
    asker.changed(of, async () => {
      const result = await settle(() => preview(filled.map(inputOf)));
      return result.ok
        ? { ok: true, data: { keys: filled.map((line) => line.key), preview: result.data } }
        : result;
    });
  });
  return { ...total, again: asker.again };
}

type LineStock = LineAvailabilityDto['lines'][number];

/**
 * The stock of each line by its key, asked for after each total, as the reader may see it; the last
 * answer stays while the next is on its way, and a line that cannot be read shows none.
 */
function useStock(entityId: number, answer: RunningTotal<Worked<Preview>>['answer']) {
  const [stock, setStock] = useState<ReadonlyMap<number, LineStock>>(new Map());
  useEffect(() => {
    if (answer === undefined) return;
    let current = true;
    const { keys, preview } = answer.value;
    void settle(() =>
      previewLineAvailability({
        entityId,
        lines: preview.lines.map((line) => ({
          position: line.position,
          ...(line.kitId === null ? {} : { kitId: line.kitId }),
          ...(line.itemId === null ? {} : { itemId: line.itemId }),
          qty: line.qty,
        })),
      }),
    ).then((result) => {
      if (!current || !result.ok) return;
      const at = new Map(preview.lines.map((line, i) => [line.position, keys[i]]));
      setStock(
        new Map(
          result.data.lines.flatMap((line) => {
            const key = at.get(line.position);
            return key === undefined ? [] : [[key, line] as const];
          }),
        ),
      );
    });
    return () => {
      current = false;
    };
  }, [entityId, answer]);
  return stock;
}

/**
 * The one form that makes a quote or a dealer's order (docs/03-roadmap-appendix/phase1.md §7.3 and
 * §8.3): the person finds items of the customer's price list by name or code and says how many; the
 * server works out the total after each change by the very code that makes the document, and the last
 * total stays while it works. No amount is typed or added up here. As a page (`page`) its header
 * holds the total and the one main button, and on a phone the bar at the foot does.
 */
export function SalesBuilder<P extends Preview>({
  kind,
  entityId,
  startsWith,
  kitsOffered,
  search,
  preview,
  alsoOf = '',
  make,
  failure,
  done,
  before,
  warning,
  under,
  underTotal,
  besideTotal,
  aside,
  page,
}: SalesBuilderProps<P>) {
  const t = useTranslations('salesBuilder');
  const common = useTranslations('common');
  const router = useRouter();
  const form = useId();
  const [lines, setLines] = useState<readonly DraftLine[]>(startsWith);
  const [words, setWords] = useState('');
  const [checked, setChecked] = useState(false);
  // The line whose quantity, or the search box, takes the keyboard once it is drawn.
  const [goTo, setGoTo] = useState<{ key: number | undefined } | undefined>();
  // The last search found more than it shows.
  const [more, setMore] = useState(false);
  // What the last press that was sent was of.
  const [pressed, setPressed] = useState<{ of: string } & ShownTotal>();
  // The last press of lines that had no total to read yet: of which lines, until one is sent, and
  // after which refusal, which it takes the place of. `times` tells one such press from the next.
  const [early, setEarly] = useState<{
    of: string | undefined;
    after: number | undefined;
    times: number;
  }>({ of: undefined, after: undefined, times: 0 });
  const total = useRunningTotal(lines, alsoOf, preview);
  const stock = useStock(entityId, total.answer);
  // What else the form began with: a scheme alone is a change that would be lost too.
  const [startsAlso] = useState(alsoOf);
  const guard = useLeaveGuard(
    !done && (linesKey(lines) !== linesKey(startsWith) || alsoOf !== startsAlso),
    {
      words: make.unsure
        ? {
            title: t('leaveUnsure.title'),
            body: t(`leaveUnsure.${kind}`),
            stay: t('leaveUnsure.stay'),
          }
        : undefined,
    },
  );
  const searchId = `${form}-search`;

  useEffect(() => {
    if (goTo === undefined) return;
    const box = document.getElementById(
      goTo.key === undefined ? searchId : quantityId(form, goTo.key),
    );
    box?.focus();
    if (goTo.key !== undefined && box instanceof HTMLInputElement) box.select();
  }, [goTo, form, searchId]);

  const answer = total.answer?.value;
  const old = total.working || total.failure !== undefined;
  const filled = complete(lines);
  const unfilled = lines.length - filled.length;
  const of = `${alsoOf} ${linesKey(lines)}`;
  // The total of the lines as they stand, which is what a press agrees to.
  const current =
    !old && unfilled === 0 && answer !== undefined ? answer.preview.totals.grandTotal : undefined;
  // After a refusal the notice stands beside the new total for as long as the lines are the same.
  const refusedOf = failure?.asRead !== undefined && pressed?.of === of ? pressed : undefined;
  const { seen, changed, otherFailure } = useAsRead<ShownTotal>(
    { grandTotal: refusedOf?.grandTotal ?? current ?? '' },
    failure,
    { grandTotal: { label: t('withGst'), show: formatRupees } },
  );
  // The document is being made, or may be made already: its lines stay as they were pressed.
  const held = make.pending || make.unsure || done;

  // Whatever refused it, the page's own prices and total are read again; not while nobody knows
  // whether it was made, when the total that was pressed stays as it is.
  const { again } = total;
  const attempt = make.unsure ? undefined : failure?.attempt;
  useEffect(() => {
    if (attempt !== undefined) again();
  }, [attempt, again]);

  function add(choice: QuoteChoiceDto) {
    const next = added(lines, choice);
    setLines(next.lines);
    setWords('');
    setMore(false);
    setGoTo({ key: next.key });
  }

  function makeIt() {
    setChecked(true);
    const wrong = lines.find((line) => problemOf(line) !== undefined);
    if (lines.length === 0 || wrong !== undefined) {
      setGoTo({ key: wrong?.key });
      return;
    }
    if (make.pending || total.working) return;
    if (current === undefined) {
      setEarly({ of, after: failure?.attempt, times: early.times + 1 });
      return;
    }
    setEarly({ ...early, of: undefined });
    setPressed({ of, ...seen });
    make.run(lines.map(inputOf), seen, lines);
  }

  const button = make.unsure ? (
    <Button pending={make.pending} onClick={make.lookAgain}>
      {t('lookAgain')}
    </Button>
  ) : (
    // While the total is worked out there is nothing yet to agree to.
    <Button
      pending={make.pending}
      aria-disabled={total.working ? true : undefined}
      onClick={makeIt}
    >
      {make.label}
    </Button>
  );
  const amount = answer === undefined ? undefined : formatRupees(answer.preview.totals.grandTotal);
  // What the total is of, when it is not of the lines as they stand.
  const about = total.working
    ? t('workingOut')
    : unfilled > 0 && filled.length > 0
      ? t('totalOf', { lines: filled.length, unfilled })
      : undefined;

  const body = (
    <>
      {before}
      {warning?.(answer?.preview)}
      {/* Beside each other only where both have room for their words, however large those are. */}
      <div className="@container min-w-0">
        <div className="grid min-w-0 gap-6 @[44rem]:grid-cols-[minmax(0,1fr)_19rem]">
          <div
            className="@container flex min-w-0 flex-col gap-7"
            inert={held}
            aria-busy={make.pending}
          >
            <Section title={t('items')}>
              {lines.length === 0 ? null : (
                <div>
                  <LineHeadings />
                  <ul aria-label={t('items')}>
                    {lines.map((line) => {
                      const at = answer?.keys.indexOf(line.key) ?? -1;
                      const worked = at < 0 ? undefined : answer?.preview.lines[at];
                      return (
                        <LineEditor
                          key={line.key}
                          form={form}
                          line={line}
                          worksContractOffered={kitsOffered}
                          checked={checked}
                          answer={worked}
                          stock={stock.get(line.key)}
                          old={old}
                          onChange={(change) => {
                            setLines((all) =>
                              all.map((l) => (l.key === line.key ? { ...l, ...change } : l)),
                            );
                          }}
                          onRemove={() => {
                            setLines(lines.filter((l) => l.key !== line.key));
                            setGoTo({ key: afterRemoving(lines, line.key) });
                          }}
                        />
                      );
                    })}
                  </ul>
                </div>
              )}
              <Field
                id={searchId}
                label={
                  <span className="sr-only">{t(kitsOffered ? 'searchAny' : 'searchItems')}</span>
                }
                helper={
                  more
                    ? t('search.foundMore', { count: PRICED_SEARCH_LIMIT })
                    : kitsOffered
                      ? t('searchHelper')
                      : t(`noKits.${kind}`)
                }
                error={checked && lines.length === 0 ? t('addFirst') : undefined}
                className="max-w-form"
              >
                <SuggestBox
                  text={words}
                  onTextChange={(typed) => {
                    setWords(typed);
                    setMore(false);
                  }}
                  placeholder={t(kitsOffered ? 'searchAny' : 'searchItems')}
                  maxLength={80}
                  itemKey={(choice) => `${choice.kind}:${choice.id}`}
                  find={async (typed) => {
                    const found = await search(typed);
                    // The box tells a search that did not work from one that found nothing.
                    if (!found.ok) throw new Error(found.error);
                    setMore(found.data.more);
                    return found.data.choices;
                  }}
                  item={(choice) => (
                    <span className="flex items-baseline justify-between gap-4">
                      <span className="min-w-0">
                        <span className="block font-medium break-words">{choice.name}</span>
                        <span className="text-text-muted text-body-dense block break-words">
                          {choice.kind === 'kit' ? t('kitCode', { code: choice.sku }) : choice.sku}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums">{formatRupees(choice.price)}</span>
                    </span>
                  )}
                  onChoose={add}
                  words={{
                    list: t(kitsOffered ? 'search.listAny' : 'search.listItems'),
                    waiting: t('search.waiting'),
                    nothing: t('search.nothing'),
                    failed: t('search.failed'),
                    again: t('search.again'),
                    found: (count) => t(more ? 'search.foundMore' : 'search.found', { count }),
                  }}
                />
              </Field>
            </Section>
            {under}
          </div>
          <aside className="flex min-w-0 flex-col gap-6" aria-label={t(`total.${kind}`)}>
            <div className="border-border flex flex-col gap-3 rounded-xl border p-4">
              {answer === undefined ? (
                // A refusal says by itself why there is no total.
                total.failure !== undefined ? null : (
                  <p className="text-text-muted">
                    {t(
                      total.working ? 'workingOut' : lines.length === 0 ? 'noTotal' : 'noQuantity',
                    )}
                  </p>
                )
              ) : (
                <>
                  <div className={old ? 'text-text-muted' : undefined}>
                    <SalesTotals
                      totals={answer.preview.totals}
                      supplyKind={answer.preview.supplyKind}
                      more={underTotal?.(answer.preview) ?? []}
                    />
                  </div>
                  {about === undefined ? null : (
                    <p className="text-text-muted text-body-dense">{about}</p>
                  )}
                </>
              )}
              {total.failure === undefined ? null : (
                <div className="flex flex-col items-start gap-2">
                  <FailureMessage failure={{ ...total.failure, attempt: 1 }} />
                  {answer === undefined ? null : (
                    <p className="text-text-muted text-body-dense">{t('totalBefore')}</p>
                  )}
                  {/* The same lines would be refused again: only a lost answer is asked for anew. */}
                  {mayBeSaved(total.failure) ? (
                    <Button variant="secondary" size="sm" onClick={total.again}>
                      {t('search.again')}
                    </Button>
                  ) : null}
                </div>
              )}
              {besideTotal?.(answer?.preview, old)}
            </div>
            {aside}
          </aside>
        </div>
      </div>
      <SpokenTotal amount={amount} old={old} />
      {guard.question}
    </>
  );

  const failed =
    early.of === of && current === undefined ? (
      <InSight key="early" press={early.times}>
        {total.failure !== undefined && !mayBeSaved(total.failure) ? (
          // These lines will never have a total: the document is refused for the same reason.
          <MakeFailed kind={kind} failure={{ ...total.failure, attempt: 1 }} />
        ) : (
          <NoticeBand tone="failed" title={t('readTotal')} detail={t('readTotalNext')} />
        )}
      </InSight>
    ) : changed !== undefined ? (
      <ChangedFacts {...changed} />
    ) : otherFailure !== undefined && otherFailure.attempt !== early.after ? (
      <InSight key="refused" press={otherFailure.attempt}>
        <MakeFailed kind={kind} failure={otherFailure} />
      </InSight>
    ) : null;
  if (page === undefined) {
    return (
      <div className="flex min-w-0 flex-col gap-5">
        {body}
        {failed}
        <div className="flex flex-wrap items-center gap-2">{button}</div>
      </div>
    );
  }
  return (
    <FormPage
      {...page}
      width="detail"
      changes={0}
      cancel={
        <div className="flex items-center gap-4">
          <ShortTotal amount={amount} old={old} working={total.working} />
          <Button
            variant="secondary"
            className="max-md:hidden"
            onClick={() => {
              guard.ask(() => {
                router.push(page.back.href);
              });
            }}
          >
            {common('cancel')}
          </Button>
        </div>
      }
      // It stands over the lines, with the way on beside it, and each press brings it into sight.
      failure={null}
      save={button}
    >
      {failed}
      {body}
    </FormPage>
  );
}

/**
 * What a press could not do, brought into sight by each press: the button stands at the top or the
 * foot of the screen, however far from the start of the lines the person is.
 */
function InSight({ press, children }: { press: number; children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    place.current?.scrollIntoView({ block: 'nearest' });
    // The browser shows a band taller than a phone's screen from its end: it begins at its title.
    place.current?.querySelector('p')?.scrollIntoView({ block: 'nearest' });
  }, [press]);
  return <div ref={place}>{children}</div>;
}

/**
 * The document was not made, and why, or nobody knows yet whether it was: over the lines, where the
 * person pressed.
 */
function MakeFailed({ kind, failure }: { kind: 'quote' | 'order'; failure: CommandFailure }) {
  const t = useTranslations('salesBuilder');
  const refusal = useRefusal(failure);
  const unsure = failure.error === 'answer_unknown';
  return (
    <NoticeBand
      key={failure.attempt}
      tone="failed"
      title={t(`${unsure ? 'unsure' : 'notMade'}.${kind}`)}
      detail={unsure ? t('unsureNext') : refusal}
    />
  );
}
