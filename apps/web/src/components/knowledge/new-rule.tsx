'use client';

import { Button, toast } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { playbookHref } from '../../screens/playbook';
import { useEarly } from '../assistants/early';
import { asked } from '../screens/asked';

// The page ships only the list and the rule beside it; the forms are fetched once it stands.
const loadForm = () => import('./directive-form-dialog');
const loadDrafting = () => import('./draft-from-file-dialog');
const FORM = [loadForm];
const DRAFTING = [loadDrafting];
const DirectiveFormDialog = asked(() => loadForm().then((m) => m.DirectiveFormDialog));
const DraftFromFileDialog = asked(() => loadDrafting().then((m) => m.DraftFromFileDialog));

/** What a person who writes rules may choose. */
export interface RuleWriter {
  companies: readonly PlaybookCompany[];
  /** All companies is chosen at the top, so a rule for every company may be written. */
  allCompanies: boolean;
  /** The writer may write management rules. */
  readsManagement: boolean;
}

export interface PlaybookCompany {
  id: number;
  name: string;
}

/** The address a new rule opens at: the rules to approve, with it beside them. */
const newRuleHref = (rule: string | undefined) =>
  playbookHref({ state: 'draft', type: null, company: null, rule });

/** New rule: its button, its form, and the rule beside the others once it is saved. */
export function NewRule({ writer, label }: { writer: RuleWriter; label?: string }) {
  useEarly(FORM);
  const t = useTranslations('playbook');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Button
        onClick={() => {
          setOpen(true);
        }}
      >
        <AddIcon aria-hidden />
        {label ?? t('newButton')}
      </Button>
      {open ? (
        <DirectiveFormDialog
          directive={undefined}
          {...writer}
          onClose={close}
          onSaved={(rule) => {
            close();
            toast(t('form.done'));
            router.push(newRuleHref(rule.id));
          }}
        />
      ) : null}
    </>
  );
}

/** Draft from a file: its button, its form, and the first of the rules it gave. */
export function DraftRules({ writer }: { writer: RuleWriter }) {
  useEarly(DRAFTING);
  const t = useTranslations('playbook');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setOpen(true);
        }}
      >
        {t('draftFromFile')}
      </Button>
      {open ? (
        <DraftFromFileDialog
          companies={writer.companies}
          allCompanies={writer.allCompanies}
          onClose={close}
          onDrafted={(drafts) => {
            close();
            toast(t('drafting.done', { count: drafts.length }));
            const [first] = drafts;
            if (first !== undefined) router.push(newRuleHref(first.id));
          }}
        />
      ) : null}
    </>
  );
}
