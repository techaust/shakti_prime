'use client';

import { Button, Field, Input, toast, type ReturnFocusTo } from '@shakti/ui';
import { Camera, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { scanOnce, type ScanOutcome, type ScanResolve } from './scan-state';

/**
 * The scan field (docs/03-roadmap-appendix/phase3.md §7.2, question 8 (a)): one input that takes a
 * handheld scanner's keystrokes (the scanner types the code and presses Enter) or the camera's
 * reading, says at once whether a code is taken, known, a repeat or the wrong shape, and keeps the
 * count. What a code means is the screen's: it passes `resolve`. The camera uses the browser's own
 * barcode reader where it has one (Chrome on Android reads QR and the usual one-dimensional codes),
 * else the installed `jsqr`, which reads QR codes only; nothing else is installed for it.
 */
export function ScanField({
  id,
  label,
  helper,
  codes,
  onCodesChange,
  resolve,
  expected,
  error,
  disabled = false,
  wrongPattern,
  onLooking,
}: {
  id: string;
  label: string;
  helper?: string;
  /** The codes taken so far, in the order scanned. */
  codes: readonly string[];
  onCodesChange: (codes: string[]) => void;
  resolve: ScanResolve;
  /** How many codes the screen expects; the field refuses more and counts towards it. */
  expected?: number;
  error?: ReactNode;
  disabled?: boolean;
  /**
   * The screen's own sentence for a code of the wrong shape, when its codes are not an item's
   * serials (J8: a DCR certificate number); the field's serial sentence otherwise.
   */
  wrongPattern?: (code: string) => string;
  /** Told of every code as it is scanned, with what waits for it to be looked up (`all()`). */
  onLooking?: (all: AllCodes) => void;
}) {
  const t = useTranslations('scan');
  const [typed, setTyped] = useState('');
  const [camera, setCamera] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const cameraButton = useRef<HTMLButtonElement>(null);
  const scan = useScannedCodes({ codes, onCodesChange, resolve, expected });
  const { outcome, forget } = scan;
  const take = (raw: string) => {
    const taken = scan.take(raw);
    onLooking?.(scan.all);
    return taken;
  };

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const raw = typed;
    setTyped('');
    void take(raw);
  }

  function remove(code: string) {
    onCodesChange(codes.filter((c) => c !== code));
    forget();
    input.current?.focus();
  }

  const count =
    expected === undefined
      ? t('countOpen', { count: codes.length })
      : t('count', { count: codes.length, expected });

  return (
    <div className="flex flex-col gap-2">
      <Field
        id={id}
        label={label}
        helper={helper}
        error={error}
        actions={
          <Button
            ref={cameraButton}
            variant="secondary"
            onClick={() => {
              setCamera(true);
            }}
            disabled={disabled}
            aria-label={t('camera')}
          >
            <Camera aria-hidden className="size-4" />
            <span className="max-sm:sr-only">{t('camera')}</span>
          </Button>
        }
      >
        <Input
          ref={input}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          placeholder={t('placeholder')}
          disabled={disabled}
        />
      </Field>
      <p className="text-text-muted text-sm" aria-live="polite">
        <span className="font-medium">{count}</span>
        {outcome === undefined || outcome.kind === 'empty' ? null : (
          <>
            {' · '}
            <ScanSaid outcome={outcome} wrongPattern={wrongPattern} />
          </>
        )}
      </p>
      {codes.length === 0 ? null : (
        <ul className="flex flex-wrap gap-2" aria-label={t('scanned')}>
          {codes.map((code) => (
            <li
              key={code}
              className="bg-surface-2 text-text flex items-center gap-1 rounded-md py-0.5 pr-0.5 pl-2 font-mono text-sm"
            >
              {code}
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => {
                  remove(code);
                }}
                aria-label={t('remove', { code })}
                disabled={disabled}
              >
                <X aria-hidden className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {camera ? (
        <CameraDialog
          returnFocusTo={() => [cameraButton.current, input.current]}
          onClose={() => {
            setCamera(false);
          }}
          onCode={(code) => void take(code)}
        />
      ) : null}
    </div>
  );
}

/**
 * Every code scanned until now, once each is looked up; undefined when one that was still being
 * looked up is refused, so nobody saves without a code they think is among them.
 */
export type AllCodes = () => Promise<readonly string[] | undefined>;

/**
 * The codes a screen takes one at a time, whatever reads them: what the last one came to, and
 * `take()` for the next. For a screen that draws its own box; `ScanField` is the usual one. A code
 * scanned while the one before it is still being looked up waits its turn, so on a slow line none
 * is dropped.
 */
export function useScannedCodes({
  codes,
  onCodesChange,
  resolve,
  expected,
  othersToo = false,
  subject = '',
}: {
  codes: readonly string[];
  onCodesChange: (codes: string[]) => void;
  resolve: ScanResolve;
  expected?: number | undefined;
  /** A code may belong to another line of the screen, which `resolve` then gives it to. */
  othersToo?: boolean;
  /** What the codes are of, where the screen goes from one to the next: a code stays with its own. */
  subject?: string;
}) {
  const [outcome, setOutcome] = useState<ScanOutcome | undefined>();
  // The codes as last handed back, so a fast scanner's second code builds on the first.
  const latest = useRef(new Map<string, readonly string[]>());
  const shown = useRef(subject);
  // Before anything else runs, so no code scanned meanwhile builds on what stood here before.
  useLayoutEffect(() => {
    latest.current.set(subject, codes);
    shown.current = subject;
  }, [codes, subject]);
  // The codes still to be looked up, one after another, and whether one of them was refused.
  const line = useRef<{ last: Promise<unknown>; waiting: number; refused: boolean }>({
    last: Promise.resolve(),
    waiting: 0,
    refused: false,
  });

  const takeNext = async (raw: string): Promise<readonly string[]> => {
    const before = latest.current.get(subject) ?? codes;
    const result = await scanOnce(before, raw, resolve, expected, othersToo);
    const { kind } = result.outcome;
    if (kind === 'taken') {
      latest.current.set(subject, result.codes);
      onCodesChange(result.codes);
    } else if (kind !== 'repeat' && kind !== 'empty') {
      line.current.refused = true;
    }
    if (shown.current === subject) setOutcome(result.outcome);
    return result.codes;
  };

  async function take(raw: string): Promise<readonly string[]> {
    const queue = line.current;
    if (queue.waiting === 0) queue.refused = false;
    queue.waiting += 1;
    const taken = queue.last.then(() => takeNext(raw));
    queue.last = taken.then(
      () => (queue.waiting -= 1),
      () => (queue.waiting -= 1),
    );
    return taken;
  }
  return {
    take,
    outcome,
    all: async (): Promise<readonly string[] | undefined> => {
      const queue = line.current;
      const looked = queue.waiting > 0;
      while (queue.waiting > 0) await queue.last;
      return looked && queue.refused ? undefined : (latest.current.get(subject) ?? codes);
    },
    /** Nothing is said of the last code any more. */
    forget: () => {
      setOutcome(undefined);
    },
  };
}

/** What the last code came to, in words. It stands inside a live region of the screen's. */
export function ScanSaid({
  outcome,
  wrongPattern,
}: {
  outcome: Exclude<ScanOutcome, { kind: 'empty' }>;
  wrongPattern?: ((code: string) => string) | undefined;
}) {
  const t = useTranslations('scan');
  return (
    <span className={outcome.kind === 'taken' ? 'text-success' : 'text-danger'}>
      {outcome.kind === 'wrong_pattern' && wrongPattern !== undefined
        ? wrongPattern(outcome.code)
        : outcomeText(outcome, t)}
    </span>
  );
}

function outcomeText(
  outcome: Exclude<ScanOutcome, { kind: 'empty' }>,
  t: ReturnType<typeof useTranslations<'scan'>>,
): string {
  switch (outcome.kind) {
    case 'taken':
      return outcome.known
        ? t('known', { code: outcome.label ?? outcome.code })
        : t('taken', { code: outcome.code });
    case 'repeat':
      return t('repeat', { code: outcome.code });
    case 'unknown':
      return t('unknown', { code: outcome.code });
    case 'wrong_pattern':
      return t('wrongPattern', { code: outcome.code });
    case 'unchecked':
      return t('unchecked', { code: outcome.code });
    case 'full':
      return t('full');
  }
}

export interface CameraDialogProps {
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onCode: (code: string) => void;
}

/**
 * The camera's dialog (`camera-dialog.tsx`), fetched when it is first opened. With no signal the
 * page says that it did not open and keeps what was scanned.
 */
export function CameraDialog(props: CameraDialogProps) {
  const t = useTranslations('scan');
  const [Opened, setOpened] = useState<ComponentType<CameraDialogProps>>();
  const failed = useRef<() => void>(() => undefined);
  useEffect(() => {
    failed.current = () => {
      toast.error(t('cameraNotOpened'));
      props.onClose();
    };
  });
  useEffect(() => {
    let left = false;
    import('./camera-dialog').then(
      (part) => {
        if (!left) setOpened(() => part.CameraDialog);
      },
      () => {
        if (!left) failed.current();
      },
    );
    return () => {
      left = true;
    };
  }, []);
  return Opened === undefined ? null : <Opened {...props} />;
}
