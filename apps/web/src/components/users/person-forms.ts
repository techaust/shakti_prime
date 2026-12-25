'use client';

import dynamic from 'next/dynamic';

// The forms of People, each a page of its own: apart from the list and from a person's page, so
// that neither downloads them.
export const InviteForm = dynamic(() => import('./invite-form').then((m) => m.InviteForm));
export const RolesForm = dynamic(() => import('./roles-form').then((m) => m.RolesForm));
