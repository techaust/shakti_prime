import type { PublicGrievanceContactDto } from '@shakti/contracts';
import { CallIcon, ICON_SIZE } from '@shakti/ui/icons';
import { Mail as MailIcon } from 'lucide-react';
import { formatPhone } from '../../screens/format';
import { LINK } from '../public/looks';

/** A company and the grievance officer the client named for it, when one is named. */
export interface CompanyContact {
  id: number;
  name: string;
  contact: PublicGrievanceContactDto | undefined;
}

const REACH = `${LINK} max-w-full gap-1.5`;

/**
 * The companies with their grievance officers (DP1, point 5), as the landing page and the privacy
 * notice show them: the officer's name, and an email and a phone link. A company whose officer is
 * not named yet shows its name alone, never a placeholder.
 */
export function GrievanceContactList({
  companies,
  role,
  className,
}: {
  companies: readonly CompanyContact[];
  /** What the named people are there for, said with each where the heading above does not. */
  role?: string | undefined;
  className?: string;
}) {
  if (companies.length === 0) return null;
  return (
    <ul className={className}>
      {companies.map(({ id, name, contact }) => (
        <li key={id} className="flex min-w-0 flex-col items-start">
          <span className="font-semibold" translate="no">
            {name}
          </span>
          {contact === undefined ? null : (
            <>
              <span className="text-text-muted">{contact.name}</span>
              {role === undefined ? null : (
                <span className="text-text-muted text-body-dense">{role}</span>
              )}
              <a href={`mailto:${contact.email}`} className={REACH}>
                <MailIcon aria-hidden className={`${ICON_SIZE.inline} shrink-0`} />
                <span className="min-w-0 wrap-anywhere">{contact.email}</span>
              </a>
              <a href={`tel:${contact.phone}`} className={`${REACH} tabular-nums`}>
                <CallIcon aria-hidden className={`${ICON_SIZE.inline} shrink-0`} />
                {formatPhone(contact.phone)}
              </a>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
