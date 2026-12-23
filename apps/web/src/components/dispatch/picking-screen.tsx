'use client';

import { Button, Field, Input, toast } from '@shakti/ui';
import { CloseIcon, DoneIcon, ICON_SIZE } from '@shakti/ui/icons';
import { NumberStepper } from '@shakti/ui/number-stepper';
import { Section } from '@shakti/ui/section';
import { Camera } from 'lucide-react';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { pickDispatch, resolveDispatchScan } from '../../actions/dispatch';
import { dispatchHref, plainQty } from '../../screens/dispatch';
import { ScanSaid, useScannedCodes } from '../../screens/scan/scan-field';
import type { ScanResolution } from '../../screens/scan/scan-state';
import { FailureMessage } from '../screens/failure';
import { settle } from '../screens/settle';
import { useCommand } from '../screens/use-command';
import { Page } from '../shell/page';
import { TaskButton } from './dispatch-tasks';

const CameraDialog = dynamic(() =>
  import('../../screens/scan/scan-field').then((m) => m.CameraDialog),
);

/** A line of the dispatch as it is picked. */
export interface PickLine {
  id: string;
  itemName: string;
  sku: string;
  tracked: boolean;
  qty: string;
  qtyPicked: string;
  /** The bins it is taken from, the first one first. */
  bins: string[];
}

const leftOf = (line: PickLine) => Number(line.qty) - Number(line.qtyPicked);

/** A quantity with the ledger's three decimals. */
const stockQty = (value: number) => value.toFixed(3);

/**
 * The picking screen (docs/03-roadmap-appendix/phase3.md §8.1, question 8 (a)), made for a phone held
 * in one hand: one item at a time with its bin in large letters, then the next. An item tracked by
 * serial takes its serials by the camera, a handheld scanner or typed, each read as Q1's label or as
 * the maker's number (`resolveDispatchScan`); another takes a quantity. Saving moves them into the
 * hub's dispatch bin; only a serial held for the order line is taken, which the pick itself checks.
 * What is scanned and not saved stays on the screen when saving fails, as with no signal.
 */
export function PickingScreen({
  entityId,
  dispatchId,
  customer,
  about,
  lines,
  children,
}: {
  entityId: number;
  dispatchId: string;
  /** Whom the dispatch goes to, for the way back. */
  customer: string;
  /** The dispatch's number and its hub. */
  about: string;
  /** The lines in the order of their bins. */
  lines: PickLine[];
  /** What stands under the lines: leftover stock to use. */
  children?: ReactNode;
}) {
  const t = useTranslations('dispatch.picking');
  const router = useRouter();
  const [chosen, setChosen] = useState<string | undefined>();
  const [scanned, setScanned] = useState<Readonly<Record<string, string[]>>>({});
  const [camera, setCamera] = useState(false);
  const pick = useCommand(pickDispatch);
  const card = useRef<HTMLElement>(null);
  const cameraButton = useRef<HTMLButtonElement>(null);

  const open = lines.filter((line) => leftOf(line) > 0);
  const done = lines.filter((line) => leftOf(line) <= 0);
  const line = open.find((each) => each.id === chosen) ?? open[0];
  const left = line === undefined ? 0 : leftOf(line);
  const codes = (line === undefined ? undefined : scanned[line.id]) ?? [];
  const [taken, setTaken] = useState<{ line: string; qty: number | null } | undefined>();
  const qty = taken !== undefined && taken.line === line?.id ? taken.qty : left;

  // The next item takes the keyboard's place once it stands there, never on arriving.
  const shown = useRef(line?.id);
  useEffect(() => {
    if (shown.current === line?.id) return;
    shown.current = line?.id;
    card.current?.focus();
  }, [line?.id]);

  const setCodes = (next: string[]) => {
    if (line !== undefined) setScanned((all) => ({ ...all, [line.id]: next }));
  };
  const scan = useScannedCodes({
    codes,
    onCodesChange: setCodes,
    expected: left,
    resolve: async (code): Promise<ScanResolution> => {
      if (line === undefined) return { verdict: 'unknown' };
      const answer = await settle(() =>
        resolveDispatchScan({ entityId, dispatchId, lineId: line.id, code }),
      );
      if (!answer.ok) return { verdict: 'unchecked' };
      return answer.data.verdict === 'known'
        ? { verdict: 'known', value: answer.data.value }
        : { verdict: answer.data.verdict };
    },
  });

  const choose = (id: string) => {
    scan.forget();
    setChosen(id);
  };
  const save = () => {
    if (line === undefined) return;
    const what = line.tracked ? { serialNos: codes } : { qty: stockQty(qty ?? 0) };
    pick.run({ entityId, dispatchId, lineId: line.id, ...what }, (answer) => {
      toast.success(t('picked', { qty: plainQty(answer.qtyPicked), item: line.itemName }));
      setCodes([]);
      setTaken(undefined);
      scan.forget();
      router.refresh();
    });
  };

  const back = { href: dispatchHref(dispatchId), label: customer };
  const progress = (
    <div aria-hidden className="bg-surface-3 h-2 overflow-hidden rounded-full">
      <div
        className="bg-accent h-full rounded-full"
        style={{ width: `${String((done.length / Math.max(1, lines.length)) * 100)}%` }}
      />
    </div>
  );
  if (line === undefined) {
    return (
      <Page
        width="form"
        back={back}
        title={t('allPicked')}
        description={about}
        primary={<TaskButton task="ready">{t('markReady')}</TaskButton>}
      >
        {progress}
        <Lines title={t('whatYouPicked')} lines={done} />
        {children}
      </Page>
    );
  }

  const more = line.tracked && codes.length < left;
  const saveWords = open.length > 1 ? t('saveNext') : t('save');
  const saving = {
    pending: pick.pending,
    onClick: save,
    disabled: line.tracked ? codes.length === 0 : (qty ?? 0) <= 0,
  };
  return (
    <Page
      width="form"
      back={back}
      title={t('heading', { number: done.length + 1, count: lines.length })}
      description={about}
      primary={
        more ? (
          <Button
            ref={cameraButton}
            onClick={() => {
              setCamera(true);
            }}
          >
            <Camera aria-hidden />
            {t('scan')}
          </Button>
        ) : (
          <Button {...saving}>
            <DoneIcon aria-hidden />
            {saveWords}
          </Button>
        )
      }
    >
      {progress}
      <section
        ref={card}
        tabIndex={-1}
        aria-label={line.itemName}
        className="border-border flex flex-col gap-4 rounded-xl border p-4"
      >
        <div className="flex items-center gap-4">
          <span className="bg-accent-soft text-accent-text flex min-h-18 min-w-18 shrink-0 flex-col items-center justify-center rounded-lg px-3">
            <span className="text-body-dense">{t('bin')}</span>
            <span className="text-h1">{line.bins[0] ?? t('noBin')}</span>
          </span>
          <div className="flex min-w-0 flex-col">
            <h2 className="text-h3 break-words">{line.itemName}</h2>
            <p className="text-text-muted">{line.sku}</p>
            <p aria-live="polite">
              {t('take', { qty: plainQty(String(left)) })}
              {line.tracked && codes.length > 0 ? (
                <> {t('moreToScan', { count: left - codes.length })}</>
              ) : null}
            </p>
            {line.bins.length > 1 ? (
              <p className="text-text-muted">
                {t('alsoIn', { bins: line.bins.slice(1).join(', ') })}
              </p>
            ) : null}
          </div>
        </div>
        {codes.length === 0 ? null : (
          <ul aria-label={t('scanned')} className="border-border border-t">
            {codes.map((code) => (
              <li
                key={code}
                className="border-border flex items-center gap-2 border-b py-1 last:border-b-0"
              >
                <DoneIcon aria-hidden className={`${ICON_SIZE.inline} text-success shrink-0`} />
                <span className="min-w-0 flex-1 break-all tabular-nums">{code}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('takeOff', { code })}
                  onClick={() => {
                    setCodes(codes.filter((each) => each !== code));
                    scan.forget();
                    card.current?.focus();
                  }}
                >
                  <CloseIcon aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {line.tracked ? (
          <TypedSerial
            key={line.id}
            full={!more}
            take={scan.take}
            said={
              scan.outcome === undefined || scan.outcome.kind === 'empty' ? undefined : (
                <ScanSaid outcome={scan.outcome} />
              )
            }
          />
        ) : (
          <Field id="pick-qty" label={t('qty')}>
            <NumberStepper
              value={qty}
              onValueChange={(next) => {
                setTaken({ line: line.id, qty: next });
              }}
              min={0}
              max={left}
              lessLabel={t('less')}
              moreLabel={t('more')}
            />
          </Field>
        )}
        {more && codes.length > 0 ? (
          <div>
            <Button variant="secondary" {...saving}>
              {t('savePart', { count: codes.length })}
            </Button>
          </div>
        ) : null}
        {pick.failure === undefined ? null : <FailureMessage failure={pick.failure} />}
      </section>
      <Lines
        title={t('next')}
        lines={open.filter((each) => each.id !== line.id)}
        onChoose={choose}
      />
      <Lines title={t('done')} lines={done} />
      {children}
      {camera ? (
        <CameraDialog
          returnFocusTo={() => [cameraButton.current, card.current]}
          onClose={() => {
            setCamera(false);
          }}
          onCode={(code) => {
            void scan.take(code).then((all) => {
              // The last one of the item: what is left is to save them.
              if (all.length >= left) setCamera(false);
            });
          }}
        />
      ) : null}
    </Page>
  );
}

/** The box for a serial number typed or read by a handheld scanner, which presses Enter itself. */
function TypedSerial({
  full,
  take,
  said,
}: {
  /** Every unit is scanned, so the box takes no more. */
  full: boolean;
  take: (code: string) => Promise<unknown>;
  said: ReactNode;
}) {
  const t = useTranslations('dispatch.picking');
  const [typed, setTyped] = useState('');
  const add = (event: SyntheticEvent) => {
    event.preventDefault();
    const code = typed;
    setTyped('');
    void take(code);
  };
  return (
    <form onSubmit={add} className="flex flex-col gap-1.5" noValidate>
      {full ? null : (
        <Field
          id="pick-serial"
          label={t('type')}
          actions={
            <Button type="submit" variant="secondary">
              {t('add')}
            </Button>
          }
        >
          <Input
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="done"
          />
        </Field>
      )}
      <p aria-live="polite">{said}</p>
    </form>
  );
}

/** Items still to come, each of which can be picked first, or items that are picked. */
function Lines({
  title,
  lines,
  onChoose,
}: {
  title: string;
  lines: readonly PickLine[];
  onChoose?: (id: string) => void;
}) {
  const t = useTranslations('dispatch.picking');
  if (lines.length === 0) return null;
  return (
    <Section title={title}>
      <ul className="flex flex-col">
        {lines.map((line) => {
          const words = (
            <>
              <span className="bg-surface-2 min-w-11 shrink-0 rounded-md px-2 py-2 text-center font-semibold">
                <span className="sr-only">{t('bin')} </span>
                {line.bins[0] ?? t('noBin')}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold break-words">{line.itemName}</span>
                <span className="text-text-muted">
                  {onChoose === undefined
                    ? t('pickedQty', { qty: plainQty(line.qtyPicked) })
                    : t('take', { qty: plainQty(String(leftOf(line))) })}
                </span>
              </span>
            </>
          );
          const look = 'flex min-h-14 w-full items-center gap-3 py-2 text-left';
          return (
            <li key={line.id} className="border-border border-b">
              {onChoose === undefined ? (
                <span className={look}>
                  {words}
                  <DoneIcon aria-hidden className={`${ICON_SIZE.inline} text-success shrink-0`} />
                </span>
              ) : (
                <button
                  type="button"
                  className={`${look} hover:bg-surface-2`}
                  onClick={() => {
                    onChoose(line.id);
                  }}
                >
                  {words}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
