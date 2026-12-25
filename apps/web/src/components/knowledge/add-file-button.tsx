'use client';

import type { KnowledgeSensitivity } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useEarly } from '../assistants/early';
import { asked } from '../screens/asked';

// The page ships only its list and its search; the form is fetched once it stands.
const loadForm = () => import('./add-file-dialog');
const EARLY = [loadForm];
const AddFileDialog = asked(() => loadForm().then((m) => m.AddFileDialog));

/**
 * What an Executive or a General Manager may add: who they may let find a file, and an upload's
 * limits, a recording's (a WAV) larger than any other file's.
 */
export interface KnowledgeWriter {
  sensitivities: readonly KnowledgeSensitivity[];
  limit: { contentTypes: readonly string[]; maxBytes: number; recordingMaxBytes: number };
  companies: readonly KnowledgeCompany[];
  /** All companies is chosen at the top, so a file for every company may be added. */
  allCompanies: boolean;
}

export interface KnowledgeCompany {
  id: number;
  name: string;
}

/** Add a file: the button of Files, its form, and the list read again with the new file on it. */
export function AddFileButton({ writer }: { writer: KnowledgeWriter }) {
  const t = useTranslations('knowledge.add');
  const router = useRouter();
  useEarly(EARLY);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        onClick={() => {
          setOpen(true);
        }}
      >
        <AddIcon aria-hidden />
        {t('openButton')}
      </Button>
      {open ? (
        <AddFileDialog
          writer={writer}
          onClose={() => {
            setOpen(false);
          }}
          onAdded={() => {
            setOpen(false);
            toast(t('done'));
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
