'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { LOAN_PLACE, orderViewHref } from '../../screens/order-record';

/**
 * Opens the Payments view for a link to the order's loan (`#order-loan`), as the dispatch and older
 * links write it: what follows the # never reaches the server, so the page itself has to look.
 */
export function LoanLink({ entityId, orderId }: { entityId: number; orderId: string }) {
  const router = useRouter();
  useEffect(() => {
    const look = () => {
      if (window.location.hash !== `#${LOAN_PLACE}`) return;
      if (document.getElementById(LOAN_PLACE) !== null) return;
      router.replace(`${orderViewHref(entityId, orderId, 'payments')}#${LOAN_PLACE}` as '/orders');
    };
    look();
    window.addEventListener('hashchange', look);
    return () => {
      window.removeEventListener('hashchange', look);
    };
  }, [router, entityId, orderId]);
  return null;
}
