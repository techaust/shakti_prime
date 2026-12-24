'use client';

import type { ProjectPeopleDto, ProjectState } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Select,
  Textarea,
  toast,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react';
import {
  assignProject,
  cancelProject,
  completeProject,
  holdProject,
  listProjectPeople,
  resumeProject,
} from '../../actions/projects';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import { useVisitsToCome, VisitsToComeLine } from './visits-to-come';

const PaperGaps = dynamic(() => import('../files/paper-gaps').then((m) => m.PaperGaps));

type Asking = 'hold' | 'cancel' | 'complete' | 'assign';

interface ProjectFacts {
  entityId: number;
  id: string;
  projectNo: string;
  state: ProjectState;
  flow: 'standard' | 'surya_ghar';
  ownerId: string | null;
  assigneeIds: readonly string[];
  /** Every step is done or skipped. */
  stepsDone: boolean;
}

function Frame({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const common = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>{children}</DialogContent>
    </Dialog>
  );
}

/**
 * The project page's moves for a Project Manager or General Manager (`projects.write` for the
 * company): put on hold with a reason, resume, complete once every step is done, cancel with a
 * reason, and name the project manager and the people on the project. Each goes through its
 * command, then the page is read again.
 */
export function ProjectActions({ project }: { project: ProjectFacts }) {
  const t = useTranslations('projects');
  const router = useRouter();
  const [asking, setAsking] = useState<Asking | undefined>();
  const resume = useCommand(resumeProject);
  const standard = project.flow === 'standard';
  const open = project.state === 'active' || project.state === 'on_hold';

  function done(message: string) {
    setAsking(undefined);
    toast.success(message);
    router.refresh();
  }

  const ref = { entityId: project.entityId, projectId: project.id };
  return (
    <>
      {open ? (
        <Button
          variant="secondary"
          onClick={() => {
            setAsking('assign');
          }}
        >
          {t('actions.assign')}
        </Button>
      ) : null}
      {standard && project.state === 'active' ? (
        <Button
          variant="secondary"
          onClick={() => {
            setAsking('hold');
          }}
        >
          {t('actions.hold')}
        </Button>
      ) : null}
      {standard && project.state === 'on_hold' ? (
        <Button
          variant="secondary"
          pending={resume.pending}
          onClick={() => {
            resume.run(ref, () => {
              done(t('actions.resumed'));
            });
          }}
        >
          {t('actions.resume')}
        </Button>
      ) : null}
      {standard && project.state === 'active' && project.stepsDone ? (
        <Button
          onClick={() => {
            setAsking('complete');
          }}
        >
          {t('actions.complete')}
        </Button>
      ) : null}
      {standard && open ? (
        <Button
          variant="secondary"
          onClick={() => {
            setAsking('cancel');
          }}
        >
          {t('actions.cancel')}
        </Button>
      ) : null}
      <FailureMessage failure={resume.failure} />
      {asking === 'hold' ? (
        <HoldDialog
          project={project}
          onClose={() => {
            setAsking(undefined);
          }}
          onDone={() => {
            done(t('actions.held'));
          }}
        />
      ) : null}
      {asking === 'cancel' ? (
        <CancelDialog
          project={project}
          onClose={() => {
            setAsking(undefined);
          }}
          onDone={() => {
            done(t('actions.cancelled'));
          }}
        />
      ) : null}
      {asking === 'complete' ? (
        <CompleteDialog
          project={project}
          onClose={() => {
            setAsking(undefined);
          }}
          onDone={() => {
            done(t('actions.completed'));
          }}
        />
      ) : null}
      {asking === 'assign' ? (
        <AssignDialog
          project={project}
          onClose={() => {
            setAsking(undefined);
          }}
          onDone={() => {
            done(t('actions.assigned'));
          }}
        />
      ) : null}
    </>
  );
}

interface DialogProps {
  project: ProjectFacts;
  onClose: () => void;
  onDone: () => void;
}

function HoldDialog({ project, onClose, onDone }: DialogProps) {
  const t = useTranslations('projects.dialogs');
  const { run, pending, failure } = useCommand(holdProject);
  return (
    <ReasonDialog
      title={t('holdTitle', { projectNo: project.projectNo })}
      intro={t('holdIntro')}
      submitLabel={t('holdSubmit')}
      pending={pending}
      failure={failure}
      onClose={onClose}
      onReason={(reason) => {
        run({ entityId: project.entityId, projectId: project.id, reason }, onDone);
      }}
    />
  );
}

function CancelDialog({ project, onClose, onDone }: DialogProps) {
  const t = useTranslations('projects.dialogs');
  const { run, pending, failure } = useCommand(cancelProject);
  const ref = { entityId: project.entityId, projectId: project.id };
  const visits = useVisitsToCome(ref, failure);
  return (
    <ReasonDialog
      title={t('cancelTitle', { projectNo: project.projectNo })}
      intro={t('cancelIntro')}
      submitLabel={t('cancelSubmit')}
      pending={pending}
      waiting={visits.reading}
      failure={failure}
      onClose={onClose}
      onReason={(reason) => {
        run({ ...ref, reason, seenVisits: visits.seen }, onDone);
      }}
    >
      <VisitsToComeLine visits={visits} project={ref} />
    </ReasonDialog>
  );
}

/** A question whose answer needs a reason. */
function ReasonDialog({
  title,
  intro,
  submitLabel,
  pending,
  waiting = false,
  failure,
  onClose,
  onReason,
  children,
}: {
  title: string;
  intro: string;
  submitLabel: string;
  pending: boolean;
  /** What the question says is still being read, so it is not answered yet. */
  waiting?: boolean;
  failure: CommandFailure | undefined;
  onClose: () => void;
  onReason: (reason: string) => void;
  children?: ReactNode;
}) {
  const t = useTranslations('projects.dialogs');
  const { fieldError, formFailure } = useFieldFailure(failure, ['reason']);
  const [missing, setMissing] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || waiting) return;
    const reason = formText(new FormData(e.currentTarget), 'reason');
    if (reason === '') {
      setMissing(true);
      return;
    }
    setMissing(false);
    onReason(reason);
  }

  return (
    <Frame onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{intro}</DialogDescription>
        </DialogHeader>
        {children}
        <Field
          id="project-reason"
          label={t('reason')}
          helper={t('reasonHelper')}
          error={missing ? t('reasonMissing') : fieldError('reason')}
        >
          <Textarea
            name="reason"
            rows={3}
            maxLength={300}
            onChange={() => {
              setMissing(false);
            }}
          />
        </Field>
        <FailureMessage failure={formFailure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t('keep')}
          </Button>
          <Button type="submit" pending={pending || waiting}>
            {submitLabel}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}

function CompleteDialog({ project, onClose, onDone }: DialogProps) {
  const t = useTranslations('projects.dialogs');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(completeProject);
  const ref = { entityId: project.entityId, projectId: project.id };
  const visits = useVisitsToCome(ref, failure);
  return (
    <Frame onClose={onClose}>
      <DialogHeader>
        <DialogTitle>{t('completeTitle', { projectNo: project.projectNo })}</DialogTitle>
        <DialogDescription>{t('completeIntro')}</DialogDescription>
      </DialogHeader>
      <VisitsToComeLine visits={visits} project={ref} />
      <PaperGaps
        paper={{ paper: 'handover_kit', entityId: project.entityId, projectId: project.id }}
      />
      <FailureMessage failure={failure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {common('cancel')}
        </Button>
        <Button
          pending={pending || visits.reading}
          onClick={() => {
            run({ ...ref, seenVisits: visits.seen }, onDone);
          }}
        >
          {t('completeSubmit')}
        </Button>
      </DialogFooter>
    </Frame>
  );
}

function AssignDialog({ project, onClose, onDone }: DialogProps) {
  const t = useTranslations('projects.dialogs');
  const common = useTranslations('common');
  const people = useQuery<ProjectPeopleDto>();
  const [list, setList] = useState<ProjectPeopleDto['people']>([]);
  const [chosen, setChosen] = useState<readonly string[]>(project.assigneeIds);
  const { run, pending, failure } = useCommand(assignProject);
  const { load } = people;

  useEffect(() => {
    load(
      () => listProjectPeople({ entityId: project.entityId }),
      (answer) => {
        setList(answer.people);
      },
    );
  }, [load, project.entityId]);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const owner = formText(new FormData(e.currentTarget), 'owner');
    run(
      {
        entityId: project.entityId,
        projectId: project.id,
        ownerId: owner === '' ? null : owner,
        assigneeIds: [...chosen],
      },
      onDone,
    );
  }

  return (
    <Frame onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('assignTitle', { projectNo: project.projectNo })}</DialogTitle>
          <DialogDescription>{t('assignIntro')}</DialogDescription>
        </DialogHeader>
        <FailureMessage failure={people.failure} />
        <Field id="project-owner" label={t('owner')}>
          <Select name="owner" defaultValue={project.ownerId ?? ''} key={list.length}>
            <option value="">{t('ownerNone')}</option>
            {list.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{t('people')}</legend>
          <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            {list.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-accent size-4"
                  checked={chosen.includes(p.id)}
                  onChange={(e) => {
                    const on = e.currentTarget.checked;
                    setChosen((now) => (on ? [...now, p.id] : now.filter((id) => id !== p.id)));
                  }}
                />
                {p.name}
              </label>
            ))}
          </div>
        </fieldset>
        <FailureMessage failure={failure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('cancel')}
          </Button>
          <Button type="submit" pending={pending}>
            {t('assignSubmit')}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}
