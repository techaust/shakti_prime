'use client';

import type { VoiceDraft } from '@shakti/contracts';
import { Button, Field, Input, Select, Textarea } from '@shakti/ui';
import { DoneIcon, ICON_SIZE, LessIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { draftDirective } from '../../actions/playbook';
import { ruleHref } from '../../screens/knowledge';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';

/** The longest short name and rule the Playbook takes (`PlaybookTitleSchema`, `PlaybookTextSchema`). */
const TITLE_MAX = 120;
const RULE_MAX = 2000;

type Settled = { title: string } & ({ kept: true; id: string } | { kept: false });

/**
 * The rules a Teach talk drafted, each read, changed where needed, and kept or left out by the
 * person. A kept rule goes to the Playbook through its own command, where an Executive approves
 * it. They stay through the end of the talk; leaving the page with one undecided asks first.
 */
export function TalkDrafts({
  drafts,
  companies,
}: {
  drafts: readonly VoiceDraft[];
  companies: readonly { id: number; name: string }[];
}) {
  const t = useTranslations('voice.drafts');
  const [settled, setSettled] = useState<Readonly<Record<string, Settled>>>({});
  const open = drafts.filter((draft) => settled[draft.id] === undefined);
  const guard = useLeaveGuard(open.length > 0);
  const top = useRef<HTMLElement>(null);
  return (
    <section
      ref={top}
      tabIndex={-1}
      aria-labelledby="voice-drafts"
      className="max-w-form flex min-w-0 flex-col gap-3 outline-none"
    >
      <h2 id="voice-drafts" className="text-h3">
        {t(open.length === 0 ? 'allChecked' : 'heading', { count: open.length })}
      </h2>
      {open.length === 0 ? null : <p className="text-text-muted">{t('intro')}</p>}
      <ul className="flex flex-col gap-3">
        {drafts.map((draft) => {
          const after = settled[draft.id];
          return (
            <li key={draft.id}>
              {after === undefined ? (
                <DraftRule
                  draft={draft}
                  companies={companies}
                  first={draft === open[0]}
                  onSettled={(how) => {
                    setSettled((all) => ({ ...all, [draft.id]: how }));
                    // Its buttons have gone with it.
                    top.current?.focus();
                  }}
                />
              ) : (
                <Checked after={after} />
              )}
            </li>
          );
        })}
      </ul>
      {guard.question}
    </section>
  );
}

function Checked({ after }: { after: Settled }) {
  const t = useTranslations('voice');
  const Icon = after.kept ? DoneIcon : LessIcon;
  return (
    <div className="flex min-w-0 items-start gap-2">
      <span className="flex h-lh items-center">
        <Icon
          aria-hidden
          className={`${ICON_SIZE.inline} ${after.kept ? 'text-success' : 'text-text-muted'} shrink-0`}
        />
      </span>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <p role="status" className="min-w-0 break-words">
          {t(after.kept ? 'drafts.kept' : 'drafts.leftOut', { title: after.title })}
        </p>
        {after.kept ? (
          <Link
            href={ruleHref(after.id)}
            target="_blank"
            className="text-accent-text max-md:min-h-control-phone inline-flex items-center underline-offset-4 hover:underline"
          >
            {t('drafts.open')}
            <span className="sr-only">{t('newTab')}</span>
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function DraftRule({
  draft,
  companies,
  first,
  onSettled,
}: {
  draft: VoiceDraft;
  companies: readonly { id: number; name: string }[];
  /** The one to decide next: its Keep is the main button. */
  first: boolean;
  onSettled: (how: Settled) => void;
}) {
  const t = useTranslations('voice.drafts');
  const playbook = useTranslations('playbook');
  const save = useCommand(draftDirective);
  const [title, setTitle] = useState(draft.title);
  const [text, setText] = useState(draft.text);
  const [company, setCompany] = useState(companies[0]?.id ?? 0);
  const [tried, setTried] = useState(false);
  return (
    <article aria-label={draft.title} className="border-border bg-surface rounded-xl border p-4">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (title.trim() === '' || text.trim() === '' || save.pending) return;
          save.run(
            {
              entityId: company,
              type: draft.type,
              audience: draft.audience,
              title: title.trim(),
              text: text.trim(),
            },
            (rule) => {
              onSettled({ kept: true, id: rule.id, title: rule.title });
            },
          );
        }}
      >
        <Field
          id={`voice-draft-title-${draft.id}`}
          label={t('name')}
          error={tried && title.trim() === '' ? t('nameMissing') : undefined}
        >
          <Input
            value={title}
            maxLength={TITLE_MAX}
            required
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
        </Field>
        <Field
          id={`voice-draft-text-${draft.id}`}
          label={t('text')}
          error={tried && text.trim() === '' ? t('textMissing') : undefined}
        >
          <Textarea
            value={text}
            maxLength={RULE_MAX}
            rows={3}
            required
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </Field>
        {companies.length > 1 ? (
          <Field id={`voice-draft-company-${draft.id}`} label={t('company')}>
            <Select
              value={company}
              onChange={(event) => {
                setCompany(Number(event.target.value));
              }}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <p className="text-text-muted">
          {t('kind', {
            type: playbook(`type.${draft.type}`),
            audience: playbook(`audience.${draft.audience}`),
          })}
        </p>
        <FailureMessage failure={save.failure} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant={first ? 'primary' : 'secondary'} disabled={save.pending}>
            {t('keep')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={save.pending}
            onClick={() => {
              onSettled({ kept: false, title: draft.title });
            }}
          >
            {t('leaveOut')}
          </Button>
        </div>
      </form>
    </article>
  );
}
