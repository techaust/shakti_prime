'use client';

import { useEffect, useRef } from 'react';
import { SaveFailure } from '../screens/save-failure';
import type { CommandFailure } from '../screens/use-command';

/**
 * Why a whole page's form was not saved. Its Save stands in the header or in the bar at the foot,
 * away from this sentence, so each failed try brings the sentence into sight.
 */
export function FormFailure({ failure }: { failure: CommandFailure | undefined }) {
  const place = useRef<HTMLDivElement>(null);
  const attempt = failure?.attempt;
  useEffect(() => {
    if (attempt !== undefined) place.current?.scrollIntoView({ block: 'nearest' });
  }, [attempt]);
  return (
    <div ref={place} className="empty:hidden">
      <SaveFailure failure={failure} />
    </div>
  );
}
