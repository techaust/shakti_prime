'use client';

import { toast } from '@shakti/ui';
import { LoaderCircle } from 'lucide-react';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';

/**
 * A form that is fetched when it is asked for, as a `Question` is: until it is here the page is
 * darkened and Escape calls it off, and when it cannot be fetched the page stays as it is and says
 * so, and the next press fetches it again. Drawn only while it is asked for.
 */
export function AskedForm<Forms>({
  load,
  coming,
  failed,
  onClose,
  children,
}: {
  /** Fetches the module with the form: one function for the page's life. */
  load: () => Promise<Forms>;
  /** What is coming, for a screen reader: the button's own words. */
  coming: string;
  /** The sentence for a form that could not be fetched. */
  failed: string;
  onClose: () => void;
  children: (forms: Forms) => ReactNode;
}) {
  const [forms, setForms] = useState<Forms>();
  const close = useEffectEvent(onClose);
  const refuse = useEffectEvent(() => {
    toast.error(failed);
    onClose();
  });
  const waiting = forms === undefined;
  useEffect(() => {
    if (!waiting) return undefined;
    let current = true;
    const leave = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', leave);
    load().then(
      (loaded) => {
        if (current) setForms(() => loaded);
      },
      () => {
        if (current) refuse();
      },
    );
    return () => {
      current = false;
      document.removeEventListener('keydown', leave);
    };
  }, [load, waiting]);
  if (forms !== undefined) return children(forms);
  return (
    <div role="status" className="bg-bg/70 fixed inset-0 z-50 grid place-items-center">
      <LoaderCircle
        aria-hidden
        className="text-text size-6 animate-spin motion-reduce:animate-none"
      />
      <span className="sr-only">{coming}</span>
    </div>
  );
}
