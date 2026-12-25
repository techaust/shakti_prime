'use client';

import { Button, toast } from '@shakti/ui';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import { savePresence } from '../../actions/handover';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/**
 * "Taking new leads" on Home, for whom it is off: the person's own switch, the one of their menu
 * (`own-presences.ts`), turned on in the companies the line names, one after the other.
 */
export function TakeLeads({
  entityIds,
  primary,
  label,
  name,
  done,
}: {
  entityIds: readonly number[];
  /** Whether it is the page's one main button. */
  primary: boolean;
  label: string;
  /** The whole of what the button does, for a screen reader. */
  name: string;
  done: string;
}) {
  const router = useRouter();
  const { run, pending, failure } = useCommand(savePresence);
  const left = useRef<readonly number[]>([]);

  function next() {
    const [entityId, ...rest] = left.current;
    if (entityId === undefined) {
      toast.success(done);
      router.refresh();
      return;
    }
    run({ entityId, presence: 'present' }, () => {
      left.current = rest;
      next();
    });
  }

  return (
    <span className="flex flex-col items-end gap-2 max-md:items-start">
      <Button
        size="sm"
        variant={primary ? 'primary' : 'secondary'}
        pending={pending}
        aria-label={name}
        onClick={() => {
          left.current = entityIds;
          next();
        }}
      >
        {label}
      </Button>
      <FailureMessage failure={failure} />
    </span>
  );
}
