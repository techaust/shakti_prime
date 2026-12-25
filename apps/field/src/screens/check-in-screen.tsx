import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { measure, type Place } from '../capture/capture';
import { recordCheckIn } from '../capture/check-in';
import { cameIn, checkInsOf, ofDay, type CheckIn } from '../capture/check-ins';
import { deviceCapture, type Capture } from '../capture/device';
import { useDraftsOf } from '../capture/drafts';
import { NotKept } from '../capture/not-kept';
import { usePosition, type Reading } from '../capture/position';
import { useCaptureRecords, type CaptureRecords } from '../capture/records';
import { DayLine, DayNow, DayStop } from '../components/day-line';
import {
  Actions,
  Band,
  Body,
  Bones,
  Button,
  Choice,
  ChoiceGroup,
  EmptyState,
  Fact,
  Facts,
  Icon,
  Notice,
  Page,
  Question,
  Section,
} from '../components/ui';
import { hourOf } from '../dates';
import { t } from '../i18n';
import { todaysVisits, useJobRecords, type JobRecords } from '../jobs/job-records';
import { jobName, visitName } from '../jobs/names';
import { usePhoneBack } from '../navigation/use-phone-back';
import { useSyncEngine, useSyncStatus } from '../sync/sync-context';
import { useOfficeNow } from '../use-now';

/** Where a check-in is made: at an office of a company, or at the site of a job. */
interface Where {
  entityId: number;
  projectId?: string;
  /** The job's site where the person checked in there: they check out of that one. */
  siteId?: string;
}
type Project = JobRecords['projects'][number];

/**
 * The geofence the office measures a visit's site by (`WORKSHOP_DEFAULTS.attendance.geofenceMetres`
 * on the server): the phone's reading is a guide; the office's is the one recorded.
 */
const VISIT_RADIUS_M = 200;
/** More jobs than these are opened by a press, or the button is a long way down. */
const JOBS_IN_SIGHT = 3;

const same = (a: Where, b: Where) => a.entityId === b.entityId && a.projectId === b.projectId;

/** Whether the office has the site of a visit's job. */
const hasSite = ({ project }: ReturnType<typeof todaysVisits>[number]): boolean =>
  typeof project?.siteId === 'string';

/** The places the phone measures itself against for a choice. */
function placesOf(where: Where, jobs: JobRecords, records: CaptureRecords): Place[] {
  if (where.projectId === undefined) {
    return records.places.filter((p) => p.entityId === where.entityId);
  }
  const project = jobs.projects.find((p) => p.id === where.projectId);
  const site = jobs.sites.find((s) => s.id === project?.siteId);
  if (project === undefined || site?.lat == null || site.lng == null) return [];
  const name = t('checkIn.theSite', { place: project.village ?? jobName(project) });
  return [{ id: site.id, name, lat: site.lat, lng: site.lng, radiusM: VISIT_RADIUS_M }];
}

/** `Bagru`, or the office by its name once the office has measured the check-in. */
function placeWords(
  { projectId, placeId }: Pick<CheckIn, 'projectId' | 'placeId'>,
  jobs: JobRecords,
  records: CaptureRecords,
): string {
  if (projectId !== null) {
    const project = jobs.projects.find((p) => p.id === projectId);
    return project === undefined ? t('checkIn.aJob') : (project.village ?? jobName(project));
  }
  return records.places.find((p) => p.id === placeId)?.name ?? t('checkIn.theOffice');
}

/**
 * Check in and out (docs/03-roadmap-appendix/phase4.md §8.5, PRD HR-01): where the person is, the
 * day's visits first, and one button that takes their photo, whose shutter checks them in with the
 * time and the phone's place. It is never refused for where it was, nor for having no place: the
 * page says that the office will look at it. Whoever is in sees since when and where, and checks out
 * with the same button, which asks first. Today's and yesterday's check-ins stand under it. With no
 * signal all of it is kept on the phone and sent later (FLD-01).
 */
export function CheckInScreen({
  capture = deviceCapture,
  shown = true,
}: {
  capture?: Capture;
  /** The router keeps the screen while another tab shows; its place is found again after. */
  shown?: boolean;
}) {
  const engine = useSyncEngine();
  const { running } = useSyncStatus(engine);
  const records = useCaptureRecords(engine);
  const jobs = useJobRecords(engine);
  const drafts = useDraftsOf(engine, 'check-in');
  const now = useOfficeNow(engine, capture.now);
  const { position, locate, here } = usePosition(engine, capture, shown);
  const [chosen, setChosen] = useState<Where | undefined>(undefined);
  /** Already in, and checking in at another place. */
  const [again, setAgain] = useState(false);
  const [asking, setAsking] = useState(false);
  const [camera, setCamera] = useState<{ out: boolean; where: Where } | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // The router keeps the screen: another page opened over it closes the camera.
  useEffect(() => {
    if (!shown) setCamera(undefined);
  }, [shown]);
  const leaveAgain = () => {
    setAgain(false);
    setChosen(undefined);
  };
  usePhoneBack(shown && again && camera === undefined ? leaveAgain : undefined);

  if (!records.read || !jobs.read) return <StillReading />;
  const [firstCompany] = records.companies;
  if (firstCompany === undefined) {
    return running ? (
      <StillReading />
    ) : (
      <Page title={t('checkIn.title')}>
        <EmptyState title={t('today.notReachedTitle')} detail={t('checkIn.noCompany')} />
      </Page>
    );
  }

  const checkIns = checkInsOf({
    office: records.events,
    waiting: records.waitingCheckIns,
    drafts: records.checkInDrafts,
  });
  const today = ofDay(checkIns, now, 0);
  const last = today.at(-1);
  const present = last !== undefined && cameIn(last) ? last : undefined;
  const visits = todaysVisits(jobs, now).filter((v) => v.project?.state === 'active');
  const left = visits.filter((v) => !v.done);
  const next = left.find((v) => v.slot.projectId !== present?.projectId);
  // A job whose site the office has not recorded is no place to check in at: it takes a check-in at
  // a job by its site, and one made there is never recorded as made at the office.
  const [reachable, siteless] = [visits.filter(hasSite), visits.filter((v) => !hasSite(v))];
  const nextPlace = left.find((v) => v.slot.projectId !== present?.projectId && hasSite(v));
  const nextWhere: Where | undefined =
    nextPlace === undefined
      ? undefined
      : { entityId: nextPlace.slot.entityId, projectId: nextPlace.slot.projectId };
  const where = chosen ?? nextWhere ?? { entityId: firstCompany.entityId };

  const shoot = (photo: Parameters<typeof recordCheckIn>[1]['photo'], out: boolean, at: Where) => {
    const project = jobs.projects.find((p) => p.id === at.projectId);
    // Out of a job is out of that job, also when the office has since taken it away.
    const siteId = project?.siteId ?? at.siteId;
    const visit =
      at.projectId === undefined || siteId === undefined
        ? undefined
        : { projectId: at.projectId, siteId };
    if (at.projectId !== undefined && visit === undefined) {
      setCamera(undefined);
      return;
    }
    setCamera(undefined);
    setSaving(true);
    setFailed(false);
    recordCheckIn(engine, {
      type: visit === undefined ? (out ? 'office_out' : 'office_in') : out ? 'site_out' : 'site_in',
      entityId: at.entityId,
      at: capture.now().toISOString(),
      photo,
      position: here(),
      ...(visit === undefined ? {} : { visit }),
    })
      .then(leaveAgain, () => {
        setFailed(true);
      })
      .finally(() => {
        setSaving(false);
      });
  };

  // A job the office took away is no place to check in at. Given back, it is chosen again by the
  // person, and the camera does not open by itself; whoever is in there can still check out.
  const isGone = (at: Where | undefined) =>
    at?.projectId !== undefined &&
    !jobs.projects.some((p) => p.id === at.projectId && p.state === 'active' && p.siteId !== null);
  if (isGone(chosen)) setChosen(undefined);
  if (camera !== undefined && !camera.out && isGone(camera.where)) setCamera(undefined);

  if (camera !== undefined) {
    const { out, where: at } = camera;
    const place = placeWords({ projectId: at.projectId ?? null, placeId: null }, jobs, records);
    return (
      <capture.Camera
        facing="front"
        // The shutter checks in: the photo is not looked at first, and the camera is done.
        onTaken={(photo) => {
          shoot(photo, out, at);
          return Promise.resolve();
        }}
        onCancel={() => {
          setCamera(undefined);
        }}
        page={{
          title: t('checkIn.camera'),
          who: t(out ? 'checkIn.cameraOut' : 'checkIn.cameraIn', { place }),
          note: t('checkIn.whoSees'),
          place: position,
          onUse: () => {
            setCamera(undefined);
          },
        }}
      />
    );
  }

  const list = (
    <Days
      today={today}
      yesterday={ofDay(checkIns, now, 1)}
      next={present === undefined ? undefined : next}
      now={now}
      jobs={jobs}
      records={records}
    />
  );
  const notKept = failed ? (
    <Notice>{t('drafts.notDone')}</Notice>
  ) : (
    <NotKept draft={{ unkept: drafts.unkept }} />
  );

  if (present !== undefined && !again) {
    const at: Where = {
      entityId: present.entityId,
      ...(present.projectId === null ? {} : { projectId: present.projectId }),
      ...(present.siteId === null ? {} : { siteId: present.siteId }),
    };
    const place = placeWords(present, jobs, records);
    return (
      <>
        <Page
          title={t('checkIn.inTitle')}
          sub={t('checkIn.since', { place, hour: hourOf(present.at) })}
          actions={
            <Actions
              main={
                <Button
                  label={t('checkIn.checkOut')}
                  pending={saving}
                  onPress={() => {
                    setAsking(true);
                  }}
                />
              }
              other={
                <Button
                  variant="secondary"
                  label={t('checkIn.again')}
                  disabled={saving}
                  onPress={() => {
                    setAgain(true);
                  }}
                />
              }
            />
          }
        >
          {notKept}
          {list}
          <Body muted>{t('checkIn.selfieIntro')}</Body>
        </Page>
        <Question
          open={asking}
          title={t('checkIn.askOut')}
          detail={
            left.length === 0
              ? t('checkIn.askOutWhy', { hour: hourOf(now) })
              : t('checkIn.askOutLeft', {
                  hour: hourOf(now),
                  count: left.length,
                  visits: left
                    .map(({ project, slot }) =>
                      t('checkIn.visitAt', {
                        visit: project?.village ?? jobName(project),
                        hour: hourOf(slot.startsAt),
                      }),
                    )
                    .join(', '),
                })
          }
          confirmLabel={t('checkIn.askOutYes')}
          keepLabel={t('checkIn.askOutNo')}
          onConfirm={() => {
            setAsking(false);
            setCamera({ out: true, where: at });
          }}
          onClose={() => {
            setAsking(false);
          }}
        />
      </>
    );
  }

  return (
    <Page
      title={t(again ? 'checkIn.again' : 'checkIn.title')}
      sub={
        again
          ? undefined
          : last === undefined
            ? t('checkIn.notYet')
            : t('checkIn.outSince', { hour: hourOf(last.at) })
      }
      {...(again ? { back: { label: t('checkIn.inTitle'), onPress: leaveAgain } } : {})}
      actions={
        <Actions
          main={
            <Button
              icon="photo"
              label={t('checkIn.takePhoto')}
              pending={saving}
              onPress={() => {
                setCamera({ out: false, where });
              }}
            />
          }
        />
      }
    >
      {notKept}
      <WhereChoice
        jobs={jobs}
        records={records}
        visits={reachable}
        siteless={siteless}
        where={where}
        onChoose={setChosen}
      />
      <Here position={position} places={placesOf(where, jobs, records)} onFind={locate}>
        {t(where.projectId === undefined ? 'checkIn.noOffice' : 'checkIn.noSitePosition')}
      </Here>
      <Body muted>{t('checkIn.selfieIntro')}</Body>
      {again ? null : list}
    </Page>
  );
}

function StillReading() {
  return (
    <Page title={t('checkIn.title')}>
      <Bones label={t('today.reading')} />
    </Page>
  );
}

/** Where are you: today's visits with their hour, then each company's office, then other jobs. */
function WhereChoice({
  jobs,
  records,
  visits,
  siteless,
  where,
  onChoose,
}: {
  jobs: JobRecords;
  records: CaptureRecords;
  /** Today's visits to jobs with a site, and those the office has recorded none for. */
  visits: ReturnType<typeof todaysVisits>;
  siteless: ReturnType<typeof todaysVisits>;
  where: Where;
  onChoose: (where: Where) => void;
}) {
  const [all, setAll] = useState(false);
  const visited = new Set(visits.map((v) => v.slot.projectId));
  // Two visits of a day to one job are one place.
  const places = [...new Map(visits.map((v) => [v.slot.projectId, v])).values()];
  const others = jobs.projects
    .filter((p) => p.state === 'active' && p.siteId !== null && !visited.has(p.id))
    .sort((a, b) => a.projectNo.localeCompare(b.projectNo));
  const folded =
    others.length > (places.length > 0 ? 0 : JOBS_IN_SIGHT) &&
    !all &&
    !others.some((p) => p.id === where.projectId);
  const atJob = (project: Project, under: { detail: string } | { number: string }) => {
    const it = { entityId: project.entityId, projectId: project.id };
    return (
      <Choice
        key={project.id}
        label={jobName(project)}
        {...under}
        selected={same(it, where)}
        onPress={() => {
          onChoose(it);
        }}
      />
    );
  };
  return (
    <View className="gap-2">
      <ChoiceGroup label={t('checkIn.where')}>
        {places.map(({ project, slot, step }) =>
          project === undefined
            ? null
            : atJob(project, {
                detail: t('checkIn.visitAt', {
                  visit: visitName(slot, step),
                  hour: hourOf(slot.startsAt),
                }),
              }),
        )}
        {records.companies.map(({ entityId, name }) => {
          const offices = records.places.filter((p) => p.entityId === entityId);
          return (
            <Choice
              key={entityId}
              label={(offices.length === 1 ? offices[0]?.name : undefined) ?? t('checkIn.atOffice')}
              detail={name}
              selected={same({ entityId }, where)}
              onPress={() => {
                onChoose({ entityId });
              }}
            />
          );
        })}
        {folded ? null : others.map((project) => atJob(project, { number: project.projectNo }))}
      </ChoiceGroup>
      {[...new Set(siteless.map(({ project }) => jobName(project)))].map((job) => (
        <Body key={job} muted>
          {t('checkIn.noSite', { job })}
        </Body>
      ))}
      {folded ? (
        <Button
          variant="quiet"
          label={t('checkIn.moreJobs', { count: others.length })}
          onPress={() => {
            setAll(true);
          }}
        />
      ) : null}
    </View>
  );
}

const away = (metres: number): string =>
  metres < 1000
    ? t('checkIn.metres', { count: metres })
    : t('checkIn.kilometres', { count: (metres / 1000).toFixed(1) });

/** How far the person is from the place chosen, and when the office will look at it. */
function Here({
  position,
  places,
  onFind,
  children,
}: {
  position: Reading;
  places: readonly Place[];
  onFind: () => void;
  /** Why there is nothing to measure against. */
  children: string;
}) {
  if (position === undefined) {
    return (
      <View className="gap-3">
        <Band
          tone="others"
          title={t('checkIn.noPosition')}
          detail={`${t('checkIn.withoutPlace')} ${t('checkIn.turnOnLocation')}`}
        />
        <View className="flex-row">
          <Button variant="secondary" label={t('checkIn.tryAgain')} onPress={onFind} />
        </View>
      </View>
    );
  }
  const found = position === 'pending' ? undefined : measure(position, places);
  const [first, second] =
    found === undefined
      ? [t('checkIn.locating'), undefined]
      : found.place === null
        ? [children, t('checkIn.withoutPlace')]
        : [
            t('checkIn.distance', { away: away(found.distanceM ?? 0), place: found.place.name }),
            found.forReview ? t('checkIn.forReview') : undefined,
          ];
  return (
    <View
      accessible
      accessibilityLiveRegion="polite"
      className="flex-row items-start gap-3 rounded-xl bg-surface-2 p-4"
    >
      <Icon name="directions" color="text-muted" />
      <View className="flex-1">
        <Text className="text-body-phone font-medium text-text">{first}</Text>
        {second === undefined ? null : (
          <Text className="text-body-phone text-text-muted">{second}</Text>
        )}
      </View>
    </View>
  );
}

/** Today's check-ins down the day's line, with the sun and the next visit; then yesterday's. */
function Days({
  today,
  yesterday,
  next,
  now,
  jobs,
  records,
}: {
  today: readonly CheckIn[];
  yesterday: readonly CheckIn[];
  next: ReturnType<typeof todaysVisits>[number] | undefined;
  now: Date;
  jobs: JobRecords;
  records: CaptureRecords;
}) {
  const words = (c: CheckIn) =>
    t(cameIn(c) ? 'checkIn.inAt' : 'checkIn.outAt', { place: placeWords(c, jobs, records) });
  return (
    <>
      {today.length === 0 ? null : (
        <Section title={t('today.title')}>
          <DayLine label={t('today.title')}>
            {today.map((c) => {
              const line = t(c.sent ? 'checkIn.hasIt' : 'checkIn.waits');
              return (
                <DayStop
                  key={c.id}
                  hour={hourOf(c.at)}
                  state="done"
                  title={words(c)}
                  lines={[line]}
                  words={[hourOf(c.at), words(c), line].join(', ')}
                  last={false}
                />
              );
            })}
            <DayNow hour={hourOf(now)} words={t('today.now')} last={next === undefined} />
            {next === undefined ? null : (
              <DayStop
                hour={hourOf(next.slot.startsAt)}
                state="later"
                title={t('checkIn.next', { place: next.project?.village ?? jobName(next.project) })}
                lines={[t('checkIn.nextWhy')]}
                words={[
                  hourOf(next.slot.startsAt),
                  t('checkIn.next', { place: jobName(next.project) }),
                  t('checkIn.nextWhy'),
                ].join(', ')}
                last
              />
            )}
          </DayLine>
        </Section>
      )}
      {yesterday.length === 0 ? null : (
        <Section title={t('checkIn.yesterday')}>
          <Facts>
            {yesterday.map((c) => (
              <Fact key={c.id} label={words(c)}>
                {hourOf(c.at)}
              </Fact>
            ))}
          </Facts>
        </Section>
      )}
    </>
  );
}
