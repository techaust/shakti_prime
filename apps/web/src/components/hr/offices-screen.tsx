'use client';

import type { AttendanceSiteDto, AttendanceSiteKind } from '@shakti/contracts';
import {
  Button,
  DataGrid,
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
  type DataGridColumn,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SyntheticEvent } from 'react';
import { setAttendanceSite } from '../../actions/attendance';
import { officesHref } from '../../screens/attendance';
import { ATTENDANCE_SITE_KINDS } from '../../screens/contract-values';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

// The question before an office is archived loads when it is first asked.
const ConfirmDialog = dynamic(
  () => import('../screens/confirm-dialog').then((m) => m.ConfirmDialog),
  { loading: () => null },
);

/** The narrowest and widest geofence (`ATTENDANCE_RADIUS_MIN_M`, `ATTENDANCE_RADIUS_MAX_M`). */
const RADIUS_MIN = 10;
const RADIUS_MAX = 5000;

interface Editing {
  site: AttendanceSiteDto | undefined;
  returnFocusTo: ReturnFocusTo;
}

/**
 * HR › Offices (HR2, docs/03-roadmap-appendix/phase5.md §7.4): a company's offices and hubs, where
 * an office check-in is measured from, through F4's `hr.attendance.site.set`. Until one is set,
 * every office check-in waits for review. Archiving one asks first, since check-ins there then wait.
 */
export function OfficesScreen({
  entityId,
  companies,
  sites,
  defaultRadius,
}: {
  entityId: number;
  companies: Readonly<Record<number, string>>;
  sites: readonly AttendanceSiteDto[];
  defaultRadius: number;
}) {
  const t = useTranslations('hr.attendance.offices');
  const hr = useTranslations('hr');
  const common = useTranslations('common');
  const router = useRouter();
  const editButtons = useFocusTargets<string>();
  const archiveButtons = useFocusTargets<string>();
  const [archiving, setArchiving] = useState<AttendanceSiteDto | undefined>();
  const archive = useCommand(setAttendanceSite, archiving?.id);
  const addButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState<Editing | undefined>();
  const ids = Object.keys(companies).map(Number);

  /** Archives an office in use, or brings an archived one back. */
  function changeUse(s: AttendanceSiteDto) {
    archive.run(
      {
        id: s.id,
        entityId: s.entityId,
        name: s.name,
        kind: s.kind,
        lat: s.lat,
        lng: s.lng,
        radiusM: s.radiusM,
        archived: s.archivedAt === null,
      },
      () => {
        // Only this office's question: another may be open by the time one is brought back.
        setArchiving((asked) => (asked?.id === s.id ? undefined : asked));
        toast.success(s.archivedAt === null ? t('archived') : t('restored'));
        router.refresh();
      },
    );
  }

  const columns: DataGridColumn<AttendanceSiteDto>[] = [
    { id: 'name', header: t('columns.name'), primary: true, cell: (s) => s.name },
    { id: 'kind', header: t('columns.kind'), cell: (s) => t(`kinds.${s.kind}`) },
    {
      id: 'radius',
      header: t('columns.radius'),
      numeric: true,
      cell: (s) => t('metres', { count: s.radiusM }),
    },
    {
      id: 'point',
      header: t('columns.point'),
      cell: (s) => t('point', { lat: s.lat.toFixed(6), lng: s.lng.toFixed(6) }),
    },
    {
      id: 'state',
      header: t('columns.state'),
      cell: (s) => (
        <StatusBadge tone={s.archivedAt === null ? 'success' : 'neutral'}>
          {s.archivedAt === null ? hr('inUse') : hr('archived')}
        </StatusBadge>
      ),
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('columns.actions')}</span>,
      align: 'end',
      cell: (s) => (
        <span className="flex justify-end gap-2">
          <Button
            ref={editButtons.ref(s.id)}
            variant="ghost"
            size="sm"
            aria-label={t('editLabel', { name: s.name })}
            onClick={() => {
              setEditing({ site: s, returnFocusTo: () => [editButtons.get(s.id)] });
            }}
          >
            {t('edit')}
          </Button>
          <Button
            ref={archiveButtons.ref(s.id)}
            variant="ghost"
            size="sm"
            pending={s.archivedAt !== null && archive.pending}
            aria-label={
              s.archivedAt === null
                ? t('archiveLabel', { name: s.name })
                : t('restoreLabel', { name: s.name })
            }
            onClick={() => {
              if (s.archivedAt === null) setArchiving(s);
              else changeUse(s);
            }}
          >
            {s.archivedAt === null ? t('archive') : t('restore')}
          </Button>
        </span>
      ),
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {ids.length > 1 ? (
        <form
          className="flex flex-col gap-3"
          aria-label={t('chooseLabel')}
          onSubmit={(e) => {
            e.preventDefault();
            router.push(officesHref(Number(formText(new FormData(e.currentTarget), 'company'))));
          }}
        >
          <Field id="offices-company" label={t('company')}>
            <Select name="company" defaultValue={String(entityId)} className="max-w-xs">
              {ids.map((id) => (
                <option key={id} value={id}>
                  {companies[id]}
                </option>
              ))}
            </Select>
          </Field>
          <div>
            <Button type="submit" variant="secondary">
              {t('show')}
            </Button>
          </div>
        </form>
      ) : null}
      <div>
        <Button
          ref={addButton}
          onClick={() => {
            setEditing({ site: undefined, returnFocusTo: () => [addButton.current] });
          }}
        >
          {t('add')}
        </Button>
      </div>
      <FailureMessage failure={archiving === undefined ? archive.failure : undefined} />
      <DataGrid
        caption={t('caption', { company: companies[entityId] ?? '' })}
        columns={columns}
        rows={sites}
        rowKey={(s) => s.id}
        empty={<EmptyState message={t('none')} />}
      />
      {archiving === undefined ? null : (
        <ConfirmDialog
          title={t('archiveDialog.title', { kind: archiving.kind })}
          submitLabel={t('archiveDialog.submit')}
          cancelLabel={common('cancel')}
          closeLabel={common('close')}
          danger
          pending={archive.pending}
          failure={archive.failure}
          returnFocusTo={() => [archiveButtons.get(archiving.id), addButton.current]}
          onConfirm={() => {
            changeUse(archiving);
          }}
          onClose={() => {
            setArchiving(undefined);
          }}
        >
          {t('archiveDialog.intro', {
            name: archiving.name,
            company: companies[archiving.entityId] ?? '',
          })}{' '}
          {t('archiveDialog.effect')}
        </ConfirmDialog>
      )}
      {editing === undefined ? null : (
        <OfficeDialog
          entityId={entityId}
          site={editing.site}
          defaultRadius={defaultRadius}
          returnFocusTo={editing.returnFocusTo}
          onClose={() => {
            setEditing(undefined);
          }}
          onSaved={() => {
            setEditing(undefined);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** Adds an office or hub, or changes one. */
function OfficeDialog({
  entityId,
  site,
  defaultRadius,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  entityId: number;
  site: AttendanceSiteDto | undefined;
  defaultRadius: number;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('hr.attendance.offices.form');
  const kinds = useTranslations('hr.attendance.offices.kinds');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(setAttendanceSite);
  const { fieldError, formFailure } = useFieldFailure(failure, ['name', 'lat', 'lng', 'radiusM']);
  const [problem, setProblem] = useState<'name' | 'point' | 'radius' | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const name = formText(data, 'name');
    const lat = Number(formText(data, 'lat'));
    const lng = Number(formText(data, 'lng'));
    const radiusM = Number(formText(data, 'radiusM'));
    if (name.length === 0) {
      setProblem('name');
      return;
    }
    if (
      formText(data, 'lat') === '' ||
      formText(data, 'lng') === '' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      setProblem('point');
      return;
    }
    if (!Number.isInteger(radiusM) || radiusM < RADIUS_MIN || radiusM > RADIUS_MAX) {
      setProblem('radius');
      return;
    }
    setProblem(undefined);
    run(
      {
        ...(site === undefined ? {} : { id: site.id }),
        entityId,
        name,
        kind: formText(data, 'kind') as AttendanceSiteKind,
        lat,
        lng,
        radiusM,
        archived: site?.archivedAt !== undefined && site.archivedAt !== null,
      },
      () => {
        toast.success(t('saved'));
        onSaved();
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>
              {site === undefined ? t('addTitle') : t('editTitle', { name: site.name })}
            </DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
          <Field
            id="office-name"
            label={t('name')}
            error={problem === 'name' ? t('nameMissing') : fieldError('name')}
          >
            <Input name="name" maxLength={120} defaultValue={site?.name} />
          </Field>
          <Field id="office-kind" label={t('kind')}>
            <Select name="kind" defaultValue={site?.kind ?? 'office'}>
              {ATTENDANCE_SITE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {kinds(k)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="office-lat"
              label={t('lat')}
              helper={t('latHelper')}
              error={problem === 'point' ? t('pointInvalid') : fieldError('lat')}
            >
              <Input name="lat" inputMode="decimal" defaultValue={site?.lat.toFixed(6)} />
            </Field>
            <Field
              id="office-lng"
              label={t('lng')}
              helper={t('lngHelper')}
              error={fieldError('lng')}
            >
              <Input name="lng" inputMode="decimal" defaultValue={site?.lng.toFixed(6)} />
            </Field>
          </div>
          <Field
            id="office-radius"
            label={t('radius')}
            helper={t('radiusHelper', { min: RADIUS_MIN, max: RADIUS_MAX })}
            error={problem === 'radius' ? t('radiusInvalid') : fieldError('radiusM')}
          >
            <Input
              name="radiusM"
              inputMode="numeric"
              maxLength={4}
              defaultValue={String(site?.radiusM ?? defaultRadius)}
            />
          </Field>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
