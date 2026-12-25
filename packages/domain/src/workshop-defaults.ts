import {
  type MilestoneStep,
  WORKSHOP_DISPOSITIONS,
  WORKSHOP_DOCUMENT_REQUIREMENTS,
  WORKSHOP_LOCK_HOURS,
  type AccountType,
  type DispositionNextAction,
  type DocType,
  type LabelKind,
  type HandoverWarrantyBasis,
  type LabelSize,
  type PriceTierCode,
  type PipeMaterial,
  type PumpType,
  type Segment,
  type StaffRoleKey,
  type SubsidyScheme,
  type SupplySource,
} from '@shakti/contracts';
import { STANDARD_MILESTONES } from './state-machines/machines/project-standard';

/**
 * How the scheduling board reckons travel and the working day (J5, docs/03-roadmap-appendix/
 * phase4.md §10): `findScheduleConflicts()` and `suggestSlots()` read it.
 */
export interface ScheduleDefaults {
  /** Road distance over straight-line distance. */
  readonly roadFactor: number;
  readonly averageSpeedKmh: number;
  /** Minutes kept free between two visits, besides the travel. */
  readonly bufferMin: number;
  /** The working day in minutes after midnight IST, start inclusive and end exclusive. */
  readonly workingDay: { readonly startMin: number; readonly endMin: number };
}

/**
 * What becomes of the sign-in of a person HR marked as left: the Executives are told, and close it
 * themselves (`tell`), or the platform closes it the night after the last day (`close`).
 */
export type SignInAfterLeaving = 'tell' | 'close';

export interface WorkshopDefaults {
  readonly tax: {
    readonly placeOfSupplyOrder: readonly SupplySource[];
    readonly roundDocumentToRupee: boolean;
    readonly compositeSegments: readonly Segment[];
  };
  readonly opportunity: {
    readonly handoverLockHours: number;
    readonly reopenWindowDays: number;
  };
  readonly quote: { readonly validityDays: number };
  readonly numbering: {
    /** The document's code inside its number: `Q` in `ASH/Q/2026-27/0001`. */
    readonly docCodes: Readonly<Record<DocType, string>>;
    /** Between the company's code, the document's code, the year and the serial. */
    readonly separator: string;
    /** The serial is padded with zeros to this many digits. */
    readonly serialDigits: number;
  };
  readonly pricing: {
    /**
     * The tier each kind of customer is priced from when the customer has none of its own. Empty:
     * no map is set, so a quote takes the tier an Executive gives the customer.
     */
    readonly tierByAccountType: Readonly<Partial<Record<AccountType, PriceTierCode>>>;
    /** How a kit is priced on a quote: its own fixed price on the price list. */
    readonly kitPricing: 'fixed';
  };
  readonly credit: { readonly exposureCountsConfirmedOrders: boolean };
  readonly dispatch: {
    readonly ewayBillThresholdPaise: bigint;
    // D2 dispatch
    /** Hours before an e-way bill's validity lapses that the watch warns of it (STOCK-3). */
    readonly ewayWarningHours: number;
  };
  // H1 stock ledger
  readonly stock: {
    /** Days after a movement within which a person may reverse it (docs/03-roadmap-appendix/phase3.md §10). */
    readonly reversalDays: number;
    // H2 reservations
    /** Days a reservation holds stock for an order (STOCK-4). */
    readonly reservationHoldDays: number;
    /** Days before a reservation lapses that its order's owner and the Inventory Manager are told. */
    readonly reservationReminderDays: number;
    // H4 the Inventory home and stock reports
    /** Days without a movement after which ageing and the home flag an item held (STOCK-1). */
    readonly noMovementDays: number;
  };
  // R3 warranty claims
  readonly warranty: {
    /** Days a claim waits for its vendor's answer before a person has to ask for it. */
    readonly vendorAnswerDays: number;
  };
  // HR1 people and leave
  readonly hr: {
    /** The working day in IST, `HH:MM`, which a new shift starts from on the Shifts screen. */
    readonly workdayStart: string;
    readonly workdayEnd: string;
    readonly lunchMinutes: number;
    /** Working days in a month, for the CA's monthly sheet (HR4). */
    readonly workingDaysPerMonth: number;
    /** Minutes after the shift's start before a person counts as late. */
    readonly graceMinutes: number;
    /** A day with fewer hours worked than this counts as half a day (HR2). */
    readonly halfDayUnderHours: number;
    /** What becomes of the sign-in of a person who left; an Executive's is another Executive's to close. */
    readonly signInAfterLeaving: SignInAfterLeaving;
    // HR2 attendance review
    /**
     * What a working day with a check-in and no check-out counts as until a regularisation gives
     * the time (HR-1 replaces it): marked `no_check_out` beside the status.
     */
    readonly missingCheckOut: 'half_day';
    /** Leave types and holidays: none until HR-2 answers. */
    readonly leaveTypes: readonly [];
    readonly holidays: readonly [];
  };
  // J1 projects
  readonly projects: {
    /**
     * The steps a standard project copies when its company has published no checklist for its
     * segment (docs/03-roadmap-appendix/phase4.md §10, PROJ-2), by key; the screens name each from
     * the message catalogue (`projects.defaultSteps.*`).
     */
    readonly standardSteps: readonly string[];
    // J5 scheduling board
    readonly schedule: ScheduleDefaults;
    // J9 visit booking
    /** How long a site visit the WhatsApp assistant offers a customer lasts, in minutes. */
    readonly visitMinutes: number;
    // J11 handover, warranty and the CMC register
    readonly handover: {
      /**
       * What an installed serial's warranty starts from: the handover day, or the delivery day D2
       * recorded (`HandoverWarrantyBasis`).
       */
      readonly warrantyStartsAt: HandoverWarrantyBasis;
      readonly cmc: {
        /** Years a PM Surya Ghar installation's CMC runs from its handover. At least 1. */
        readonly termYears: number;
        /**
         * Days before each anniversary that the General Manager is reminded, and before the end
         * that a term falls due. At least 1.
         */
        readonly reminderDaysBefore: number;
      };
    };
  };
  // U2 purchase orders
  readonly procurement: {
    /** The Inventory Manager approves a purchase order whose grand total is below this (rupees). */
    readonly poApprovalFromRupees: number;
    /** Days after its expected date when an open purchase order is overdue. */
    readonly overdueAfterDays: number;
  };
  // Q1 labels
  readonly labels: {
    /** The label stock each kind prints on, in millimetres (docs/03-roadmap-appendix/phase3.md §2 q9). */
    readonly sizeByKind: Readonly<Record<LabelKind, LabelSize>>;
  };
  // FN1 payment milestones
  readonly finance: {
    /**
     * The payment terms an order is planned from when its company has published none for its
     * segment (Settings › Payment terms).
     */
    readonly milestoneSteps: readonly MilestoneStep[];
    // FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2, §10).
    /**
     * When a payment still unpaid is reminded on WhatsApp: days after its due date, the due date
     * itself first. Each step is sent once; a step missed is not sent once a later one is.
     */
    readonly reminderDays: readonly number[];
    /** The upper bounds of the ageing view's buckets, in days past the due date; the last is open. */
    readonly ageingBucketDays: readonly [number, number, number];
    // FN6 job costing (docs/03-roadmap-appendix/phase5.md §8.2, question 10 (a)).
    /**
     * The words that name a GST ledger in Tally (matched as whole words, in any case): a sales
     * voucher's or credit note's taxable value is its amount less its entries on those ledgers.
     */
    readonly gstLedgerWords: readonly string[];
  };
  readonly crm: {
    readonly dispositions: readonly {
      readonly key: number;
      readonly code: string;
      readonly label: string;
      readonly nextAction: DispositionNextAction;
    }[];
    readonly scoreBase: number;
    readonly scoreRules: readonly [];
    readonly firstContactSlaMinutes: number | null;
  };
  readonly calling: CallingDefaults;
  readonly whatsapp: WhatsAppDefaults;
  readonly sizing: SizingDefaults;
  // HP1 in-app help and feedback (docs/03-roadmap-appendix/phase7.md §4).
  readonly help: {
    /**
     * How many messages of feedback one person may send a day (in India), so a stuck form or a
     * habit cannot fill the Executives' notifications.
     */
    readonly feedbackPerDay: number;
  };
  // J3 customer documents and requirements
  readonly documents: {
    /**
     * The requirements per flow and step (PROJ-1, docs/03-roadmap-appendix/phase4.md §10): the seed
     * writes them for every company once, and an Executive changes them in Settings › Document
     * requirements.
     */
    readonly requirements: typeof WORKSHOP_DOCUMENT_REQUIREMENTS;
    // J7 document collection on WhatsApp
    /**
     * The classifier's confidence at or above which the platform files a document a customer sent
     * on WhatsApp (PROJ-3, phase4 §2 question 9 (a)); below it the document waits for a person.
     * Set again after the workshop's trial, during which every document waits for a person (the
     * company's `document_settings.trial`, on until an Executive switches it off).
     */
    readonly classifyThreshold: number;
  };
  // F1 field app foundation (docs/03-roadmap-appendix/phase4.md §10).
  readonly field: {
    /** Days an engineer may work with no data connection before the app asks them to sync (PROJ-4). */
    readonly offlineDays: number;
    /**
     * The oldest field app the server still serves (FLD-03): every mobile route refuses an older
     * one with `app_update_required`. A deployment raises it with `FIELD_MIN_APP_VERSION`.
     */
    readonly minimumAppVersion: string;
    // F2 sync engine (docs/03-roadmap-appendix/phase4.md §7.4).
    /** The most changes one pull answers; the app pulls again at once while more wait. */
    readonly syncPageLimit: number;
    /**
     * Days a pull cursor lasts: an app that has not pulled for longer starts a full pull. The
     * refresh token's 30 days, past which the engineer signs in again anyway.
     */
    readonly syncCursorDays: number;
    /** Days a completed or cancelled project stays on the engineer's phone after it ended. */
    readonly finishedProjectDays: number;
    /**
     * F3: days ahead a booked visit reaches the engineer's phone, so the days they may work
     * offline are covered (PROJ-4).
     */
    readonly visitDaysAhead: number;
  };
  // F4 attendance and expense capture (docs/03-roadmap-appendix/phase4.md §8.5, §10).
  readonly attendance: {
    /**
     * The geofence of an office or hub, and of a visit's site, in metres, when HR names no other
     * radius for a site: a check-in farther than this, or with a fix less precise, is marked for
     * review (HR-1).
     */
    readonly geofenceMetres: number;
    /** Days a check-in's selfie is kept; then the files sweep removes its bytes (HR-1, DPDP). */
    readonly selfieDays: number;
  };
  readonly expenses: {
    /**
     * The most one line of each category may claim before it is flagged `over_limit` for the
     * approver, in rupees as `numeric(14,2)` text; null is no limit. None until HR-3 answers.
     */
    readonly categoryLimits: Readonly<
      Record<'travel' | 'fuel' | 'food' | 'site_purchase', string | null>
    >;
    /**
     * FN5 (docs/03-roadmap-appendix/phase5.md §8.1, HR-3): a role's own limit for a category, in
     * rupees as `numeric(14,2)` text, which takes the place of `categoryLimits` for a person in that
     * role; a line takes the highest limit any of the person's roles in the claim's company has.
     * None until HR-3 answers.
     */
    readonly roleLimits: Readonly<
      Partial<
        Record<
          StaffRoleKey,
          Readonly<Partial<Record<'travel' | 'fuel' | 'food' | 'site_purchase', string>>>
        >
      >
    >;
  };
  readonly retention: {
    /**
     * Months after its last activity when an unqualified lead with no transaction is anonymised
     * (`crm.lead.anonymise`). The database takes 12 to 120.
     */
    readonly unqualifiedLeadMonths: number;
    /**
     * Days an import's rows keep what the file said (`raw_json`, `normalised_json`) after the job
     * ended (all rows added, stopped or undone) or was last touched, for its reconciliation; then
     * the import purge clears them (`imports.job.purge`). The database takes 7 to 365.
     */
    readonly importReconciliationDays: number;
    /**
     * Days an uploaded import file's bytes are kept when its job has not ended (or never began);
     * a file whose job ended is deleted at the next run. The database takes 1 to 90.
     */
    readonly importFileOpenDays: number;
    /**
     * Days a stored webhook payload is kept after its delivery was processed; then the sweep
     * removes it and keeps the row (docs/03-roadmap-appendix/phase2.md §2, question 10). At least 1.
     */
    readonly webhookPayloadDays: number;
    /** Days a `webhook_inbox` row is kept after it arrived; then the sweep removes it. At least 1. */
    readonly webhookRowDays: number;
    /**
     * Years a file a customer sent on WhatsApp is kept, after which only the text of its thread
     * stays (BLUEPRINT §7.9). The removal job comes with the retention jobs of Phase 2's close.
     */
    readonly whatsappMediaYears: number;
    /**
     * Days an Ask the Business conversation is kept after it was last used, and a question and
     * its answer after it was asked; then the database's daily sweep removes them
     * (`ask-conversations-purge`, whose days a security test keeps equal to this). At least 1.
     */
    readonly askDays: number;
    /**
     * Months a call's recording is kept; then the hourly sweep removes its bytes and keeps the
     * call and its file's row (BLUEPRINT §7.9, docs/03-roadmap-appendix/phase2.md §6.3). At least 1.
     */
    readonly callRecordingMonths: number;
    /**
     * J1: years a project, its checklist and the people on it are kept after it was completed or
     * cancelled (BLUEPRINT §7.9 keeps financial records and sales orders 8 years); then archived.
     */
    readonly projectYears: number;
    /**
     * AU1: days an agent run's trace (its masked prompts and answers) is kept, then the
     * database's daily sweep removes it (`agent-run-traces-purge`, whose days a security test
     * keeps equal to this). At least 1.
     */
    readonly agentTraceDays: number;
    /**
     * AG3: days a company's morning briefing is kept, then the database's daily sweep removes it
     * (`chief-briefings-purge`, whose days a security test keeps equal to this). At least 1.
     */
    readonly chiefBriefingDays: number;
    /**
     * Days the file of a dispatch's package labels, which name the customer and the place, is kept
     * after it was stored; then the hourly files sweep removes its bytes and keeps its row
     * (`files.package_label.expire`). The database holds the same days as a floor
     * (`app.package_labels_due()` and `app.package_labels_gone()`, which a test on real Postgres
     * keeps equal to this), so a smaller figure here removes nothing sooner.
     */
    readonly packageLabelDays: number;
    /**
     * Days a photo or signature taken for a record is kept when no record names it; then the hourly
     * files sweep removes it (`files.unused.retire`, `files.unused.record_deleted`). A phone can be
     * weeks without a signal, and its record must still find its photo. The database holds the same
     * days as a floor (`app.unused_files_retire()`, which a test on real Postgres keeps equal to
     * this), so a smaller figure here removes nothing sooner.
     */
    readonly unusedFileDays: number;
  };
  /** AG3: the Chief of Staff's morning briefing (docs/runs/phase6/ag3-chief-of-staff.md). */
  readonly briefing: {
    /**
     * The money received in the last seven days in India below which a company's cash check
     * fires, in whole rupees, by company id. A company with none shows its figure with no limit
     * set, and the check never fires. The client's figure: empty until the owners give it.
     */
    readonly cashFloorRupeesByCompany: Readonly<Partial<Record<number, number>>>;
  };
  /**
   * DP1 privacy rights (docs/runs/phase7/dp1-privacy-rights.md): every period here is a named
   * default pending legal advice, never presented as the law's number.
   */
  readonly privacy: {
    /** Days after it was received by which a person's rights request is due to be answered. */
    readonly requestDueDays: number;
    /** Days an access request's export can be opened after it was built; then it expires. */
    readonly exportExpiryDays: number;
    /** Hours after an incident was found by which the Data Protection Board is to be told. */
    readonly incidentBoardHours: number;
    /** Hours after an incident was found by which the people affected are to be told. */
    readonly incidentPeopleHours: number;
    /**
     * The day the public privacy notice is in force since, `YYYY-MM-DD`; null until the client
     * approves its text (LAW-3), and the notice then shows no date.
     */
    readonly noticeInForceOn: string | null;
  };
}

/** WhatsApp messaging (docs/03-roadmap-appendix/phase2.md §6.1, §11). */
export interface WhatsAppDefaults {
  /**
   * What a customer writes, the whole message and in any case, to opt out (`stop`), to ask for a
   * person (`human`) or for the state of their order (`status`, S3), in English and Roman Hindi.
   */
  readonly keywords: Readonly<Record<'stop' | 'human' | 'status', readonly string[]>>;
  /**
   * The share of the portfolio's messaging limit (business-initiated conversations to distinct
   * customers in a rolling 24 hours) past which a marketing template waits, so service messages
   * always have room.
   */
  readonly marketingHoldShare: number;
  /** The messaging limit until Meta reports one: the first tier of a new portfolio. */
  readonly startingLimit: number;
  /** Messages sent on one thread in an hour, at most. */
  readonly messagesPerThreadHour: number;
  /** Minutes a chat handed to people waits for a reply, in calling hours, before its notice. */
  readonly replyWaitMinutes: number;
  /**
   * The hosts a message may link to: the companies' own sites. Empty until the client gives them,
   * so until then a message with a link is held back by the output filter.
   */
  readonly linkHosts: readonly string[];
  /**
   * Whether a video a customer sends is kept. Off until the owner decides (docs/07-security.md §8):
   * nothing can find or cover an identity number in a film. While off, no video is fetched, and
   * its chat says one came and that staff can ask for a photo or a call.
   */
  readonly keepVideos: boolean;
  /**
   * Words that make a promise or an offer, which no reply the WhatsApp Concierge drafts may hold
   * (docs/03-roadmap-appendix/phase2.md §7.2, its output filter), in English and Roman Hindi, each
   * matched as a whole word in any case, with its plural and past forms. Flagged for the sales
   * head to confirm (§13, question 11).
   */
  readonly promiseWords: readonly string[];
  /**
   * Words in a customer's message that hand the chat from the WhatsApp Concierge to people at once
   * (A3, §7.2): a complaint, a legal matter, a question of price and one of subsidy.
   */
  readonly handoffWords: {
    readonly complaint: readonly string[];
    readonly legal: readonly string[];
    readonly price: readonly string[];
    readonly subsidy: readonly string[];
  };
  /**
   * The pipeline a lead from a WhatsApp number no customer holds starts in (`crm.lead.ingest` needs
   * one, since WhatsApp has no ingest source); the Triage agent and the callers move it on.
   */
  readonly leadPipelineKey: string;
  /**
   * The grand total, in rupees, from which accepting a quote on WhatsApp also needs a one-time
   * code sent on the chat (question 5 (a), docs/03-roadmap-appendix/phase2.md §2); below it the
   * Accept button alone accepts.
   */
  readonly otpFromRupees: number;
  /** Minutes a one-time code for a WhatsApp acceptance holds. */
  readonly otpMinutes: number;
  /** Tries a customer has at one code; a code missed this many times is cleared. */
  readonly otpTries: number;
}

/** The cold calling rules (docs/03-roadmap-appendix/phase1.md §7.2, §11; workshop CALL-3 and CALL-5). */
export interface CallingDefaults {
  /**
   * Unanswered attempts in all before a lead moves to nurture, and the day of each, counted from
   * the day of the first attempt (0 is that day). One entry per attempt.
   */
  readonly attemptDays: readonly number[];
  /** The days after a lead enters nurture on which a nurture call falls due. */
  readonly nurtureCallDays: readonly number[];
  /**
   * How many minutes after calling hours end a call that started in them may still be logged
   * (workshop CALL-8): its outcome is recorded instead of lost.
   */
  readonly logGraceMinutes: number;
  /**
   * Days a DND check of a number stays fresh for a promotional call (BLUEPRINT §7.7); an older one
   * is looked up again at the dial (docs/03-roadmap-appendix/phase2.md §5.2, §11).
   */
  readonly dndFreshDays: number;
  /**
   * The voice prompt said to the customer before a click-to-dial call is recorded
   * (`packages/contracts/src/templates/voice`, LAW-3): the company's Exotel flow plays it, and
   * until a flow can be attached to a click-to-dial call it is the first line of the caller's
   * script card (docs/03-roadmap-appendix/phase2.md §6.3).
   */
  readonly recordingNotice: 'call_recording_notice';
}

/** The engineering constants the sizing calculators use (docs/03-roadmap-appendix/phase1.md §6.7, §11). */
export interface SizingDefaults {
  readonly hazenWilliamsC: Readonly<Record<PipeMaterial, number>>;
  readonly fittingsLossFraction: number;
  readonly efficiency: Readonly<
    Record<PumpType, { readonly pump: number; readonly motor: number }>
  >;
  readonly solarArrayOversize: number;
  readonly moduleWp: number;
  readonly peakSunHours: number;
  readonly performanceRatio: number;
  readonly roofAreaPerKwSqm: number;
  readonly motorMarginFraction: number;
  readonly standardHp: readonly number[];
  readonly dutyFlowTolerance: number;
  readonly dutyFlowOvershootFactor: number;
  readonly surfaceMaxSuctionLiftM: number;
  readonly maxPipeVelocityMps: number;
  readonly sanctionedLoadRatio: number;
  readonly dcrSchemes: readonly SubsidyScheme[];
}

/**
 * Every default the tax engine and the state machines use in place of an answer the discovery
 * workshop has not yet given (docs/03-roadmap-appendix/backend-weeks-3-5.md §11, BLUEPRINT §19). The workshop
 * changes a value here and nowhere else; the state-machine documents list these values, so
 * regenerate them (`pnpm --filter @shakti/domain machines:docs`) after a change.
 *
 * Each entry names where the default comes from. Values that are settled by the blueprint (the
 * 15-day quote validity, the ₹50,000 e-way bill threshold) live here too because the blueprint
 * calls them configurable.
 */
export const WORKSHOP_DEFAULTS: WorkshopDefaults = {
  /** HP1: ten a day, the lead's figure of 30-11-2026 (the review's finding 6). For the owner to confirm. */
  help: { feedbackPerDay: 10 },
  tax: {
    /** Design §11 q1 (CA): site state, else the state in the account's GSTIN, else the entity's. */
    placeOfSupplyOrder: ['site', 'account_gstin', 'entity'],
    /** Design §11 q1 (CA): the document total rounds to the whole rupee, the difference in `round_off`. */
    roundDocumentToRupee: true,
    /** Design §6: composite supply applies to works-contract lines in these segments only. */
    compositeSegments: ['residential_rooftop', 'commercial_epc'],
  },
  opportunity: {
    /** Design §11 q2: how long an assignment locks the owner (per pipeline later). */
    handoverLockHours: WORKSHOP_LOCK_HOURS,
    /** Design §7.2: a lost opportunity may be reopened within this many days. */
    reopenWindowDays: 30,
  },
  quote: {
    /** BLUEPRINT §8.3: calendar days of validity, ending at the end of the day in IST. */
    validityDays: 15,
  },
  /**
   * Workshop SALE-1 (Accounts, Owner): the format of every document number, per company, document
   * and financial year with no gaps (ADR 0006). This is the pack's first example,
   * `ASH/Q/2026-27/0001`, which numbering has used since Phase 0; Accounts confirm or change it
   * here, in one place (docs/13-client-packs/exit-gate-actions.md). A series keeps the prefix it started
   * its year with.
   */
  numbering: {
    docCodes: {
      quote: 'Q',
      sales_order: 'SO',
      proforma: 'PI',
      challan: 'DC',
      purchase_order: 'PO',
      // R3: the brief's code for a warranty claim (docs/runs/phase3/r3-warranty.md, point 1).
      warranty_claim: 'WC',
      // U2 goods receipts.
      goods_receipt: 'GRN',
      // J1: the design's own code for a project (docs/03-roadmap-appendix/phase4.md §5).
      project: 'PRJ',
    },
    separator: '/',
    serialDigits: 4,
  },
  pricing: {
    /**
     * Workshop PRICE-1 (Owner, Sales head): which tier each kind of customer is priced from. The
     * pack proposes no map, so none is set: a quote is priced from the tier an Executive gives the
     * customer on Account 360 (`crm.account.tier.set`), and a customer with none cannot be quoted
     * until they have one (the owner's decision of 05-10-2026).
     */
    tierByAccountType: {},
    /**
     * Workshop PRICE-3 (Owner): a kit is sold as one line at its own fixed price on each price list
     * (Price lists › Kits), as the pack describes today; the sum of its parts' prices is not used.
     */
    kitPricing: 'fixed',
  },
  credit: {
    /** Design §11 q3: dealer exposure counts confirmed orders not yet paid. */
    exposureCountsConfirmedOrders: true,
  },
  dispatch: {
    /** BLUEPRINT §8.4: consignment value in paise above which a dispatch needs an e-way bill (₹50,000). */
    ewayBillThresholdPaise: 5_000_000n,
    // D2 dispatch
    /** Phase 3 design §8.1, §10: the watch warns six hours before a validity lapses. For STOCK-3. */
    ewayWarningHours: 6,
  },
  // H1 stock ledger
  stock: {
    /** Phase 3 design §10: a movement made in error is reversed within seven days. For STOCK-1. */
    reversalDays: 7,
    // H2 reservations
    /** Phase 3 design §2 question 3 (a), §10: a reservation holds 15 days. For STOCK-4. */
    reservationHoldDays: 15,
    /** Phase 3 design §2 question 3 (a), §10: told 2 days before it lapses. For STOCK-4. */
    reservationReminderDays: 2,
    // H4 the Inventory home and stock reports
    /** Phase 3 design §8.2, §10: stock without movement for 180 days in ageing. For STOCK-1. */
    noMovementDays: 180,
  },
  // R3 warranty claims
  warranty: {
    /** Decided by the owner on 24-12-2026: a claim that waits 15 days for the vendor asks for a person. */
    vendorAnswerDays: 15,
  },
  // HR1 people and leave: HR-1's answer of 02-11-2026 (docs/03-roadmap-appendix/phase5.md §10).
  hr: {
    workdayStart: '09:30',
    workdayEnd: '18:00',
    lunchMinutes: 30,
    workingDaysPerMonth: 26,
    graceMinutes: 10,
    halfDayUnderHours: 4,
    // The owner's decision of 25-12-2026: it closes by itself in the night after the last day, but an
    // Executive's, which another Executive closes (docs/runs/phase7/fu-sign-in-closes.md). The words
    // that say so are `leaving` and `notifications` in the message catalogue and the help of People
    // and Staff: they change with it.
    signInAfterLeaving: 'close',
    // HR2 attendance review
    missingCheckOut: 'half_day',
    leaveTypes: [],
    holidays: [],
  },
  // J1 projects
  projects: {
    /**
     * Phase 4 design §10 (PROJ-2): survey, dispatch, install, commission and handover
     * (BLUEPRINT §8.5), until the client gives the steps per segment; an Executive publishes the
     * company's own on Settings › Project steps.
     */
    standardSteps: STANDARD_MILESTONES,
    // J5 scheduling board
    /**
     * Phase 4 design §10 and question 6 (a) (PROJ-4, with HR-1's partial answer for the day):
     * travel between two sites is the straight-line distance × 1.4 ÷ 30 km/h, with 15 minutes
     * between visits, and the slot finder offers times within 09:30 to 18:00 IST. No routing
     * service is called. The project manager confirms or gives the usual travel times (PROJ-4).
     */
    schedule: {
      roadFactor: 1.4,
      averageSpeedKmh: 30,
      bufferMin: 15,
      workingDay: { startMin: 9 * 60 + 30, endMin: 18 * 60 },
    },
    // J9 visit booking
    /**
     * Phase 4 design §8.2 (PROJ-4): a visit the WhatsApp assistant offers a customer lasts two
     * hours, until the project manager gives the usual length of a site visit; a person booking
     * on the board chooses the length themselves.
     */
    visitMinutes: 120,
    // J11 handover, warranty and the CMC register
    handover: {
      /**
       * Phase 4 design §10 and §9.1 (PROJ-5): an installed serial's warranty starts on the
       * handover day, the workshop's choice between the handover and the delivery day.
       */
      warrantyStartsAt: 'handover',
      cmc: {
        /** Phase 4 design question 11 (a) and §12 question 8 (PROJ-5): five years from the handover. */
        termYears: 5,
        /**
         * Phase 4 design §9.1 (PROJ-5): the General Manager is reminded 30 days before each year
         * of maintenance starts, and a term falls due 30 days before it ends.
         */
        reminderDaysBefore: 30,
      },
    },
  },
  // U2 purchase orders
  procurement: {
    /**
     * Phase 3 design §2 question 5 (a), for the client's question 8 (who approves purchase orders
     * and up to what amount): the Inventory Manager approves an order whose grand total including
     * GST is below this many rupees; the Executive approves any amount.
     */
    poApprovalFromRupees: 200_000,
    /** Phase 3 design §10: an order is overdue this many days after its expected date. */
    overdueAfterDays: 7,
  },
  // Q1 labels
  labels: {
    /**
     * Phase 3 design question 9 (a), decided by the owner on 23-11-2026: serials and bins on
     * 50 × 25 mm stock, packages on 100 × 50 mm. The client's printer and stock are checked in the
     * final phase (INV-07).
     */
    sizeByKind: { serial: '50x25', bin: '50x25', package: '100x50' },
  },
  // FN1 payment milestones
  finance: {
    /**
     * Phase 5 design question 6 (a) and §10, the order journey recorded on 02-11-2026: an advance
     * and a balance, half on confirmation and half before dispatch, with no loan gate. Workshop
     * question 3 of the final phase (the CA and Accounts) confirms or changes them, per company and
     * segment, in Settings › Payment terms.
     */
    milestoneSteps: [
      {
        key: 'advance',
        label: 'Advance',
        percent: '50.00',
        amount: null,
        dueRule: 'on_confirmation',
        dueDays: null,
        loanGate: 'none',
      },
      {
        key: 'balance',
        label: 'Balance',
        percent: '50.00',
        amount: null,
        dueRule: 'before_dispatch',
        dueDays: null,
        loanGate: 'none',
      },
    ],
    // FN3: phase5.md §10, on the due date, after 3 days and after 7 days; buckets of 30, 60 and 90
    // days. Workshop question 3 of the final phase (the CA and Accounts) confirms or changes them.
    reminderDays: [0, 3, 7],
    ageingBucketDays: [30, 60, 90],
    // FN6: the lead's decision of 01-12-2026 (point 14 (a)), the names Tally's GST set-up gives
    // its duty ledgers; the Tally visit (workshop FIN-1) confirms the company's ledger names.
    gstLedgerWords: ['CGST', 'SGST', 'UTGST', 'IGST', 'Cess'],
  },
  crm: {
    /**
     * Design §11, workshop CALL-1: the pack's example call outcomes for the whole group, each with
     * the queue's next step. The list lives in `@shakti/contracts` so the database seed writes the
     * same one; Executives change it on the pipelines settings page.
     */
    dispositions: WORKSHOP_DISPOSITIONS,
    /** Design §11, workshop CRM-3: the score every lead starts from before any rule applies. */
    scoreBase: 50,
    /** Design §11, workshop CRM-3: no score rules, so every lead starts level. */
    scoreRules: [],
    /** Design §6.6: no first-contact time limit on any pipeline until the sales head sets one. */
    firstContactSlaMinutes: null,
  },
  /**
   * The owner's defaults of 05-10-2026 for the sales head to confirm (docs/11-decisions.md, workshop
   * CALL-3 and CALL-5). Every retry and nurture call falls due at the start of that day's calling
   * hours (`nextCallingWindowStart`).
   */
  calling: {
    /** CALL-3: three attempts in all, on the day of the first call, the next day and day 3. */
    attemptDays: [0, 1, 2],
    /** CALL-5: nurture calls on day 7, 30 and 90 after the lead enters nurture, then none. */
    nurtureCallDays: [7, 30, 90],
    /**
     * CALL-8, for the sales head to confirm: a call that started before 9 PM may be logged until
     * 9:15 PM (the sales-integrity audit fix of 13-10-2026, DOM-6); a later log is refused.
     */
    logGraceMinutes: 15,
    /**
     * Phase 2 design §11, for the client in the final phase (LAW-4): a promotional dial needs a DND
     * check newer than 7 days.
     */
    dndFreshDays: 7,
    /**
     * Phase 2 design §11 and §13 question 3 (LAW-3): the wording is the developer's, plain and
     * true whether or not the call is recorded, until the owner's legal adviser gives the final text.
     */
    recordingNotice: 'call_recording_notice',
  },
  /**
   * Phase 2 design §11, each for the client to confirm in the final phase (§13): the keywords in
   * English and Roman Hindi; the marketing hold at 80% of the budget; 250 conversations until Meta
   * reports a tier (BLUEPRINT §13); 20 messages an hour per thread; 10 minutes before a waiting
   * chat's notice; no link host until the companies' sites are given.
   */
  whatsapp: {
    keywords: {
      stop: [
        'stop',
        'unsubscribe',
        'stop all',
        'stop promotions',
        'band karo',
        'band kar do',
        'mat bhejo',
        'message mat bhejo',
      ],
      human: [
        'human',
        'agent',
        'person',
        'talk to a person',
        'insaan',
        'insaan se baat',
        'kisi se baat karni hai',
      ],
      status: [
        'status',
        'order status',
        'quote status',
        'mera order',
        'mera quote',
        'order kahan hai',
        'status batao',
      ],
    },
    marketingHoldShare: 0.8,
    startingLimit: 250,
    messagesPerThreadHour: 20,
    replyWaitMinutes: 10,
    linkHosts: [],
    keepVideos: false,
    promiseWords: [
      'discount',
      'guarantee',
      'gaurantee',
      'free',
      'free of cost',
      'cashback',
      'cash back',
      'lowest price',
      'best price',
      'cheapest',
      'promise',
      'assured',
      'waiver',
      'muft',
      'chhoot',
      'chhut',
      'pakka',
    ],
    /**
     * The words that hand a chat from the WhatsApp Concierge to people at once (A3, design §7.2),
     * in English and Roman Hindi, each a whole word or phrase in any case: a complaint, a legal
     * matter, a question of price and one of subsidy, which only a person answers. For the sales
     * head to confirm in the final phase, as the promise words are.
     */
    handoffWords: {
      complaint: [
        'complaint',
        'complain',
        'not working',
        'stopped working',
        'broken',
        'damaged',
        'faulty',
        'refund',
        'cheated',
        'fraud',
        'shikayat',
        'kharab',
        'band ho gaya',
        'kaam nahi kar raha',
        'dhokha',
      ],
      legal: [
        'legal',
        'lawyer',
        'advocate',
        'court',
        'police',
        'consumer forum',
        'legal notice',
        'vakil',
        'kanooni',
        'adalat',
      ],
      price: [
        'price',
        'prices',
        'rate',
        'rates',
        'cost',
        'costs',
        'how much',
        'quotation',
        'kitna',
        'kitne',
        'kitne ka',
        'kimat',
        'keemat',
        'daam',
        'paisa',
        'paise',
      ],
      subsidy: [
        'subsidy',
        'subsidies',
        'sabsidi',
        'anudan',
        'kusum',
        'pm kusum',
        'surya ghar',
        'yojana',
        'scheme',
        'government scheme',
        'sarkari',
      ],
    },
    // For the sales head to confirm (phase 2 design §13, question 8): the farm pump line, the
    // group's largest by enquiries, until a WhatsApp number per business line is known.
    leadPipelineKey: 'farmer_pumps',
    // Question 5 (a), approved 13-11-2026: a code from ₹2,00,000; 5 minutes and 3 tries (§7.1).
    otpFromRupees: 200_000,
    otpMinutes: 5,
    otpTries: 3,
  },
  /**
   * Engineering constants in place of the engineering head's figures (design §6.7, §11). Each is
   * a common textbook or trade value, not a client fact, until the engineering head confirms it
   * (docs/13-client-packs/exit-gate-actions.md). A sizing stores the constants it used with its result.
   */
  sizing: {
    /** Hazen-Williams C: textbook values for new HDPE (140) and galvanised iron (120) pipe. */
    hazenWilliamsC: { hdpe: 140, gi: 120 },
    /** Bends, valves and joints as a share of the pipe's friction loss: the common 10% allowance. */
    fittingsLossFraction: 0.1,
    /** Pump and motor efficiencies: typical values for small agricultural pump sets. */
    efficiency: {
      submersible: { pump: 0.55, motor: 0.78 },
      surface: { pump: 0.6, motor: 0.82 },
    },
    /**
     * Solar pump array size as a multiple of the motor's rated output (its standard HP in kW, the
     * motor output, not its electrical input): the common 1.3 allowance for heat, dust and low
     * sun. For the engineering head to confirm both the basis and the figure.
     */
    solarArrayOversize: 1.3,
    /** Module watt-peak: a common rating of the DCR modules on sale. */
    moduleWp: 540,
    /** Peak sun hours a day for Rajasthan: the commonly used annual average. */
    peakSunHours: 5.5,
    /** Share of rated output that reaches the meter: the common 0.75 for small rooftop systems. */
    performanceRatio: 0.75,
    /** Shade-free roof area per kWp of modules: the commonly quoted 10 m². */
    roofAreaPerKwSqm: 10,
    /**
     * Margin over the shaft power before the standard rating is chosen, so the motor never runs at
     * its limit (0.1 = 10% more): the common design allowance. For the engineering head to confirm.
     */
    motorMarginFraction: 0.1,
    /** Motor ratings on sale, in HP: the common Indian ratings from 0.5 to 30 HP. */
    standardHp: [0.5, 1, 1.5, 2, 3, 5, 7.5, 10, 12.5, 15, 20, 25, 30],
    /**
     * How far below the needed flow a chosen pump's duty flow may fall: 10%, a common allowance
     * for the spread of pump curves. For the engineering head to confirm.
     */
    dutyFlowTolerance: 0.1,
    /**
     * How many times the needed flow a chosen pump may deliver before it is too large for the site
     * (1.5 = half as much again): a common limit before a pump runs far from its best point. For
     * the engineering head to confirm.
     */
    dutyFlowOvershootFactor: 1.5,
    /**
     * The deepest water, at rest plus the drawdown, a surface pump can draw up: 7 m, the common
     * practical limit below the 10 m air pressure allows. For the engineering head to confirm.
     */
    surfaceMaxSuctionLiftM: 7,
    /**
     * Water velocity in the delivery pipe above which a wider pipe is advised: 2 m/s, the common
     * design limit for pumping mains. Advice only; it never puts a sizing out of bounds. For the
     * engineering head to confirm.
     */
    maxPipeVelocityMps: 2,
    /**
     * The DC module size allowed per kW of sanctioned load: 1.0, so a rooftop system's kWp may
     * equal the sanctioned load and not exceed it, the strict reading. For the engineering head
     * to confirm against the distribution company's rule.
     */
    sanctionedLoadRatio: 1,
    /** Schemes whose subsidy requires DCR modules: PM Surya Ghar and PM-KUSUM. */
    dcrSchemes: ['pm_surya_ghar', 'pm_kusum'],
  },
  // J3 customer documents and requirements: the workshop's lists until the client answers PROJ-1.
  // J7: the classifier's threshold, 0.85 until the trial sets it (PROJ-3).
  documents: { requirements: WORKSHOP_DOCUMENT_REQUIREMENTS, classifyThreshold: 0.85 },
  /**
   * BLUEPRINT §7.9: unqualified leads with no transaction are anonymised 24 months after their
   * last activity. Retention periods are confirmed with the CA (docs/13-client-packs/workshop-pack.md).
   */
  /**
   * F1 (docs/03-roadmap-appendix/phase4.md §2 question 7, §10): five days offline (ADR 0012) until
   * the workshop answers PROJ-4; the first release of the app is the oldest one served.
   */
  field: {
    offlineDays: 5,
    minimumAppVersion: '1.0.0',
    // F2: the contract's default page; the refresh window; a week to look back at a finished job.
    syncPageLimit: 500,
    syncCursorDays: 30,
    finishedProjectDays: 7,
    // F3: two weeks of booked visits, more than the 5 days offline (PROJ-4).
    visitDaysAhead: 14,
  },
  // F4 attendance and expense capture: HR-1's 200 metres and 90 days for the selfie (phase 4
  // design §10, push plan P5-6); no expense limit until HR-3 gives the policy.
  attendance: {
    geofenceMetres: 200,
    selfieDays: 90,
  },
  expenses: {
    categoryLimits: { travel: null, fuel: null, food: null, site_purchase: null },
    // FN5: no role's limit until HR-3 answers.
    roleLimits: {},
  },
  retention: {
    unqualifiedLeadMonths: 24,
    /**
     * Audit SEC-1 (12-10-2026): thirty days, which covers the cutover's two-week parallel run and
     * its reconciliation (IMP-02) with time to spare. For the owner and the CA to confirm.
     */
    importReconciliationDays: 30,
    /** Audit SEC-1: a week for an import left before its rows are added. For the owner to confirm. */
    importFileOpenDays: 7,
    /**
     * The owner's decision of 13-11-2026 (phase 2 design §2, question 10): payloads hold phone
     * numbers and message text, so they go 30 days after processing and the row 90 days after it
     * arrived. For the CA to confirm (phase 2 design §13, question 10).
     */
    webhookPayloadDays: 30,
    webhookRowDays: 90,
    /** BLUEPRINT §7.9: WhatsApp media three years, then the text alone. For the CA to confirm. */
    whatsappMediaYears: 3,
    /**
     * The owner's decision of 13-11-2026 (phase 2 design §11): 90 days. For the CA to confirm
     * (phase 2 design §13, question 10).
     */
    askDays: 90,
    /**
     * BLUEPRINT §7.9 and phase 2 design §11: call recordings twelve months. For the CA to confirm
     * (phase 2 design §13, question 10).
     */
    callRecordingMonths: 12,
    /**
     * J1: a project is kept as its order is, 8 years after it ended (BLUEPRINT §7.9's financial
     * records and sales orders), a named default pending the CA (phase 4 design §5).
     */
    projectYears: 8,
    /**
     * AU1: the owner's decision of 27-11-2026 (phase 6 design §2, question 7 (a)): 30 days.
     */
    agentTraceDays: 30,
    /**
     * AG3: 90 days, as Ask the Business keeps its conversations; a briefing holds staff names and
     * counts only (docs/runs/phase6/ag3-chief-of-staff.md point 7). For the owner to confirm.
     */
    chiefBriefingDays: 90,
    /** The lead's ruling, told to the owner on 23-12-2026: 30 days from the day they were printed. */
    packageLabelDays: 30,
    /** The lead's ruling of 25-12-2026: a phone can be weeks without a signal before its record comes. */
    unusedFileDays: 60,
  },
  // AG3: no floor until the client names one (point 2, check 6).
  briefing: {
    cashFloorRupeesByCompany: {},
  },
  // DP1 privacy rights: named defaults pending legal advice (the brief, point 1), for the owner and
  // the client's legal adviser to confirm; none is the law's number.
  privacy: {
    requestDueDays: 30,
    exportExpiryDays: 7,
    incidentBoardHours: 72,
    incidentPeopleHours: 72,
    noticeInForceOn: null,
  },
};
