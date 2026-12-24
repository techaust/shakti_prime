import type { ReactNode } from 'react';

/**
 * A list of projects on a phone, where the computer has its table; `wide` for a table whose
 * columns do not fit a tablet or a small window, which gets these lines too.
 */
export function PhoneRows({
  label,
  wide = false,
  children,
}: {
  label: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <ul aria-label={label} className={`flex flex-col ${wide ? 'xl:hidden' : 'md:hidden'}`}>
      {children}
    </ul>
  );
}

/** One of them: the project and what counts most, then the rest with its button beside it. */
export function PhoneRow({
  name,
  side,
  action,
  children,
}: {
  name: ReactNode;
  side: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="border-border flex flex-col gap-2 border-b py-3">
      <div className="flex items-start justify-between gap-3">
        {name}
        <span className="shrink-0 text-right tabular-nums">{side}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-32">{children}</div>
        {action}
      </div>
    </li>
  );
}
