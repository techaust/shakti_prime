'use client';

import type { CallerProfilePersonDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  Select,
  StatusBadge,
  toast,
  useFocusTargets,
} from '@shakti/ui';
import { tickClasses } from '@shakti/ui/checkbox';
import { Fold } from '@shakti/ui/fold';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { withoutCommas } from '@shakti/ui/commas';
import { useTranslations } from 'next-intl';
import { useRef, useState, type SyntheticEvent } from 'react';
import { saveCallerProfile } from '../../actions/handover';
import { MoveLeadsForm, useMoveLeadsNotice } from '../users/user-dialogs';
import { CUSTOMER_LANGUAGES, SEGMENTS } from '../../screens/contract-values';
import { askFirst } from '../leads/ask-first';
import { useFormGuard } from '../leads/use-form-guard';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import { PageMore } from '../shell/page-more';

type Language = (typeof CUSTOMER_LANGUAGES)[number];
type Segment = (typeof SEGMENTS)[number];

/**
 * Lead converters (docs/03-roadmap-appendix/phase1.md §8.2, PRD TEL-02, and
 * docs/runs/phase7/vs-customers.md, point 15): the people of one company who work on leads. Those
 * who take qualified leads stand first, each with how many open leads they hold of the most they
 * take; the rest are folded. Presence is the person's own, shown here only.
 */
export function ConvertersScreen({
  initial,
  held,
  entityId,
  companies,
  inTeam,
}: {
  initial: CallerProfilePersonDto[];
  /** The open leads each looks after, by person; empty when they could not be counted. */
  held: Readonly<Record<string, number>>;
  entityId: number;
  /** The companies the caller may choose between, by id. */
  companies: Record<number, string>;
  /** False for a team lead who is in no team here, which is then why nobody shows. */
  inTeam: boolean;
}) {
  const t = useTranslations('converters');
  const common = useTranslations('common');
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [editing, setEditing] = useState<CallerProfilePersonDto | undefined>(undefined);
  const [moving, setMoving] = useState<CallerProfilePersonDto | undefined>(undefined);
  const moveNotice = useMoveLeadsNotice();
  const places = useFocusTargets<string>();
  const boxes = useRef<HTMLDivElement>(null);
  const guard = useFormGuard(boxes);
  // A change nobody saved is asked about before the dialog closes.
  const closeEdit = () => {
    askFirst(() => {
      setEditing(undefined);
    });
  };

  const listed = new Intl.ListFormat('en-IN');
  const takes = (p: CallerProfilePersonDto) => {
    if (p.segments.length === 0 && p.languages.length === 0) return t('takesAll');
    return t('takesIn', {
      work:
        p.segments.length === 0
          ? t('everyWork')
          : listed.format(p.segments.map((s) => t(`segment.${s}`))),
      languages:
        p.languages.length === 0
          ? t('anyLanguage')
          : listed.format(p.languages.map((l) => t(`language.${l}`))),
    });
  };
  const columns: PlainTableColumn<CallerProfilePersonDto>[] = [
    { id: 'name', header: t('columns.name'), primary: true, cell: (p) => p.name },
    {
      id: 'presence',
      header: t('columns.presence'),
      phonePlace: 'line',
      phoneLabel: null,
      cell: (p) => (
        <StatusBadge tone={p.presence === 'present' ? 'success' : 'neutral'}>
          {t(p.presence)}
        </StatusBadge>
      ),
    },
    {
      id: 'holds',
      header: t('columns.holds'),
      phonePlace: 'line',
      cell: (p) => {
        const open = held[p.userId];
        if (open === undefined) return '';
        return (
          <span className="flex flex-wrap items-center gap-2 tabular-nums">
            {p.maxOpen === null
              ? t('holdsAny', { open })
              : t('holdsOf', { open, limit: p.maxOpen })}
            {p.maxOpen !== null && open >= p.maxOpen ? (
              <StatusBadge tone="warning">{t('full')}</StatusBadge>
            ) : null}
          </span>
        );
      },
    },
    { id: 'takes', header: t('columns.takes'), phonePlace: 'own', phoneLabel: null, cell: takes },
  ];
  // Whoever does not take leads has nothing set worth a line on a phone, and no limit to say.
  const otherColumns = columns.filter((column) => column.id === 'name');
  const actions = {
    label: t('columns.actions'),
    cell: (p: CallerProfilePersonDto) => (
      <span className="flex items-center justify-end gap-2 max-md:justify-start">
        <Button
          ref={places.ref(p.userId)}
          variant="secondary"
          aria-label={t('editLabel', { name: p.name })}
          onClick={() => {
            setEditing(p);
          }}
        >
          {t('edit')}
        </Button>
        <PageMore
          label={t('more', { name: p.name })}
          items={[
            {
              id: 'move',
              label: t('moveLeads'),
              onSelect: () => {
                setMoving(p);
              },
            },
          ]}
        />
      </span>
    ),
  };
  const takers = rows.filter((p) => p.isConverter);
  const others = rows.filter((p) => !p.isConverter);

  const ids = Object.keys(companies).map(Number);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {ids.length > 1 ? (
        <div className="max-w-xs">
          <Field id="converters-company" label={t('company')}>
            <Select
              value={String(entityId)}
              onChange={(e) => {
                router.push(`/converters?company=${e.currentTarget.value}` as Route);
              }}
            >
              {ids.map((id) => (
                <option key={id} value={id}>
                  {companies[id]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState message={inTeam ? t('empty') : common('notInTeam')} />
      ) : (
        <>
          <Section title={t('takers')}>
            {takers.length === 0 ? (
              <p className="text-text-muted">{t('noTakers')}</p>
            ) : (
              <PlainTable
                caption={t('caption')}
                columns={columns}
                rows={takers}
                rowKey={(p) => p.userId}
                actions={actions}
              />
            )}
          </Section>
          {others.length === 0 ? null : (
            <Fold title={t('others')} count={others.length} open={takers.length === 0}>
              <PlainTable
                caption={t('others')}
                columns={otherColumns}
                rows={others}
                rowKey={(p) => p.userId}
                actions={actions}
              />
            </Fold>
          )}
        </>
      )}
      <Dialog
        open={editing !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) closeEdit();
        }}
      >
        {editing === undefined ? null : (
          <DialogContent
            closeLabel={common('close')}
            returnFocusTo={() => [places.get(editing.userId)]}
          >
            <div ref={boxes} {...guard.boxes}>
              <ProfileForm
                person={editing}
                entityId={entityId}
                onCancel={closeEdit}
                onDone={(saved) => {
                  guard.saved();
                  setRows((all) =>
                    all.map((p) =>
                      p.userId === saved.userId
                        ? {
                            ...p,
                            isConverter: saved.isConverter,
                            maxOpen: saved.maxOpen,
                            languages: saved.languages,
                            segments: saved.segments,
                          }
                        : p,
                    ),
                  );
                  setEditing(undefined);
                  toast.success(t('dialog.done', { name: editing.name }));
                }}
              />
            </div>
          </DialogContent>
        )}
      </Dialog>
      <Dialog
        open={moving !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) setMoving(undefined);
        }}
      >
        {moving === undefined ? null : (
          <DialogContent
            closeLabel={common('close')}
            returnFocusTo={() => [places.get(moving.userId)]}
          >
            <MoveLeadsForm
              user={{ id: moving.userId, displayName: moving.name }}
              offered={[{ id: entityId, name: companies[entityId] ?? String(entityId) }]}
              onCancel={() => {
                setMoving(undefined);
              }}
              onDone={(result) => {
                setMoving(undefined);
                toast.success(moveNotice(result, moving.name));
              }}
            />
          </DialogContent>
        )}
      </Dialog>
      {guard.question}
    </div>
  );
}

function toggled<T extends string>(list: readonly T[], value: T, on: boolean): T[] {
  return on ? [...list.filter((x) => x !== value), value] : list.filter((x) => x !== value);
}

function ProfileForm({
  person,
  entityId,
  onDone,
  onCancel,
}: {
  person: CallerProfilePersonDto;
  entityId: number;
  onDone: (saved: {
    userId: string;
    isConverter: boolean;
    maxOpen: number | null;
    languages: Language[];
    segments: Segment[];
  }) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('converters');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(saveCallerProfile);
  const { fieldError, formFailure } = useFieldFailure(failure, ['maxOpen']);
  const [isConverter, setIsConverter] = useState(person.isConverter);
  const [maxOpen, setMaxOpen] = useState(person.maxOpen === null ? '' : String(person.maxOpen));
  const [wrong, setWrong] = useState(false);
  const commaWords = useCommaWords();
  const [languages, setLanguages] = useState<Language[]>(person.languages);
  const [segments, setSegments] = useState<Segment[]>(person.segments);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const cap = withoutCommas(maxOpen);
    const reads = cap !== undefined && /^\d*$/.test(cap);
    setWrong(!reads);
    if (!reads) return;
    run(
      {
        entityId,
        userId: person.userId,
        isConverter,
        maxOpen: cap === '' ? null : Number(cap),
        languages,
        segments,
      },
      (saved) => {
        onDone(saved);
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('dialog.title', { name: person.name })}</DialogTitle>
        <DialogDescription>{t('dialog.intro')}</DialogDescription>
      </DialogHeader>
      <label className="max-md:min-h-control-phone flex items-center gap-2">
        <input
          type="checkbox"
          className={tickClasses}
          checked={isConverter}
          onChange={(e) => {
            setIsConverter(e.currentTarget.checked);
          }}
        />
        {t('dialog.isConverter')}
      </label>
      <Field
        id="converter-max-open"
        label={t('dialog.maxOpen')}
        helper={t('dialog.maxOpenHelper')}
        error={
          wrong ? (commaWords(maxOpen, true) ?? common('number.whole')) : fieldError('maxOpen')
        }
      >
        <Input
          inputMode="numeric"
          autoComplete="off"
          value={maxOpen}
          onChange={(e) => {
            setMaxOpen(e.currentTarget.value);
            setWrong(false);
          }}
        />
      </Field>
      <fieldset className="flex flex-col gap-1">
        <legend className="font-medium">{t('dialog.languages')}</legend>
        <p className="text-text-muted text-body-dense">{t('dialog.takesAllHelper')}</p>
        {CUSTOMER_LANGUAGES.map((language) => (
          <label key={language} className="max-md:min-h-control-phone flex items-center gap-2">
            <input
              type="checkbox"
              className={tickClasses}
              checked={languages.includes(language)}
              onChange={(e) => {
                setLanguages((all) => toggled(all, language, e.currentTarget.checked));
              }}
            />
            {t(`language.${language}`)}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-1">
        <legend className="font-medium">{t('dialog.segments')}</legend>
        <p className="text-text-muted text-body-dense">{t('dialog.takesAllHelper')}</p>
        {SEGMENTS.map((segment) => (
          <label key={segment} className="max-md:min-h-control-phone flex items-center gap-2">
            <input
              type="checkbox"
              className={tickClasses}
              checked={segments.includes(segment)}
              onChange={(e) => {
                setSegments((all) => toggled(all, segment, e.currentTarget.checked));
              }}
            />
            {t(`segment.${segment}`)}
          </label>
        ))}
      </fieldset>
      <FailureMessage failure={formFailure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {t('dialog.submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}
