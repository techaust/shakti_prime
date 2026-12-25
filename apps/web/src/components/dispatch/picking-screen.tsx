'use client';

import { Button, Field, toast } from '@shakti/ui';
import { DoneIcon, PhotoIcon } from '@shakti/ui/icons';
import { NumberStepper } from '@shakti/ui/number-stepper';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { pickDispatch, resolveDispatchScan } from '../../actions/dispatch';
import { dispatchHref, pickProblem, plainQty, stockQty } from '../../screens/dispatch';
import { partOfPiece } from '../../screens/whole-pieces';
import { CameraDialog, ScanSaid, useScannedCodes } from '../../screens/scan/scan-field';
import { isRepeat, type ScanResolution } from '../../screens/scan/scan-state';
import { useScannerKeys } from '../../screens/scan/use-scanner-keys';
import { WorkCard, WorkLines, WorkProgress, type WorkLine } from '../inventory/bin-work';
import { SerialEntry } from '../inventory/serial-entry';
import { useSerialFailure } from '../inventory/use-serial-failure';
import { SaveFailure } from '../screens/save-failure';
import { settle } from '../screens/settle';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { Page } from '../shell/page';
import { TaskButton } from './dispatch-tasks';

/** A line of the dispatch as it is picked. */
export interface PickLine {
  id: string;
  itemName: string;
  sku: string;
  /** What it is counted in: `nos`, `metre`. */
  unit: string;
  tracked: boolean;
  qty: string;
  qtyPicked: string;
  /** The bins it is taken from, the first one first. */
  bins: string[];
}

/** To the ledger's three decimals: 12.3 less 7.1 is 5.2, and no stray digits after it. */
const leftOf = (line: PickLine) => Number((Number(line.qty) - Number(line.qtyPicked)).toFixed(3));

/** The quantity's box. */
const QTY_BOX = 'pick-qty';

/** What was typed in the quantity's box of a line, and not saved. */
interface Taken {
  line: string;
  qty: number | null;
  typed: string;
  pressed: boolean;
}

/** What a scanned code came to that the line in hand has no box to say. */
type Note =
  | { said: 'movedTo' | 'linePicked' | 'lineScanned'; code: string; item: string }
  | { said: 'repeat' | 'unknown' | 'wrong_pattern' | 'unchecked'; code: string };

/** Changes of one code follow each other within this long, as `useScannerKeys` takes them. */
const SCANNER_MS = 80;

/**
 * The picking screen (docs/03-roadmap-appendix/phase3.md §8.1, question 8 (a)), made for a phone held
 * in one hand: one item at a time with its bin in large letters, then the next. An item tracked by
 * serial takes its serials by the camera, a handheld scanner or typed, each read as Q1's label or as
 * the maker's number (`resolveDispatchScan`); another takes a quantity. Saving moves them into the
 * hub's dispatch bin; only a serial held for the order line is taken, which the pick itself checks.
 * A quantity is what was typed: one that cannot be is refused in words, never made another.
 * What is scanned and not saved stays on the screen when saving fails, as with no signal, and
 * leaving the page asks first. A code of another line brings that line into hand and is kept there,
 * whatever stands on the screen when it is scanned: an item that is counted, or no box at all.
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
  const failure = useSerialFailure(pick.failure);
  const shelf = useTranslations('inventory.shelf');
  const commaWords = useCommaWords();
  const card = useRef<HTMLElement>(null);
  const cameraButton = useRef<HTMLButtonElement>(null);

  const open = lines.filter((line) => leftOf(line) > 0);
  const done = lines.filter((line) => leftOf(line) <= 0);
  const line = open.find((each) => each.id === chosen) ?? open[0];
  const left = line === undefined ? 0 : leftOf(line);
  const codes = (line === undefined ? undefined : scanned[line.id]) ?? [];
  const [taken, setTaken] = useState<Taken | undefined>();
  const [note, setNote] = useState<Note | undefined>();
  // What stood in the quantity's box before a scanner typed into it, and a new box to show it in.
  const steady = useRef<{ taken: Taken | undefined; at: number }>({ taken: undefined, at: 0 });
  const [box, setBox] = useState(0);
  const ofLine = taken?.line === line?.id ? taken : undefined;
  const qty = ofLine === undefined ? left : ofLine.qty;
  const problem = line === undefined ? undefined : pickProblem(qty, left, line.unit);
  // An empty box is on its way to a number until Save is pressed; the others are wrong at once.
  const said = problem === 'missing' && ofLine?.pressed !== true ? undefined : problem;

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
  const unsavedCodes = Object.values(scanned).reduce((sum, list) => sum + list.length, 0);
  const guard = useLeaveGuard(unsavedCodes > 0 || taken !== undefined, {
    words:
      unsavedCodes === 0
        ? undefined
        : { title: t('leaveTitle'), body: t('leaveBody', { count: unsavedCodes }) },
  });

  const lookUp = async (code: string, lineId: string) => {
    const answer = await settle(() => resolveDispatchScan({ entityId, dispatchId, lineId, code }));
    return answer.ok ? answer.data : ({ verdict: 'unchecked' } as const);
  };
  /** Brings the line of a code into hand with it, unless the line needs no more. */
  const takeTo = (lineId: string, code: string) => {
    const to = lines.find((each) => each.id === lineId);
    if (to === undefined) return;
    const item = to.itemName;
    const room = leftOf(to);
    if (room <= 0) {
      setNote({ said: 'linePicked', code, item });
      return;
    }
    const held = scanned[lineId] ?? [];
    const repeat = isRepeat(held, code);
    setScanned((all) => {
      const now = all[lineId] ?? [];
      return now.length >= room || isRepeat(now, code) ? all : { ...all, [lineId]: [...now, code] };
    });
    scan.forget();
    setChosen(lineId);
    setNote(
      repeat
        ? { said: 'repeat', code }
        : { said: held.length >= room ? 'lineScanned' : 'movedTo', code, item },
    );
    // Nothing of it is left to scan: what is left is to save them.
    if (held.length + 1 >= room) setCamera(false);
  };
  const scan = useScannedCodes({
    codes,
    onCodesChange: setCodes,
    expected: left,
    othersToo: true,
    subject: line?.id ?? '',
    resolve: async (code): Promise<ScanResolution> => {
      if (line === undefined) return { verdict: 'unknown' };
      setNote(undefined);
      const found = await lookUp(code, line.id);
      if (found.verdict !== 'known') return { verdict: found.verdict };
      if (found.lineId === line.id) return { verdict: 'known', value: found.value };
      takeTo(found.lineId, found.value);
      return { verdict: 'elsewhere' };
    },
  });
  // A code that comes where no box takes it: on a counted item, on one whose units are all there,
  // or with the card in hand after a save.
  useScannerKeys(QTY_BOX, (code) => {
    if (line === undefined) return;
    if (!line.tracked) {
      setTaken(steady.current.taken);
      setBox((n) => n + 1);
    }
    if (line.tracked && codes.length < left) {
      void scan.take(code);
      return;
    }
    void lookUp(code, line.id).then((found) => {
      if (found.verdict === 'known') takeTo(found.lineId, found.value);
      else setNote({ said: found.verdict, code });
    });
  });

  const choose = (id: string) => {
    scan.forget();
    setNote(undefined);
    setChosen(id);
  };
  const save = async () => {
    if (line === undefined || pick.pending) return;
    if (!line.tracked && problem !== undefined) {
      setTaken({ line: line.id, qty, typed: ofLine?.typed ?? '', pressed: true });
      document.getElementById(QTY_BOX)?.focus();
      return;
    }
    // One scanned a moment ago may still be on its way to be looked up.
    const serialNos = line.tracked ? [...((await scan.all()) ?? [])] : undefined;
    if (serialNos?.length === 0) return;
    const what = serialNos === undefined ? { qty: stockQty(qty ?? 0) } : { serialNos };
    pick.run({ entityId, dispatchId, lineId: line.id, ...what }, (answer) => {
      toast.success(
        t('picked', {
          qty: serialNos === undefined ? plainQty(stockQty(qty ?? 0)) : String(serialNos.length),
          item: line.itemName,
          picked: plainQty(answer.qtyPicked),
          all: plainQty(answer.qty),
        }),
      );
      setCodes([]);
      setTaken(undefined);
      setNote(undefined);
      scan.forget();
      router.refresh();
    });
  };

  const back = { href: dispatchHref(dispatchId), label: customer };
  const progress = <WorkProgress done={done.length} all={lines.length} />;
  const picked = done.map((each): WorkLine => ({
    id: each.id,
    bin: each.bins[0],
    name: each.itemName,
    detail: t('pickedQty', { qty: plainQty(each.qtyPicked) }),
  }));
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
        <WorkLines title={t('whatYouPicked')} lines={picked} />
        {children}
      </Page>
    );
  }

  const more = line.tracked && codes.length < left;
  const pieces = partOfPiece(line.unit, 0.5);
  const saveWords = open.length > 1 ? t('saveNext') : t('save');
  const saving = {
    pending: pick.pending,
    onClick: () => void save(),
    disabled: line.tracked && codes.length === 0,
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
            <PhotoIcon aria-hidden />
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
      <WorkCard
        ref={card}
        bin={line.bins[0]}
        name={line.itemName}
        about={
          <>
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
          </>
        }
      >
        {line.tracked ? (
          <SerialEntry
            key={line.id}
            id="pick-serial"
            codes={codes}
            scan={scan}
            full={!more}
            onRemoved={(rest) => {
              setCodes(rest);
              card.current?.focus();
            }}
          />
        ) : (
          <Field
            id={QTY_BOX}
            label={t('qty')}
            error={
              said === undefined
                ? undefined
                : {
                    missing: commaWords(ofLine?.typed ?? '', pieces) ?? t('qtyMissing'),
                    more: t('qtyMore', { left: plainQty(stockQty(left)) }),
                    whole: shelf('qtyWhole'),
                    decimals: t('qtyDecimals'),
                  }[said]
            }
          >
            <NumberStepper
              key={`${line.id}-${String(box)}`}
              value={qty}
              onValueChange={(next, typed = '') => {
                const at = Date.now();
                if (at - steady.current.at > SCANNER_MS) steady.current.taken = ofLine;
                steady.current.at = at;
                setTaken({ line: line.id, qty: next, typed, pressed: false });
              }}
              min={0}
              max={left}
              decimals={pieces ? 0 : 3}
              lessLabel={t('less')}
              moreLabel={t('more')}
            />
          </Field>
        )}
        <p role="status">
          {note === undefined ? null : 'item' in note ? (
            t(note.said, { code: note.code, item: note.item })
          ) : (
            <ScanSaid outcome={{ kind: note.said, code: note.code }} />
          )}
        </p>
        {more && codes.length > 0 ? (
          <div>
            <Button variant="secondary" {...saving}>
              {t('savePart', { count: codes.length })}
            </Button>
          </div>
        ) : null}
        {failure === undefined ? null : <SaveFailure failure={failure} />}
      </WorkCard>
      <WorkLines
        title={t('next')}
        lines={open
          .filter((each) => each.id !== line.id)
          .map((each) => ({
            id: each.id,
            bin: each.bins[0],
            name: each.itemName,
            detail:
              (scanned[each.id]?.length ?? 0) > 0
                ? t('takeScanned', {
                    qty: plainQty(String(leftOf(each))),
                    count: scanned[each.id]?.length ?? 0,
                  })
                : t('take', { qty: plainQty(String(leftOf(each))) }),
          }))}
        onChoose={choose}
      />
      <WorkLines title={t('done')} lines={picked} />
      {children}
      {guard.question}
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
