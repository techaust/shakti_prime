import type { PublicGrievanceContactDto } from '@shakti/contracts';
import type { ReactNode } from 'react';
import { formatPhone } from '../../screens/format';

/**
 * The grievance officers the client named (DP1, point 5), one line each, as the privacy notice and
 * the landing page show them; nothing at all until one is named, never a placeholder.
 */
export function GrievanceContactList({
  contacts,
  line,
  heading,
  className,
}: {
  contacts: readonly PublicGrievanceContactDto[];
  /** A contact's line, from the page's catalogue, given its phone as people read it. */
  line: (contact: PublicGrievanceContactDto & { shownPhone: string }) => string;
  heading?: ReactNode;
  className?: string;
}) {
  if (contacts.length === 0) return null;
  return (
    <>
      {heading}
      <ul className={className} data-grievance-contacts>
        {contacts.map((c) => (
          <li key={c.entityId}>{line({ ...c, shownPhone: formatPhone(c.phone) })}</li>
        ))}
      </ul>
    </>
  );
}
