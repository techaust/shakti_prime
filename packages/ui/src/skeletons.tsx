import type { ReactNode } from 'react';
import { join } from './join';
import { Skeleton } from './skeleton';

/** The given number of places, each with a key. */
function places(count: number): number[] {
  return Array.from({ length: count }, (_, i) => i);
}

/** The grey shapes are for the eye alone; `label` says in words what is on its way. */
function Loading({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

const box = 'border-border bg-surface rounded-lg border';

/** A list on its way (docs/08-design-system.md §6): one line for each row it may hold. */
export function ListSkeleton({ label, rows = 6 }: { label: string; rows?: number }) {
  return (
    <Loading label={label} className={join(box, 'flex flex-col')}>
      {places(rows).map((i) => (
        <div
          key={i}
          aria-hidden
          className="border-border flex items-center gap-4 border-b p-4 last:border-b-0"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <Skeleton className="h-8 w-20 shrink-0" />
        </div>
      ))}
    </Loading>
  );
}

/** A record on its way: its title, its band, and its facts beside its main part. */
export function RecordSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label} className="flex flex-col gap-6">
      <div aria-hidden className="flex flex-col gap-2">
        <Skeleton className="h-7 w-1/2" />
        <Skeleton className="h-4 w-1/3" />
      </div>
      <Skeleton className="h-16 w-full rounded-xl" />
      <div aria-hidden className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-3 lg:col-span-2">
          {places(5).map((i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
        <div className="flex flex-col gap-3">
          {places(4).map((i) => (
            <Skeleton key={i} className="h-4 w-3/4" />
          ))}
        </div>
      </div>
    </Loading>
  );
}

/** A form on its way: a label and a box for each field. */
export function FormSkeleton({ label, fields = 5 }: { label: string; fields?: number }) {
  return (
    <Loading label={label} className="max-w-form flex flex-col gap-5">
      {places(fields).map((i) => (
        <div key={i} aria-hidden className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-1/4" />
          <Skeleton className="h-control max-md:h-control-phone w-full rounded-md" />
        </div>
      ))}
    </Loading>
  );
}

/** A board on its way: its columns with a few cards; on a phone, the first column. */
export function BoardSkeleton({ label, columns = 4 }: { label: string; columns?: number }) {
  return (
    <Loading label={label} className="flex gap-3 overflow-hidden">
      {places(columns).map((i) => (
        <div
          key={i}
          aria-hidden
          className={join(
            'bg-surface-2 flex min-w-0 flex-1 flex-col gap-2 rounded-lg p-2',
            i > 0 && 'max-md:hidden',
          )}
        >
          <Skeleton className="h-4 w-1/2" />
          {places(3).map((card) => (
            <div key={card} className={join(box, 'flex flex-col gap-2 p-3')}>
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ))}
    </Loading>
  );
}
