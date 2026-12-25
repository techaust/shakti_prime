'use client';

import { Button, Field, Input } from '@shakti/ui';
import { CloseIcon, DoneIcon, ICON_SIZE } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { ScanSaid, type useScannedCodes } from '../../screens/scan/scan-field';

/** The serial numbers scanned or typed for the item in hand, and the box for the next one. */
export function SerialEntry({
  id,
  codes,
  scan,
  full = false,
  error,
  onRemoved,
  children,
}: {
  id: string;
  codes: readonly string[];
  scan: ReturnType<typeof useScannedCodes>;
  /** Every unit is there, so the box goes. */
  full?: boolean;
  error?: ReactNode;
  /** A code was taken off, and its button with it. */
  onRemoved: (left: string[]) => void;
  /** What stands under the box. */
  children?: ReactNode;
}) {
  const t = useTranslations('inventory.shelf');
  const [typed, setTyped] = useState('');
  // The server's page may have shown the box before this did, and a code may already stand in it.
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current !== null) setTyped(box.current.value);
  }, []);
  const { outcome } = scan;
  const add = (event: SyntheticEvent) => {
    event.preventDefault();
    const code = typed;
    setTyped('');
    void scan.take(code);
  };
  return (
    <>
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
                  scan.forget();
                  onRemoved(codes.filter((each) => each !== code));
                }}
              >
                <CloseIcon aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-col gap-1.5" noValidate>
        {full ? null : (
          <Field
            id={id}
            label={t('type')}
            error={error}
            actions={
              <Button type="submit" variant="secondary">
                {t('add')}
              </Button>
            }
          >
            <Input
              ref={box}
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
              maxLength={100}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="done"
            />
          </Field>
        )}
        <p aria-live="polite">
          {outcome === undefined || outcome.kind === 'empty' ? null : (
            <ScanSaid outcome={outcome} />
          )}
        </p>
      </form>
      {children}
    </>
  );
}
