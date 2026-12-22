// What the agent traces journey (`e2e/agent-traces.spec.ts`) and its seed
// (`e2e/setup/agent-traces.ts`) agree on. No database code here, so the journey runs inside the
// Linux snapshot container too.
//
// The journey's own run: in the snapshot company, where no journey writes, one run of the Sizing &
// Quote agent through the agent runtime with a recorded (fake) model answer, refused by its own
// checks, so it writes nothing else. Its question carries a made-up phone number, which the runtime
// masks before the model sees it and the trace keeps masked.

export const AGENT_TRACES = {
  company: { entityId: 3, name: 'Agro Solar Hub' },
  /** The question the run asks, as the agent's code writes it. */
  question:
    'Suggest the quote lines for a 5 HP solar pump on a 120 metre borewell. The farmer asked to be called on +91 98290 12345.',
  /** The same question as the model saw it, and as the trace shows it. */
  masked:
    'Suggest the quote lines for a 5 HP solar pump on a 120 metre borewell. The farmer asked to be called on [phone].',
  /** The digits that must never show. */
  phoneDigits: '98290 12345',
  /** The recorded answer: a quantity the sizing does not allow, so the checks refuse it. */
  answer: '{"lines":[{"choice":"C1","qty":"900"}]}',
  /** The fixed instructions the run gives the model, which the trace page leaves out. */
  system: 'You choose the quote lines for a sized solar pump from the candidates given.',
} as const;
