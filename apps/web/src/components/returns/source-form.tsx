'use client';

import type { ReturnSourceDto } from '@shakti/contracts';
import { Button, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { CheckField, ChoiceError } from '@shakti/ui/checkbox';
import { DoneIcon } from '@shakti/ui/icons';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SyntheticEvent } from 'react';
import { createReturn, logSurplus } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { withQuery } from '../../screens/grown-list';
import { lineQty, returnHref, RETURNS_PATH, sourceLines, stockQty } from '../../screens/returns';
import { ScanField } from '../../screens/scan/scan-field';
import type { ScanResolution } from '../../screens/scan/scan-state';
import { SaveFailure, useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';

/** Up to this many serial numbers stand to be ticked; more are scanned or typed. */
const TICKS = 12;

const FORM = 'return-source';

/** What is filled in of a line. */
interface Filled {
  typed: string;
  serials: string[];
  bin: string | undefined;
}

const EMPTY: Filled = { typed: '', serials: [], bin: undefined };

/**
 * What came back (docs/03-roadmap-appendix/phase3.md §9.1): everything a delivery or a receipt
 * held, so that only what comes back is filled in, a quantity or the serial numbers ticked, scanned
 * or typed. The same form logs what a job did not use, with a note in place of why. A return is
 * made as a draft, and its page then takes the goods in or sends them.
 */
export function SourceForm({
  source,
  purpose,
  back,
}: {
  source: ReturnSourceDto;
  purpose: 'customer' | 'supplier' | 'leftovers';
  back: { href: string; label: string };
}) {
  const t = useTranslations('returns.form');
  const common = useTranslations('common');
  const router = useRouter();
  const log = purpose === 'leftovers';
  const lines = sourceLines(source, log);
  const [filled, setFilled] = useState<Readonly<Record<string, Filled>>>({});
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const create = useCommand(createReturn);
  const surplus = useCommand(logSurplus);
  const saving = log ? surplus : create;
  const { fieldError, formFailure } = useFieldFailure(saving.failure, ['reason', 'note']);

  const of = (id: string) => filled[id] ?? EMPTY;
  const fill = (id: string, change: Partial<Filled>) => {
    setFilled((all) => ({ ...all, [id]: { ...(all[id] ?? EMPTY), ...change } }));
  };
  const read = lines.map((line) => {
    const { typed, serials, bin } = of(line.id);
    const qty = line.tracked
      ? serials.length === 0
        ? ({ kind: 'none' } as const)
        : ({ kind: 'qty', qty: stockQty(serials.length) } as const)
      : lineQty(typed, line.available);
    return { line, serials, bin, qty };
  });
  const given = read.filter(({ qty }) => qty.kind === 'qty');
  const wrong = read.some(({ qty }) => qty.kind === 'wrong');
  const nothing = given.length === 0 && !wrong;
  const noReason = !log && reason.trim().length < 3;
  const changes =
    read.filter(({ qty }) => qty.kind !== 'none').length + (reason.trim() === '' ? 0 : 1);
  const guard = useLeaveGuard(changes > 0 && !saving.pending);

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving.pending) return;
    setTried(true);
    if (nothing || wrong || noReason) {
      // Once the sentences stand there, the keyboard goes to the first box that is wrong.
      requestAnimationFrame(() => {
        const boxes = form.current;
        const first =
          boxes?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
          boxes?.querySelector<HTMLElement>('input');
        first?.focus();
      });
      return;
    }
    if (log) {
      const note = reason.trim();
      surplus.run(
        {
          entityId: source.entityId,
          source: 'dispatch',
          dispatchId: source.sourceId,
          lines: given.map(({ line, serials, qty }) => ({
            itemId: line.id,
            ...(line.tracked ? { serialNos: serials } : { qty: qty.kind === 'qty' ? qty.qty : '' }),
          })),
          ...(note === '' ? {} : { note }),
        },
        () => {
          toast.success(t('logged', { count: given.length }));
          router.push(
            withQuery(RETURNS_PATH, {
              company: String(source.entityId),
              view: 'leftovers',
            }) as Route,
          );
        },
      );
      return;
    }
    create.run(
      {
        entityId: source.entityId,
        ...(purpose === 'customer'
          ? { kind: 'customer', dispatchId: source.sourceId }
          : { kind: 'supplier', goodsReceiptId: source.sourceId }),
        reason: reason.trim(),
        lines: given.map(({ line, serials, bin, qty }) => {
          const from = bin ?? line.binId;
          return {
            sourceLineId: line.id,
            ...(line.tracked
              ? { serialNos: serials }
              : {
                  qty: qty.kind === 'qty' ? qty.qty : '',
                  ...(purpose === 'supplier' && from !== null ? { binId: from } : {}),
                }),
          };
        }),
      },
      (answer) => {
        toast.success(t(`recorded.${purpose}`));
        router.push(returnHref(answer.returnId));
      },
    );
  };

  const boxOf = ({ line, serials, bin, qty }: (typeof read)[number]) => {
    const most = plainQty(line.available);
    if (Number(line.available) <= 0 || (line.tracked && line.serials.length === 0)) {
      return <p className="text-text-muted">{t(`allBack.${purpose}`)}</p>;
    }
    if (line.tracked && line.serials.length <= TICKS) {
      return (
        <div
          role="group"
          aria-label={t(`which.${purpose}`, { item: line.itemName })}
          className="grid gap-x-6 sm:grid-cols-2"
        >
          {line.serials.map((serial) => (
            <CheckField
              key={serial}
              label={serial}
              checked={serials.includes(serial)}
              onChange={(event) => {
                const on = event.target.checked;
                fill(line.id, {
                  serials: on ? [...serials, serial] : serials.filter((s) => s !== serial),
                });
              }}
            />
          ))}
        </div>
      );
    }
    if (line.tracked) {
      return (
        <ScanField
          id={`${FORM}-scan-${line.id}`}
          label={t('serials')}
          helper={t('serialsNote', { count: line.serials.length })}
          codes={serials}
          onCodesChange={(next) => {
            fill(line.id, { serials: next });
          }}
          resolve={(code): ScanResolution => {
            const found = line.serials.find((s) => s.toLowerCase() === code.trim().toLowerCase());
            return found === undefined
              ? { verdict: 'unknown' }
              : { verdict: 'known', value: found };
          }}
          expected={line.serials.length}
        />
      );
    }
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-3">
        <Field
          id={`${FORM}-qty-${line.id}`}
          className="w-40 max-w-full"
          label={
            <>
              {t(`qty.${purpose}`)}
              <span className="sr-only"> {t('ofItem', { item: line.itemName })}</span>
            </>
          }
          helper={t('most', { qty: most })}
          error={
            qty.kind === 'wrong' && (tried || qty.why === 'over')
              ? t(qty.why === 'over' ? 'over' : 'noNumber', { qty: most })
              : undefined
          }
        >
          <Input
            inputMode="decimal"
            autoComplete="off"
            maxLength={13}
            value={of(line.id).typed}
            onChange={(event) => {
              fill(line.id, { typed: event.target.value });
            }}
          />
        </Field>
        {purpose === 'supplier' && source.bins.length > 0 ? (
          <Field
            id={`${FORM}-bin-${line.id}`}
            className="w-40 max-w-full"
            label={
              <>
                {t('fromBin')}
                <span className="sr-only"> {t('ofItem', { item: line.itemName })}</span>
              </>
            }
          >
            <Select
              value={bin ?? line.binId ?? source.bins[0]?.id ?? ''}
              onChange={(event) => {
                fill(line.id, { bin: event.target.value });
              }}
            >
              {source.bins.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.code}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
      </div>
    );
  };

  return (
    <FormPage
      title={
        source.party === null
          ? t(`heading.${purpose}`, { number: source.sourceNo })
          : t(`headingOf.${purpose}`, { party: source.party })
      }
      description={t(`about.${purpose}`, { number: source.sourceNo, hub: source.hubName })}
      back={back}
      changes={changes}
      cancel={
        <Button
          variant="secondary"
          onClick={() => {
            guard.ask(() => {
              router.push(
                withQuery(RETURNS_PATH, { view: log ? 'leftovers' : undefined }) as Route,
              );
            });
          }}
        >
          {common('cancel')}
        </Button>
      }
      save={
        <Button type="submit" form={FORM} pending={saving.pending}>
          <DoneIcon aria-hidden />
          {log ? t('logSubmit') : t('submit')}
        </Button>
      }
    >
      <form ref={form} id={FORM} onSubmit={submit} className="flex flex-col gap-5" noValidate>
        <fieldset
          aria-describedby={`${FORM}-note`}
          className="border-border min-w-0 rounded-xl border px-4 pb-1"
        >
          <legend className="text-h3 px-1">{t(`what.${purpose}`)}</legend>
          {read.map((each) => (
            <div
              key={each.line.id}
              className="border-border flex flex-col gap-2 border-b py-3 last:border-b-0"
            >
              <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-semibold">{each.line.itemName}</span>
                <span className="text-text-muted text-body-dense">{each.line.sku}</span>
              </p>
              {boxOf(each)}
            </div>
          ))}
        </fieldset>
        <p id={`${FORM}-note`} className="text-text-muted text-body-dense">
          {t(`leave.${purpose}`)}
        </p>
        {tried && nothing ? (
          <div role="alert">
            <ChoiceError id={`${FORM}-nothing`}>{t(`nothing.${purpose}`)}</ChoiceError>
          </div>
        ) : null}
        <Field
          id={`${FORM}-reason`}
          label={log ? t('note') : t(`why.${purpose}`)}
          error={
            fieldError(log ? 'note' : 'reason') ?? (tried && noReason ? t('whyMissing') : undefined)
          }
        >
          <Textarea
            rows={2}
            maxLength={300}
            required={!log}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
        </Field>
        <SaveFailure failure={formFailure} />
      </form>
      {guard.question}
    </FormPage>
  );
}
