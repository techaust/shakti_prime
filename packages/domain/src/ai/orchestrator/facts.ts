// What the Project Orchestrator's visit proposal is built from (AG2, docs/03-roadmap-appendix/
// phase6.md §5, the run file's point 7): the step waiting for a visit and the slot finder's free
// times, with nothing about the customer (no name, number, address, village, chat, file or amount).
// The Executive's step title and a crew's name are the only text the business did not write in
// code, and the prompt passes them as data.

/** A free time offered to the model, labelled `S1`… in the slot finder's own order. */
export interface OfferedTime {
  label: string;
  /** Exactly one of the two: the slot finder offers engineers, a crew is labelled `C1`…. */
  engineerId: string | null;
  crewId: string | null;
  /** The crew's name, as a person wrote it; null for an engineer. */
  crewName: string | null;
  startsAt: Date;
  endsAt: Date;
  /** Minutes from the engineer's visit before that day; null when not known. */
  travelMin: number | null;
}

export interface OrchestratorVisitFacts {
  entityId: number;
  projectId: string;
  milestoneId: string;
  /** The project's owner, whom the suggestion is for; null for the company's inbox. */
  ownerId: string | null;
  stepKey: string;
  /** The step's own title, written by an Executive; null for the standard steps. */
  stepTitle: string | null;
  /** Whole days in India the step has been current. */
  daysWaited: number;
  offers: readonly OfferedTime[];
}

/** The label of each offer's engineer (`E1`…) or crew (`C1`…), numbered in the offers' order. */
export function peopleLabels(offers: readonly OfferedTime[]): Map<string, string> {
  const labels = new Map<string, string>();
  let engineers = 0;
  let crews = 0;
  for (const o of offers) {
    if (o.engineerId !== null && !labels.has(o.engineerId)) {
      engineers += 1;
      labels.set(o.engineerId, `E${String(engineers)}`);
    }
    if (o.crewId !== null && !labels.has(o.crewId)) {
      crews += 1;
      labels.set(o.crewId, `C${String(crews)}`);
    }
  }
  return labels;
}
