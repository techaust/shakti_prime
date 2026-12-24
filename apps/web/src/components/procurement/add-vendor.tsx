'use client';

import type { VendorDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { vendorHref } from '../../screens/buying-links';

// Its code comes when the form is first opened.
const VendorFormDialog = dynamic(() => import('./vendor-form').then((m) => m.VendorFormDialog));

/** Adds a vendor in a form over the list, and opens its page, where its items and people go in. */
export function AddVendorButton({ kind, label }: { kind: VendorDto['kind']; label: string }) {
  const router = useRouter();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        ref={button}
        onClick={() => {
          setOpen(true);
        }}
      >
        <AddIcon aria-hidden />
        {label}
      </Button>
      {open ? (
        <VendorFormDialog
          kind={kind}
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
          onDone={(message, vendor) => {
            toast.success(message);
            setOpen(false);
            router.push(vendorHref(vendor.id));
          }}
        />
      ) : null}
    </>
  );
}
