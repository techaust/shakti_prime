'use client';

import type { ReturnLineDto } from '@shakti/contracts';
import { Button, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { CheckField, ChoiceError } from '@shakti/ui/checkbox';
import { DoneIcon, GoodToKnowIcon, ICON_SIZE } from '@shakti/ui/icons';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { disposeReturn } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { stockCardHref } from '../../screens/inventory';
import { lineQty, QTY_WORDS, undecided } from '../../screens/returns';
import { SaveFailure } from '../screens/save-failure';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { useReturnActed } from './return-tasks';

const WAYS = ['storage', 'surplus', 'scrapped'] as const;
type Way = (typeof WAYS)[number];

/** An item still to decide. */
export interface OpenItem {
  line: ReturnLineDto;
  /** The bin that holds most of it, or the only one; undefined when the person has to say. */
  usualBin: string | undefined;
  /** The orders of the company that wait for the same item. */
  waits: { orders: number; qty: string } | undefined;
}

/**
 * The items of a customer's return still to decide (docs/03-roadmap-appendix/phase3.md §9.1), one at
 * a time: back on the shelf in its bin, to leftovers, or written off with why, for all of it or a
 * part. Saving opens the next one; another may be taken first. The tip that orders wait for an item
 * says so and sets nothing aside.
 */
export function DecideItems({
  entityId,
  returnId,
  items,
  all,
  bins,
  children,
}: {
  entityId: number;
  returnId: string;
  items: OpenItem[];
  /** How many items the return has, those decided too. */
  all: number;
  /** The hub's bins an item may go back to. */
  bins: { id: string; code: string }[];
  /** What stands under them: what is decided. */
  children?: ReactNode;
}) {
  const t = useTranslations('returns.decide');
  const [chosen, setChosen] = useState<string>();
  const [unsaved, setUnsaved] = useState(false);
  const guard = useLeaveGuard(unsaved);
  const item = items.find((each) => each.line.id === chosen) ?? items[0];
  const box = useRef<HTMLElement>(null);
  // The next item takes the keyboard's place once it stands there, never on arriving.
  const key = item === undefined ? undefined : `${item.line.id}/${String(undecided(item.line))}`;
  const shown = useRef(key);
  useEffect(() => {
    if (shown.current === key) return;
    shown.current = key;
    box.current?.focus();
  }, [key]);
  if (item === undefined) return children;
  const others = items.filter((each) => each !== item);
  return (
    <>
      <section
        ref={box}
        tabIndex={-1}
        aria-label={item.line.itemName}
        className="border-border flex flex-col gap-4 rounded-xl border p-4"
      >
        <DecideForm
          key={key}
          entityId={entityId}
          returnId={returnId}
          item={item}
          place={t('itemOf', { number: all - items.length + 1, count: all })}
          last={others.length === 0}
          bins={bins}
          onUnsaved={setUnsaved}
        />
      </section>
      {others.length === 0 ? null : (
        <section aria-labelledby="still-to-decide" className="flex flex-col gap-2">
          <h2 id="still-to-decide" className="text-h3">
            {t('stillToDecide')}{' '}
            <span className="text-text-muted text-body-dense font-normal">{others.length}</span>
          </h2>
          <ul className="border-border border-t">
            {others.map(({ line }) => (
              <li
                key={line.id}
                className="border-border flex items-center justify-between gap-3 border-b py-2"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold">{line.itemName}</span>
                  <span className="text-text-muted text-body-dense">
                    {t('pieces', { qty: plainQty(String(undecided(line))) })}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('firstOf', { item: line.itemName })}
                  onClick={() => {
                    guard.ask(() => {
                      setUnsaved(false);
                      setChosen(line.id);
                    });
                  }}
                >
                  {t('first')}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {children}
      {guard.question}
    </>
  );
}

function DecideForm({
  entityId,
  returnId,
  item: { line, usualBin, waits },
  place,
  last,
  bins,
  onUnsaved,
}: {
  entityId: number;
  returnId: string;
  item: OpenItem;
  /** "Item 2 of 3". */
  place: string;
  last: boolean;
  bins: { id: string; code: string }[];
  onUnsaved: (unsaved: boolean) => void;
}) {
  const t = useTranslations('returns.decide');
  const router = useRouter();
  const left = String(undecided(line));
  const open = line.serials.filter((s) => s.decision === null).map((s) => s.serialNo);
  const [way, setWay] = useState<Way>('storage');
  const [typed, setTyped] = useState(plainQty(left));
  const [serials, setSerials] = useState(open);
  const [bin, setBin] = useState(usualBin ?? '');
  const [why, setWhy] = useState('');
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const dispose = useCommand(disposeReturn);
  const acted = useReturnActed();
  const qty = lineQty(typed, left);
  const changed = (what: () => void) => {
    what();
    onUnsaved(true);
  };

  const problem = {
    qty:
      line.tracked || qty.kind === 'qty'
        ? undefined
        : t(qty.kind === 'wrong' ? QTY_WORDS[qty.why] : 'noNumber', {
            qty: plainQty(left),
          }),
    serials: line.tracked && serials.length === 0 ? t('noSerial') : undefined,
    bin: way === 'storage' && bin === '' ? t('noBin') : undefined,
    why: way === 'scrapped' && why.trim().length < 3 ? t('noWhy') : undefined,
  };
  const wrong = Object.values(problem).some((each) => each !== undefined);
  // What is left after this one, when it is decided in parts.
  const whole = line.tracked
    ? serials.length === open.length
    : qty.kind === 'qty' && Number(qty.qty) === Number(left);

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (dispose.pending) return;
    setTried(true);
    if (wrong) {
      requestAnimationFrame(() => {
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }
    dispose.run(
      {
        entityId,
        returnId,
        lineId: line.id,
        decision: way,
        ...(line.tracked ? { serialNos: serials } : { qty: qty.kind === 'qty' ? qty.qty : '' }),
        ...(way === 'storage' ? { binId: bin } : {}),
        ...(way === 'scrapped' ? { note: why.trim() } : {}),
      },
      () => {
        onUnsaved(false);
        acted();
        toast.success(last && whole ? t('allDecided') : t('decided', { item: line.itemName }));
        router.refresh();
      },
    );
  };

  return (
    <form ref={form} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col">
        <p className="text-text-muted text-body-dense">{place}</p>
        <h2 className="text-h2 break-words">{line.itemName}</h2>
        <p className="text-text-muted">
          {[
            t('pieces', { qty: plainQty(left) }),
            ...(open.length === 1 ? open : []),
            line.binCode === null ? line.sku : t('inBin', { bin: line.binCode }),
          ].join(', ')}
        </p>
      </div>
      {waits === undefined ? null : (
        <p className="bg-surface-2 flex items-start gap-2 rounded-lg px-3 py-2">
          <GoodToKnowIcon aria-hidden className={`${ICON_SIZE.inline} mt-0.5 shrink-0`} />
          <span>
            {t('waits', { count: waits.orders, qty: plainQty(waits.qty) })}{' '}
            <Link
              href={stockCardHref(entityId, line.itemId)}
              className="text-accent-text hover:underline"
            >
              {t('seeItem')}
            </Link>
          </span>
        </p>
      )}
      <RadioField<Way>
        legend={t('where')}
        name="way"
        value={way}
        onValueChange={(next) => {
          changed(() => {
            setWay(next);
          });
        }}
        options={WAYS.map((value) => ({
          value,
          label: t(`ways.${value}.name`),
          detail: t(`ways.${value}.note`),
        }))}
      />
      {line.tracked ? (
        open.length > 1 ? (
          <fieldset className="flex min-w-0 flex-col gap-1">
            <legend className="text-text-muted font-medium">{t('which')}</legend>
            <div className="grid gap-x-6 sm:grid-cols-2">
              {open.map((serial) => (
                <CheckField
                  key={serial}
                  label={serial}
                  checked={serials.includes(serial)}
                  onChange={(event) => {
                    const on = event.target.checked;
                    changed(() => {
                      setSerials((now) =>
                        on ? [...now, serial] : now.filter((s) => s !== serial),
                      );
                    });
                  }}
                />
              ))}
            </div>
            {tried && problem.serials !== undefined ? (
              <div role="alert">
                <ChoiceError id="decide-serials-error">{problem.serials}</ChoiceError>
              </div>
            ) : (
              <p className="text-text-muted text-body-dense">{t('partNote')}</p>
            )}
          </fieldset>
        ) : null
      ) : (
        <Field
          id="decide-qty"
          className="w-40 max-w-full"
          label={t('qty')}
          error={tried || (qty.kind === 'wrong' && qty.why === 'over') ? problem.qty : undefined}
        >
          <Input
            inputMode="decimal"
            autoComplete="off"
            maxLength={13}
            value={typed}
            onChange={(event) => {
              const next = event.target.value;
              changed(() => {
                setTyped(next);
              });
            }}
          />
        </Field>
      )}
      {!line.tracked && Number(left) > 1 ? (
        <p className="text-text-muted text-body-dense">{t('lessNote', { qty: plainQty(left) })}</p>
      ) : null}
      {way === 'storage' ? (
        <Field
          id="decide-bin"
          className="w-60 max-w-full"
          label={t('bin')}
          helper={usualBin !== undefined && bin === usualBin ? t('usualBin') : undefined}
          error={tried ? problem.bin : undefined}
        >
          <Select
            value={bin}
            onChange={(event) => {
              const next = event.target.value;
              changed(() => {
                setBin(next);
              });
            }}
          >
            {usualBin === undefined ? <option value="">{t('chooseBin')}</option> : null}
            {bins.map((each) => (
              <option key={each.id} value={each.id}>
                {each.code}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {way === 'scrapped' ? (
        <Field id="decide-why" label={t('why')} error={tried ? problem.why : undefined}>
          <Textarea
            rows={2}
            maxLength={300}
            required
            value={why}
            onChange={(event) => {
              const next = event.target.value;
              changed(() => {
                setWhy(next);
              });
            }}
          />
        </Field>
      ) : null}
      <SaveFailure failure={dispose.failure} />
      <div className="flex max-md:[&>*]:flex-1">
        <Button type="submit" pending={dispose.pending}>
          <DoneIcon aria-hidden />
          {!whole ? t('savePart') : last ? t('saveLast') : t('saveNext')}
        </Button>
      </div>
    </form>
  );
}
