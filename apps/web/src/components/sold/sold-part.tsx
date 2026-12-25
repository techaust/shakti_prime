import type { ReactNode } from 'react';
import { firstFailure } from '../../screens/result';
import type { ActionResult } from '../../actions/result';
import { FailureLater } from '../screens/failure-later';

/** One part of a customer's or an order's page: its heading, and its answer, its failure or why it is empty. */
export function SoldPart<T>({
  id,
  title,
  answer,
  actions,
  empty,
  children,
}: {
  id: string;
  title: string;
  answer: ActionResult<T>;
  actions?: ReactNode;
  empty: (found: T) => string | null;
  children: (found: T) => ReactNode;
}) {
  const nothing = answer.ok ? empty(answer.data) : null;
  return (
    <section
      aria-labelledby={id}
      className="border-border bg-surface flex min-w-0 flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-h3">
          {title}
        </h2>
        {actions}
      </div>
      {!answer.ok ? (
        <FailureLater failure={firstFailure(answer)} />
      ) : nothing === null ? (
        children(answer.data)
      ) : (
        <p className="text-text-muted">{nothing}</p>
      )}
    </section>
  );
}
