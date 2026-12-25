'use client';

import type { ItemDetailDto, ItemPackDto, ItemVendorDto, VendorDto } from '@shakti/contracts';
import {
  DateInput,
  Field,
  Input,
  Select,
  Uploader,
  type UploadControls,
  type UploadResult,
} from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { withoutCommas } from '@shakti/ui/commas';
import { useTranslations } from 'next-intl';
import { useRef, useState, type SyntheticEvent } from 'react';
import { getItem } from '../../actions/catalogue';
import { recordVendorQuote } from '../../actions/procurement';
import { fileTypeKey, sizeParts } from '../../screens/files';
import { formatQty } from '../../screens/inventory';
import { rateFromTyped } from '../../screens/typed-rate';
import { useSayError } from '../../i18n/use-error-words';
import { sendFile } from '../files/send-file';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, useQuery } from '../screens/use-command';
import { FormDialog, type OpenedForm } from './form-dialog';
import { ItemSearch, type FoundItem } from './item-search';

/**
 * A company a quote may be recorded for: one the person holds both grants in, or the group
 * (`entityId: null`) when the request covers every company. Worked out on the server.
 */
export interface QuoteCompany {
  entityId: number | null;
  name: string;
}

const FIELDS = ['rate', 'moq', 'leadTimeDays', 'validFrom', 'validUntil', 'fileId'] as const;

/** The pack an item was shown in; none before one is chosen, or while it is read. */
interface ShownPack {
  itemId: string;
  unit: ItemPackDto['unit'] | null;
  factor: string | null;
}
const NO_PACK = { unit: null, factor: null };

type Problem = 'item' | 'rate' | 'moq' | 'leadTime' | 'validFrom' | 'validUntil' | 'order';

/**
 * Records a supplier's quote: the item, the company it was given to (or the whole group), the
 * rate per unit before GST, the minimum order, the delivery time and the dates it holds, with the
 * quote document uploaded as a `vendor_quote` file of the company. The rate and the smallest order
 * are for the pack the item is bought in, said beside their boxes: one changed in the catalogue
 * meanwhile is told, and both boxes are empty again.
 */
export function QuoteFormDialog({
  vendor,
  items,
  itemId: about,
  companies,
  uploadLimit,
  onDone,
  ...dialog
}: OpenedForm & {
  vendor: VendorDto;
  items: readonly ItemVendorDto[];
  /** The item the quote is about, when the person came from it. */
  itemId?: string | undefined;
  companies: readonly QuoteCompany[];
  uploadLimit: { contentTypes: readonly string[]; maxBytes: number };
}) {
  const t = useTranslations('procurement.quoteForm');
  const files = useTranslations('files');
  const sayError = useSayError();
  const many = useTranslations('procurement.units');
  const each = useTranslations('procurement.perUnit');
  const { run, pending, failure } = useCommand(recordVendorQuote);
  const [itemId, setItemId] = useState<string>(
    about ?? (items.length === 1 ? (items[0]?.itemId ?? '') : ''),
  );
  const [picked, setPicked] = useState<FoundItem | undefined>();
  const [company, setCompany] = useState<string>(String(companies[0]?.entityId ?? ''));
  const [problem, setProblem] = useState<Problem | undefined>();
  const [fileId, setFileId] = useState<string | undefined>();
  const [uploading, setUploading] = useState(false);
  const recorded = useRef<string | undefined>(undefined);

  // The pack each item was shown in as the form opened; of one found by the search, as it was found.
  const [opened] = useState(items);
  const look = useQuery<ItemDetailDto>();
  const [found, setFound] = useState<{ itemId: string; pack: ItemPackDto }>();
  const listed = opened.find((item) => item.itemId === itemId);
  const shownPack: ItemPackDto | undefined =
    listed !== undefined
      ? { unit: listed.unit, factor: listed.unitFactor }
      : picked !== undefined && found?.itemId === picked.id
        ? found.pack
        : undefined;
  // The item stands among the facts, so that what was told of one is never sent for another.
  const page = { itemId: picked?.id ?? itemId, ...(shownPack ?? NO_PACK) };
  const { seen, changed, otherFailure } = useAsRead<ShownPack>(page, failure, {
    itemId: { label: t('item') },
    unit: { label: t('pack'), show: (unit) => (unit === null ? null : many(unit)) },
    factor: {
      label: t('packHolds'),
      show: (factor) => (factor === null ? null : formatQty(factor)),
    },
  });
  const { fieldError, formFailure } = useFieldFailure(
    otherFailure ?? (picked === undefined ? undefined : look.failure),
    FIELDS,
  );
  const { unit, factor } = seen;
  // Boxes written for another pack are made anew, so that nothing of it is saved for this one. What
  // was typed while the item's pack was still being read stays: it had none beside it before. The
  // unit keeps its place beside each box meanwhile, since a field without one is built another way.
  const pack = unit === null ? undefined : `${unit} ${factor ?? ''}`;
  const [written, setWritten] = useState({ pack, anew: 0 });
  if (pack !== undefined && pack !== written.pack) {
    setWritten({ pack, anew: written.anew + Number(written.pack !== undefined) });
  }
  const readPack = (item: FoundItem) => {
    look.load(
      () => getItem({ itemId: item.id }),
      ({ unit: stocked, purchaseUnit, purchaseUnitFactor }) => {
        setFound({
          itemId: item.id,
          pack: {
            unit: purchaseUnit ?? stocked,
            factor: Number(purchaseUnitFactor ?? '1').toFixed(3),
          },
        });
      },
    );
  };
  const [only] = companies.length === 1 ? companies : [];
  const entityId = company === 'null' || company === '' ? null : Number(company);
  // The document is stored in the quote's company; a group quote's in the first company listed.
  const storeIn = entityId ?? companies.find((c) => c.entityId !== null)?.entityId ?? undefined;

  const types = new Intl.ListFormat('en-IN', { type: 'disjunction' }).format(
    uploadLimit.contentTypes.flatMap((type) => {
      const key = fileTypeKey(type);
      return key === undefined ? [] : [files(`shortTypes.${key}`)];
    }),
  );
  const size = sizeParts(uploadLimit.maxBytes);
  const sizeText = files(`size.${size.unit}`, { value: size.value });

  async function upload(file: File, controls: UploadControls): Promise<UploadResult> {
    recorded.current = undefined;
    setFileId(undefined);
    setUploading(true);
    let result: UploadResult | undefined;
    try {
      if (storeIn === undefined)
        return { status: 'failed', message: t('noCompany'), canRetry: false };
      result = await sendFile(
        file,
        { entityId: storeIn, purpose: 'vendor_quote' },
        controls,
        {
          checking: files('uploader.checking'),
          checkingLong: t('checkingLong'),
          ready: t('ready'),
          failed: files('uploader.failed'),
          error: sayError,
        },
        (id) => {
          recorded.current = id;
        },
      );
      return result;
    } finally {
      const kept = !controls.signal.aborted && result !== undefined && result.status !== 'failed';
      setFileId(kept ? recorded.current : undefined);
      setUploading(false);
    }
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || uploading || look.pending) return;
    const data = new FormData(e.currentTarget);
    const chosen = picked?.id ?? itemId;
    const rate = rateFromTyped(formText(data, 'rate'));
    const moqText = withoutCommas(formText(data, 'moq').replaceAll(/\s/g, ''));
    const leadText = formText(data, 'leadTimeDays').trim();
    const validFrom = formText(data, 'validFrom');
    const validUntil = formText(data, 'validUntil');
    const wrong: Problem | undefined =
      chosen === ''
        ? 'item'
        : rate === undefined
          ? 'rate'
          : moqText === undefined || !/^(\d{1,9}(\.\d{1,3})?)?$/.test(moqText)
            ? 'moq'
            : leadText !== '' && !/^\d{1,3}$/.test(leadText)
              ? 'leadTime'
              : validFrom === ''
                ? 'validFrom'
                : validUntil === ''
                  ? 'validUntil'
                  : validUntil < validFrom
                    ? 'order'
                    : undefined;
    setProblem(wrong);
    if (wrong !== undefined || rate === undefined || moqText === undefined) return;
    if (unit === null || factor === null) {
      // How the item is bought could not be read before; the rate is not saved without it.
      if (picked !== undefined) readPack(picked);
      return;
    }
    run(
      {
        vendorId: vendor.id,
        itemId: chosen,
        entityId,
        rate,
        moq: moqText === '' ? null : moqText,
        leadTimeDays: leadText === '' ? null : Number(leadText),
        validFrom,
        validUntil,
        fileId: fileId ?? null,
        seen: { unit, factor },
      },
      (saved) => {
        onDone(t('saved', { item: saved.itemName, name: vendor.name }));
      },
    );
  }

  return (
    <FormDialog
      {...dialog}
      title={t('title', { name: vendor.name })}
      intro={t('intro')}
      submitLabel={t('submit')}
      pending={pending || uploading || look.pending}
      changed={picked !== undefined || fileId !== undefined}
      onSubmit={submit}
    >
      {items.length > 0 ? (
        <Field
          id="quote-item"
          label={t('item')}
          error={problem === 'item' ? t('itemMissing') : undefined}
        >
          <Select
            value={itemId}
            onChange={(e) => {
              setItemId(e.currentTarget.value);
            }}
          >
            <option value="">{t('chooseItem')}</option>
            {items.map((i) => (
              <option key={i.itemId} value={i.itemId}>
                {i.itemName}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        <ItemSearch
          id="quote-item-search"
          item={picked}
          onItemChange={(item) => {
            setPicked(item);
            setWritten(({ anew }) => ({ pack: undefined, anew }));
            if (item !== undefined) readPack(item);
          }}
          error={problem === 'item' && picked === undefined ? t('itemMissing') : undefined}
        />
      )}
      {only === undefined ? (
        <Field id="quote-company" label={t('company')} helper={t('companyHelper')}>
          <Select
            value={company}
            onChange={(e) => {
              setCompany(e.currentTarget.value);
              // A document is stored in one company: a new choice asks for it again (review L2).
              recorded.current = undefined;
              setFileId(undefined);
            }}
          >
            {companies.map((c) => (
              <option key={String(c.entityId)} value={String(c.entityId)}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        <p>{t('onlyCompany', { company: only.name })}</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="quote-rate"
          label={t('rate')}
          actions={<span className="text-text-muted">{unit === null ? null : each(unit)}</span>}
          error={problem === 'rate' ? t('rateWrong') : fieldError('rate')}
        >
          <Input
            key={written.anew}
            name="rate"
            inputMode="decimal"
            maxLength={20}
            autoComplete="off"
            className="tabular-nums"
          />
        </Field>
        <Field
          id="quote-moq"
          label={t('moq')}
          helper={t('moqHelper')}
          actions={<span className="text-text-muted">{unit === null ? null : many(unit)}</span>}
          error={problem === 'moq' ? t('moqWrong') : fieldError('moq')}
        >
          <Input
            key={written.anew}
            name="moq"
            inputMode="decimal"
            maxLength={14}
            autoComplete="off"
            className="tabular-nums"
          />
        </Field>
      </div>
      <Field
        id="quote-lead-time"
        label={t('leadTime')}
        helper={t('leadTimeHelper')}
        error={problem === 'leadTime' ? t('leadTimeWrong') : fieldError('leadTimeDays')}
      >
        <Input
          name="leadTimeDays"
          inputMode="numeric"
          maxLength={3}
          autoComplete="off"
          defaultValue={vendor.leadTimeDays?.toString() ?? ''}
          className="tabular-nums"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="quote-valid-from"
          label={t('validFrom')}
          error={problem === 'validFrom' ? t('dateWrong') : fieldError('validFrom')}
        >
          <DateInput name="validFrom" />
        </Field>
        <Field
          id="quote-valid-until"
          label={t('validUntil')}
          error={
            problem === 'validUntil'
              ? t('dateWrong')
              : problem === 'order'
                ? t('orderWrong')
                : fieldError('validUntil')
          }
        >
          <DateInput name="validUntil" />
        </Field>
      </div>
      <Uploader
        key={company}
        id={`quote-document-${vendor.id}`}
        label={t('document')}
        hint={`${t('documentHelper')} ${files('uploader.limits', { types, size: sizeText })}`}
        accept={uploadLimit.contentTypes}
        maxBytes={uploadLimit.maxBytes}
        text={{
          choose: files('uploader.choose'),
          drop: files('uploader.drop'),
          cancel: files('uploader.cancel'),
          retry: files('uploader.retry'),
          started: files('uploader.started'),
          halfway: files('uploader.halfway'),
          cancelled: files('uploader.cancelled'),
          failed: files('uploader.failed'),
          wrongType: files('uploader.wrongType', { types }),
          tooLarge: files('uploader.tooLarge', { size: sizeText }),
          empty: files('uploader.empty'),
        }}
        upload={upload}
      />
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      <FailureMessage failure={formFailure} />
    </FormDialog>
  );
}
