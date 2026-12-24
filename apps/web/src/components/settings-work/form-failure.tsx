'use client';

import { useEffect, useRef } from 'react';
import { FailureMessage } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';

/**
 * Why a form was not saved, at the top of the form and brought into sight: Save stands in the
 * header, which is in sight wherever the person is on a long form.
 */
export function FormFailure({ failure }: { failure: CommandFailure | undefined }) {
  const place = useRef<HTMLDivElement>(null);
  const attempt = failure?.attempt;
  useEffect(() => {
    if (attempt !== undefined) place.current?.scrollIntoView({ block: 'nearest' });
  }, [attempt]);
  return (
    <div ref={place} className="scroll-mt-2 empty:hidden">
      <FailureMessage failure={failure} />
    </div>
  );
}
