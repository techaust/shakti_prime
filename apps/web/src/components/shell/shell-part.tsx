'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { Component, useEffect, useState, type ComponentType, type ReactNode } from 'react';

/** The parts of the shell that arrive after the page, by the name `shell.partFailed` knows. */
export type ShellPartName = 'search' | 'menu' | 'help' | 'notices' | 'companies' | 'account';

/**
 * What a part that failed says, under the top bar and over the page, which stays as it is with
 * whatever was typed in it. Its code is in the first load: when a part cannot be fetched, a
 * message that had to be fetched could not be shown either.
 */
export function PartFailed({
  name,
  onRetry,
  onClose,
}: {
  name: ShellPartName;
  onRetry: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('shell');
  return (
    <div
      role="alert"
      className="bg-surface text-text border-border-strong shadow-1 fixed top-topbar right-4 z-50 mt-2 ml-4 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2"
    >
      {t('partFailed', { part: name })}
      <Button size="sm" variant="secondary" onClick={onRetry}>
        {t('partRetry')}
      </Button>
      <Button size="sm" variant="ghost" onClick={onClose}>
        {t('partClose')}
      </Button>
    </div>
  );
}

interface BoundaryProps {
  name: ShellPartName;
  /** Drawn where the part stood, so the top bar keeps its shape. */
  inPlace?: ReactNode;
  /** Fetches the part again before it is drawn again. */
  retry?: () => Promise<unknown>;
  onClose?: () => void;
  children: ReactNode;
}

/** Keeps a failure of one part of the shell to that part: the page and the other parts stay. */
export class PartBoundary extends Component<BoundaryProps, { failed: boolean; said: boolean }> {
  override state = { failed: false, said: false };

  static getDerivedStateFromError() {
    return { failed: true, said: true };
  }

  override render() {
    const { name, inPlace, retry, onClose, children } = this.props;
    if (!this.state.failed) return children;
    return (
      <>
        {inPlace}
        {this.state.said ? (
          <PartFailed
            name={name}
            onRetry={() => {
              Promise.resolve(retry?.()).then(
                () => {
                  this.setState({ failed: false });
                },
                () => undefined,
              );
            }}
            onClose={() => {
              this.setState({ failed: onClose === undefined, said: false });
              onClose?.();
            }}
          />
        ) : null}
      </>
    );
  }
}

/**
 * A panel of the shell fetched when it is first opened, so its code is in no page's first load.
 * When it cannot be fetched, or fails while drawn, it says so and offers to try again.
 */
export function ShellPart<P extends { open: boolean; onOpenChange: (open: boolean) => void }>({
  name,
  load,
  props,
}: {
  name: ShellPartName;
  load: () => Promise<ComponentType<P>>;
  props: P;
}) {
  const [Part, setPart] = useState<ComponentType<P>>();
  const [failed, setFailed] = useState(false);
  const fetchPart = () => {
    load().then(
      (part) => {
        setFailed(false);
        setPart(() => part);
      },
      () => {
        setFailed(true);
      },
    );
  };
  const wanted = props.open && Part === undefined;
  useEffect(() => {
    if (wanted) fetchPart();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fetched once each time it is asked for
  }, [wanted]);
  const close = () => {
    setFailed(false);
    props.onOpenChange(false);
  };
  if (failed) return <PartFailed name={name} onRetry={fetchPart} onClose={close} />;
  return Part === undefined ? null : (
    <PartBoundary name={name} onClose={close}>
      <Part {...props} />
    </PartBoundary>
  );
}
