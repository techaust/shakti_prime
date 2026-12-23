'use client';

import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { unstable_rethrow } from 'next/navigation';
import { Component, useState, type ComponentType, type ReactNode } from 'react';

/** The parts of the shell that arrive after the page, by the name `shell.partFailed` knows. */
export type ShellPartName = 'search' | 'menu' | 'help' | 'notices' | 'companies' | 'account';

/**
 * Keeps a failure of one part of the shell to that part: the page and the other parts stay. A
 * redirect is no failure: a change of company or a sign-out ends in one, and Next.js follows it.
 */
export class PartBoundary extends Component<
  { onFail: () => void; fallback?: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(error: unknown) {
    unstable_rethrow(error);
    return { failed: true };
  }

  override componentDidCatch() {
    this.props.onFail();
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * A part of the shell fetched when it is first opened, so its code is in no page's first load.
 * `draw` gives the part once it is here. When it cannot be fetched, or fails while drawn, it is
 * closed and a message says so and offers to try again, until it opens or is closed; the page
 * stays as it is, with whatever was typed in it.
 */
export function useShellPart<P extends object>(
  name: ShellPartName,
  load: () => Promise<ComponentType<P>>,
) {
  const t = useTranslations('shell');
  const [Part, setPart] = useState<ComponentType<P>>();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const fail = () => {
    setPart(undefined);
    setOpen(false);
    setFailed(true);
    toast.error(t('partFailed', { part: name }), {
      id: name,
      duration: Infinity,
      action: { label: t('partRetry'), onClick: show },
      cancel: { label: t('partClose'), onClick: () => undefined },
    });
  };
  function show() {
    setOpen(true);
    load().then((part) => {
      setPart(() => part);
      if (failed) toast.dismiss(name);
      setFailed(false);
    }, fail);
  }
  const draw = (props: P) =>
    Part && (
      <PartBoundary onFail={fail}>
        <Part {...props} />
      </PartBoundary>
    );
  return { open, setOpen, show, fail, draw };
}

/** Starts a part's download a moment before it is asked for; a failure is said when it is opened. */
export function preload(load: () => Promise<unknown>): () => void {
  return () => {
    load().catch(() => undefined);
  };
}
