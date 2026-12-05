import { useState } from 'react';
import { Text, View } from 'react-native';
import { Body, Button, Notice, Screen } from '../components/ui';
import { t } from '../i18n';
import { hasDirections, openDirections } from '../navigation/maps';
import { useSyncEngine } from '../sync/sync-context';
import { markStepDone, markVisitDone } from './job-actions';
import { checklistOf, istDay, istTime, stepsOf, useJobRecords, waitingFor } from './job-records';
import { Card, coordinate, Fact, Heading } from './parts';
import { stepName } from './today-screen';

/** Where the job screen leads: a section of the work at the site. */
export type JobSection =
  | { kind: 'survey' }
  | { kind: 'checklist'; stepKey: string }
  | { kind: 'material' }
  | { kind: 'signature' };

/**
 * One job (docs/03-roadmap-appendix/phase4.md §8.4): its number, state and customer, the
 * customer's phone as its last four digits and the Project Manager's name (the engineer calls the
 * customer through the office; the full number is never on the phone, SECURITY §2), the site's
 * place, the visits (one started can be marked done), the steps (the next one can be marked done)
 * and the work at the site: the survey, each step's checklist, the material and the customer's
 * signature. Everything works offline.
 */
export function JobScreen({
  projectId,
  onOpen,
  onBack,
  now = () => new Date(),
}: {
  projectId: string;
  onOpen: (section: JobSection) => void;
  onBack: () => void;
  now?: () => Date;
}) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, undefined, version);
  const project = records.projects.find((p) => p.id === projectId);
  if (project === undefined) {
    return (
      <Screen title={t('jobs.missing')}>
        <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      </Screen>
    );
  }
  const site = records.sites.find((s) => s.id === project.siteId);
  const steps = stepsOf(records, projectId);
  const next = steps.find((s) => s.state === 'open' && !s.waiting);
  const writes = project.state === 'active';
  const visits = records.slots
    .filter((s) => s.projectId === projectId)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const after = () => {
    setVersion((v) => v + 1);
  };
  const place = site === undefined ? [] : [site.village, site.tehsil, site.district, site.pin];

  return (
    <Screen title={project.projectNo}>
      <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      <Card>
        <Body>{t(`jobs.state.${project.state}`)}</Body>
        <Fact label={t('jobs.customer')}>{project.customerName ?? t('jobs.noCustomer')}</Fact>
        <Body>
          {project.customerPhoneLast4 === null
            ? t('jobs.noPhone')
            : t('jobs.phone', { last4: project.customerPhoneLast4 })}
        </Body>
        <Body muted>{t('jobs.callOffice')}</Body>
        <Fact label={t('jobs.manager')}>{project.managerName ?? t('jobs.noManager')}</Fact>
      </Card>
      <Card>
        <Fact label={t('jobs.site')}>
          {site === undefined
            ? t('jobs.noSite')
            : place.filter((p): p is string => p !== null).join(', ') || t('jobs.noSite')}
        </Fact>
        {site?.lat == null || site.lng == null ? null : (
          <Body muted>
            {t('jobs.point', { lat: coordinate(site.lat), lng: coordinate(site.lng) })}
          </Body>
        )}
        {site === undefined || !hasDirections(site) ? null : (
          <Button
            variant="secondary"
            label={t('jobs.directions')}
            onPress={() => void openDirections(site)}
          />
        )}
      </Card>

      <Heading>{t('jobs.visits')}</Heading>
      {visits.length === 0 ? <Body muted>{t('jobs.noVisits')}</Body> : null}
      {visits.map((slot) => {
        const waiting =
          waitingFor(records, 'projects.slot.done', (w) => w.recordId === slot.id).length > 0;
        const done = slot.state === 'done' || waiting;
        const started = Date.parse(slot.startsAt) <= now().getTime();
        return (
          <Card key={slot.id}>
            <Body>
              {t('jobs.visitAt', {
                date: istDay(slot.startsAt),
                start: istTime(slot.startsAt),
                end: istTime(slot.endsAt),
              })}
            </Body>
            <Body muted>{done ? t('jobs.visitDoneState') : t('jobs.visitBooked')}</Body>
            {waiting ? <Notice tone="info">{t('jobs.visitDoneWaiting')}</Notice> : null}
            {!done && started ? (
              <Button
                variant="secondary"
                label={t('jobs.markVisitDone')}
                onPress={() => {
                  void markVisitDone(engine, { entityId: slot.entityId, slotId: slot.id }).then(
                    after,
                  );
                }}
              />
            ) : null}
          </Card>
        );
      })}

      <Heading>{t('jobs.steps')}</Heading>
      {steps.map((step) => (
        <View
          key={step.id}
          className="flex-row items-center justify-between gap-2 rounded-lg border border-border bg-surface p-4"
        >
          <View className="flex-1 gap-1">
            <Text className="text-body-phone font-medium text-text">
              {`${String(step.position)}. ${stepName(step)}`}
            </Text>
            <Text className="text-caption text-text-muted">
              {step.waiting
                ? t('jobs.stepWaiting')
                : step.state === 'done'
                  ? t('jobs.stepDone')
                  : step.state === 'skipped'
                    ? t('jobs.stepSkipped')
                    : t('jobs.stepOpen')}
            </Text>
          </View>
          {writes && step.id === next?.id ? (
            <Button
              variant="secondary"
              label={t('jobs.markDone')}
              onPress={() => {
                void markStepDone(engine, {
                  entityId: project.entityId,
                  projectId,
                  milestoneId: step.id,
                  milestoneKey: step.key,
                }).then(after);
              }}
            />
          ) : null}
        </View>
      ))}

      <Heading>{t('jobs.work')}</Heading>
      <Button
        variant="secondary"
        label={t('jobs.surveyButton')}
        onPress={() => {
          onOpen({ kind: 'survey' });
        }}
      />
      {steps
        .filter((s) => checklistOf(records, projectId, s.key) !== undefined)
        .map((s) => (
          <Button
            key={s.id}
            variant="secondary"
            label={t('jobs.checklistButton', { step: stepName(s) })}
            onPress={() => {
              onOpen({ kind: 'checklist', stepKey: s.key });
            }}
          />
        ))}
      <Button
        variant="secondary"
        label={t('jobs.materialButton')}
        onPress={() => {
          onOpen({ kind: 'material' });
        }}
      />
      {steps.some((s) => s.key === 'handover') ? (
        <Button
          variant="secondary"
          label={t('jobs.signatureButton')}
          onPress={() => {
            onOpen({ kind: 'signature' });
          }}
        />
      ) : null}
    </Screen>
  );
}
