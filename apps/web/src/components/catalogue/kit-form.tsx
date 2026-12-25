'use client';

import type { KitAsRead, KitDetailDto } from '@shakti/contracts';
import { Button, Field, Input, toast } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type SyntheticEvent } from 'react';
import { createKit, getKit, updateKit } from '../../actions/catalogue';
import { kitQuantity } from '../../screens/catalogue';
import { kindHref, recordHref, type ItemsBase } from '../../screens/prices';
import { sameRecord, useSetsWhatStands } from '../sales-lists/after-lost';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { mayBeSaved } from '../screens/settle';
import { useAsRead } from '../screens/use-as-read';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { FollowingInput } from './following';
import { Part } from './form-part';
import { ItemPicker } from './item-picker';
import { useFormChanges } from './use-form-changes';
import { useCatalogueText } from './use-spec-text';

const FIELDS = ['sku', 'name'] as const;

type Line = KitAsRead['components'][number];

/** What a kit holds that its form saves, as the kit held it. */
const kitAsRead = (kit: KitDetailDto | undefined): KitAsRead => ({
  sku: kit?.sku ?? '',
  name: kit?.name ?? '',
  components:
    kit?.components.map(({ itemId, sku, name, unit, qty }) => ({ itemId, sku, name, unit, qty })) ??
    [],
});

/** The form's own id, by which Save in the header sends it. */
const FORM = 'kit-form';

/**
 * The page that adds a kit, or edits one: its code, its name and its items with how many of each,
 * saved as a set.
 */
export function KitForm({ kit, base }: { kit?: KitDetailDto; base: ItemsBase }) {
  const t = useTranslations('catalogue.kitForm');
  const words = useTranslations('catalogue');
  const common = useTranslations('common');
  const router = useRouter();
  const text = useCatalogueText();
  const create = useCommand(createKit);
  const update = useSetsWhatStands(updateKit);
  const { pending, failure } = kit === undefined ? create : update;
  // What stood as the form was opened, or as a refused save was told since. What nobody changed here
  // follows it, so that saving again puts back nothing of what a colleague changed.
  const [opened] = useState(() => kitAsRead(kit));
  const { seen, changed, otherFailure } = useAsRead<KitAsRead>(opened, update.failure, {
    sku: { label: t('sku'), show: (sku) => sku },
    name: { label: t('name'), show: (name) => name },
    components: {
      label: t('parts.holds'),
      show: (components) => (
        <ul>
          {components.map((c) => (
            <li key={c.itemId}>
              {t('line', { name: c.name, quantity: text.quantity(c.unit, Number(c.qty)) })}
            </li>
          ))}
        </ul>
      ),
    },
  });
  const { fieldError, formFailure } = useFieldFailure(
    kit === undefined ? failure : otherFailure,
    FIELDS,
  );
  const left = new Set(kit?.components.filter((c) => !c.itemActive).map((c) => c.itemId));
  const standing = seen.components.filter((c) => !left.has(c.itemId));
  const [chosen, setChosen] = useState<Line[]>();
  const lines = chosen ?? standing;
  const setLines = (change: (all: Line[]) => Line[]) => {
    setChosen((all) => change(all ?? standing));
  };
  const [linesWrong, setLinesWrong] = useState<'noComponents' | 'quantityWrong' | undefined>();
  const linesProblemId = useId();
  const commaWords = useCommaWords();
  const commaSaid = lines.map((l) => commaWords(l.qty)).find((said) => said !== undefined);
  const pickerRef = useRef<HTMLDivElement>(null);
  const { form, changes: boxes, onInput } = useFormChanges(JSON.stringify(seen));
  const held = (all: readonly Pick<Line, 'itemId' | 'qty'>[]) =>
    JSON.stringify(all.map((l) => [l.itemId, l.qty]));
  // What the kit holds is one change, however many lines of it moved.
  const changes = boxes + (held(lines) === held(standing) ? 0 : 1);
  // After a lost answer the old details typed back are a change too.
  const guard = useLeaveGuard(changes > 0 || (failure !== undefined && mayBeSaved(failure)));
  const back =
    kit === undefined
      ? { href: kindHref(base, 'kits'), label: words('views.kits') }
      : { href: recordHref(base, 'kits', kit.id), label: kit.name };

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    if (lines.length === 0) {
      setLinesWrong('noComponents');
      return;
    }
    const components = lines.map((l) => ({ itemId: l.itemId, qty: kitQuantity(l.qty) }));
    if (components.some((c) => c.qty === undefined)) {
      setLinesWrong('quantityWrong');
      return;
    }
    setLinesWrong(undefined);
    const input = {
      sku: formText(data, 'sku'),
      name: formText(data, 'name'),
      components: components.map((c) => ({ itemId: c.itemId, qty: c.qty ?? '' })),
    };
    const done = (saved: KitDetailDto) => {
      toast.success(
        kit === undefined ? t('created', { name: saved.name }) : t('saved', { name: saved.name }),
      );
      router.push(recordHref(base, 'kits', saved.id));
    };
    if (kit === undefined) create.run(input, done);
    else {
      update.run(
        { kitId: kit.id, ...input, seen },
        {
          onDone: done,
          readAgain: () => {
            router.refresh();
          },
          read: () => getKit({ kitId: kit.id }),
          stands: sameRecord,
        },
      );
    }
  }

  return (
    <FormPage
      title={kit === undefined ? t('createTitle') : t('editTitle', { name: kit.name })}
      description={t('intro')}
      back={back}
      changes={changes}
      cancel={
        <Button asChild variant="secondary">
          <Link href={back.href}>{common('cancel')}</Link>
        </Button>
      }
      failure={<FailureMessage failure={formFailure} />}
      save={
        <Button type="submit" form={FORM} pending={pending}>
          {t('submit')}
        </Button>
      }
    >
      <form
        ref={form}
        id={FORM}
        onSubmit={submit}
        onInput={onInput}
        className="flex flex-col gap-8"
        noValidate
      >
        <Part title={t('parts.what')}>
          <Field id="kit-sku" label={t('sku')} helper={t('skuHelper')} error={fieldError('sku')}>
            <FollowingInput
              name="sku"
              required
              maxLength={40}
              autoComplete="off"
              autoCapitalize="characters"
              stands={seen.sku}
            />
          </Field>
          <Field
            id="kit-name"
            label={t('name')}
            helper={t('nameHelper')}
            error={fieldError('name')}
          >
            <FollowingInput
              name="name"
              required
              maxLength={120}
              autoComplete="off"
              stands={seen.name}
            />
          </Field>
        </Part>
        <Part title={t('parts.holds')}>
          {lines.length === 0 ? null : (
            <ul className="flex flex-col gap-2">
              {lines.map((l) => (
                <li
                  key={l.itemId}
                  className="border-border flex flex-wrap items-center gap-3 rounded-md border px-3 py-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words">{l.name}</span>
                    <span className="text-text-muted text-body-dense block">
                      {l.sku} · {text.unit(l.unit)}
                    </span>
                  </span>
                  <Input
                    aria-label={t('quantity', { name: l.name })}
                    aria-describedby={linesWrong === undefined ? undefined : linesProblemId}
                    inputMode="decimal"
                    autoComplete="off"
                    value={l.qty}
                    className="w-24 tabular-nums"
                    onChange={(e) => {
                      const qty = e.currentTarget.value;
                      setLines((all) =>
                        all.map((x) => (x.itemId === l.itemId ? { ...x, qty } : x)),
                      );
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t('removeItem', { name: l.name })}
                    onClick={() => {
                      setLines((all) => all.filter((x) => x.itemId !== l.itemId));
                      pickerRef.current?.querySelector('input')?.focus();
                    }}
                  >
                    {t('remove')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {linesWrong === undefined ? null : (
            <p id={linesProblemId} role="alert" className="text-danger">
              {(linesWrong === 'quantityWrong' ? commaSaid : undefined) ?? t(linesWrong)}
            </p>
          )}
          <div ref={pickerRef}>
            <ItemPicker
              id="kit-find-item"
              label={t('find')}
              helper={t('findHelper')}
              noneFound={t('noneFound')}
              chooseLabel={t('add')}
              chooseFor={(item) => t('addItem', { name: item.name })}
              exclude={lines.map((l) => l.itemId)}
              onChoose={(item) => {
                setLines((all) => [
                  ...all,
                  { itemId: item.id, name: item.name, sku: item.sku, unit: item.unit, qty: '1' },
                ]);
                setLinesWrong(undefined);
              }}
            />
          </div>
        </Part>
        {changed === undefined ? null : <ChangedFacts {...changed} />}
      </form>
      {guard.question}
    </FormPage>
  );
}
