'use client';

import type { PhonePersonDto } from '@shakti/contracts';
import { Sheet, SheetContent } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { PhonesSheet } from '../users/phones-sheet';

/** A person's phones beside the list of Phones, which loads this when a name is first opened. */
export function PersonPhonesSheet({
  person,
  onClose,
  returnFocusTo,
}: {
  person: PhonePersonDto | undefined;
  onClose: () => void;
  returnFocusTo: ComponentProps<typeof SheetContent>['returnFocusTo'];
}) {
  const common = useTranslations('common');
  return (
    <Sheet
      open={person !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {person === undefined ? null : (
        <SheetContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
          <PhonesSheet user={{ id: person.userId, displayName: person.name }} />
        </SheetContent>
      )}
    </Sheet>
  );
}
