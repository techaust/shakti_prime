'use client';

import type { AttendanceSiteDto, AttendanceSiteKind } from '@shakti/contracts';
import { Button, Field, Input } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { NoticeBand } from '@shakti/ui/notice-band';
import { NumberStepper } from '@shakti/ui/number-stepper';
import { numberProblem } from '@shakti/ui/number-value';
import { RadioField } from '@shakti/ui/radio-field';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { setAttendanceSite } from '../../actions/attendance';
import { ATTENDANCE_SITE_KINDS } from '../../screens/contract-values';
import { placeOnMap, placeText, readPlace, type ReadPlace } from '../../screens/office-place';
import type { CompanyInView } from '../../screens/setting-company';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useSettingValues } from './setting-lists';
import { FormNote, goToProblem, MapLink, SettingForm } from './setting-parts';

/** The least and the most a check-in may be away (`ATTENDANCE_RADIUS_MIN_M`, `…_MAX_M`). */
const WITHIN = { min: 10, max: 5000 } as const;

/**
 * An office's or a hub's form (`hr.attendance.site.set`). Its place is one box that takes the two
 * numbers as a map app copies them: the page says what it read, with a link to see it on a map,
 * catches two numbers the wrong way round, and asks about a place outside India.
 */
export function OfficeForm({
  site: given,
  company,
  defaultRadius,
  back,
  onClose,
  onChangedMeanwhile,
  onSaved,
}: {
  site: AttendanceSiteDto | undefined;
  company: CompanyInView;
  defaultRadius: number;
  back: { href: Route; label: string };
  onClose: () => void;
  /** Another changed the row since: the list reads it again, for the way back to it. */
  onChangedMeanwhile: () => void;
  onSaved: (site: AttendanceSiteDto) => void;
}) {
  const t = useTranslations('hr.attendance.offices.form');
  const kinds = useTranslations('hr.attendance.offices.kinds');
  // The row as it was opened, which a save says it was read as, whatever the list shows since.
  const [site] = useState(given);
  const { run, pending, failure } = useCommand(setAttendanceSite);
  const { fieldError, formFailure } = useFieldFailure(failure, ['name', 'lat', 'lng', 'radiusM']);
  const { values, first, set, changes } = useSettingValues<{
    name: string;
    kind: AttendanceSiteKind;
    place: string;
    within: number | null;
  }>({
    name: site?.name ?? '',
    kind: site?.kind ?? 'office',
    place: site === undefined ? '' : placeText(site),
    within: site?.radiusM ?? defaultRadius,
  });
  const [tried, setTried] = useState(false);
  // What is wrong with the numbers is said once the box is left: they may still be typed.
  const [left, setLeft] = useState(false);
  const [sure, setSure] = useState(false);
  const read = readPlace(values.place);
  const moved = values.place !== first.place || values.within !== first.within;
  const placeProblem = placeIsWrong(read, sure);
  const problems = {
    'office-name': values.name.trim() === '' ? t('nameMissing') : undefined,
    'office-place': placeProblem === undefined ? undefined : t(placeProblem),
    // The box hands over what is typed, one outside the range too.
    'office-within':
      values.within === null || numberProblem(values.within, { ...WITHIN, decimals: 0 })
        ? t('withinWrong', WITHIN)
        : undefined,
  };
  const placeSaid =
    tried || read.kind === 'link' || (left && read.kind !== 'empty' && !('lat' in read))
      ? problems['office-place']
      : undefined;
  // Steps of ten metres; a distance that is no whole ten keeps its own metres.
  const step = (first.within ?? defaultRadius) % 10 === 0 ? 10 : 1;

  function submit() {
    setTried(true);
    if (goToProblem(problems) || !('lat' in read) || values.within === null) return;
    run(
      {
        ...(site === undefined ? {} : { id: site.id, expectedUpdatedAt: site.updatedAt }),
        entityId: company.id,
        name: values.name.trim(),
        kind: values.kind,
        lat: read.lat,
        lng: read.lng,
        radiusM: values.within,
        archived: site !== undefined && site.archivedAt !== null,
      },
      onSaved,
      {
        onFailed: ({ error }) => {
          if (error === 'hr_setting_changed_meanwhile') onChangedMeanwhile();
        },
      },
    );
  }

  return (
    <SettingForm
      title={site === undefined ? t('addTitle') : t('changeTitle', { name: site.name })}
      description={t('forCompany', { company: company.name })}
      back={back}
      changes={changes}
      pending={pending}
      submitLabel={t('submit')}
      failure={formFailure}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field
        id="office-name"
        label={t('name')}
        error={(tried ? problems['office-name'] : undefined) ?? fieldError('name')}
      >
        <Input
          autoComplete="off"
          maxLength={120}
          value={values.name}
          onChange={(event) => {
            set({ name: event.currentTarget.value });
          }}
        />
      </Field>
      <RadioField
        legend={t('kind')}
        name="office-kind"
        look="chips"
        value={values.kind}
        onValueChange={(kind) => {
          set({ kind });
        }}
        options={ATTENDANCE_SITE_KINDS.map((kind) => ({ value: kind, label: kinds(kind) }))}
      />
      <div className="flex min-w-0 flex-col gap-2.5">
        <Field
          id="office-place"
          label={t('place')}
          helper={t('placeHelper')}
          error={placeSaid ?? fieldError('lat') ?? fieldError('lng')}
        >
          <Input
            autoComplete="off"
            spellCheck={false}
            placeholder={t('example')}
            maxLength={200}
            value={values.place}
            onChange={(event) => {
              set({ place: event.currentTarget.value });
              setLeft(false);
              setSure(false);
            }}
            onBlur={() => {
              setLeft(true);
            }}
          />
        </Field>
        <div role="status" className="flex min-w-0 flex-col gap-2.5 empty:-mt-2.5">
          {read.kind === 'place' ? (
            <p>
              <span className="tabular-nums">
                {t('read', { north: read.lat.toFixed(6), east: read.lng.toFixed(6) })}
              </span>
              {'. '}
              <OnMap place={read} />
              {'. '}
              <span className="text-text-muted">{t('look')}</span>
            </p>
          ) : null}
          {read.kind === 'swapped' ? (
            <NoticeBand
              tone="plain"
              title={t('swapped')}
              detail={t('swappedDetail', { place: placeText(read) })}
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    set({ place: placeText(read) });
                    document.getElementById('office-place')?.focus();
                  }}
                >
                  {t('swap')}
                </Button>
              }
            />
          ) : null}
          {read.kind === 'outside_india' ? (
            <>
              <NoticeBand
                tone="plain"
                title={t('outside')}
                detail={
                  <>
                    {t('outsideDetail')} <OnMap place={read} />
                  </>
                }
              />
              <CheckField
                label={t('outsideSure')}
                checked={sure}
                onChange={(event) => {
                  setSure(event.currentTarget.checked);
                }}
              />
            </>
          ) : null}
        </div>
      </div>
      <Field
        id="office-within"
        label={t('within')}
        helper={t('withinHelper', WITHIN)}
        error={(tried ? problems['office-within'] : undefined) ?? fieldError('radiusM')}
      >
        <NumberStepper
          value={values.within}
          onValueChange={(within) => {
            set({ within });
          }}
          min={WITHIN.min}
          max={WITHIN.max}
          step={step}
          unit={t('metres')}
          lessLabel={t('less', { count: step })}
          moreLabel={t('more', { count: step })}
        />
      </Field>
      <FormNote>
        {site !== undefined && moved ? (
          <NoticeBand tone="plain" title={t('moved')} detail={t('movedDetail')} />
        ) : null}
      </FormNote>
    </SettingForm>
  );
}

function OnMap({ place }: { place: { lat: number; lng: number } }) {
  const t = useTranslations('hr.attendance.offices.form');
  return (
    <MapLink
      href={placeOnMap(place)}
      className="text-accent-text font-medium underline underline-offset-4"
    >
      {t('seeOnMap')}
    </MapLink>
  );
}

/** Why the two numbers cannot be saved as they stand, by its sentence's key. */
function placeIsWrong(read: ReadPlace, sure: boolean) {
  switch (read.kind) {
    case 'place':
      return undefined;
    case 'outside_india':
      return sure ? undefined : 'outsideMissing';
    case 'swapped':
      return 'swappedMissing';
    case 'empty':
      return 'missing';
    case 'one_number':
      return 'oneNumber';
    case 'no_such_place':
      return 'noSuchPlace';
    case 'link':
      return 'mapLink';
    case 'unreadable':
      return 'unreadable';
  }
}
