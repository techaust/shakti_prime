'use client';

import dynamic from 'next/dynamic';

/** The form of a company's details, apart from its page, which does not download it. */
export const CompanyDetailsForm = dynamic(() =>
  import('./company-details-form').then((m) => m.CompanyDetailsForm),
);
