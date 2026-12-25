'use client';

import dynamic from 'next/dynamic';

/** The form of a dealer's order, whose scripts the page before it, which dealer, does not fetch. */
export const OrderForm = dynamic(() => import('./order-builder').then((m) => m.OrderBuilder));
