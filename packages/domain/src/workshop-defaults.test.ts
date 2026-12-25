import { describe, expect, it } from 'vitest';
import { WORKSHOP_DEFAULTS } from './workshop-defaults';

// These are the defaults the user approved with design §6 to §8 until the workshop answers
// (docs/03-roadmap-appendix/backend-weeks-3-5.md §11). A change here is a workshop decision: update this test
// and regenerate the state-machine documents with it.
describe('workshop defaults', () => {
  it('hold the approved values', () => {
    expect(WORKSHOP_DEFAULTS).toEqual({
      tax: {
        placeOfSupplyOrder: ['site', 'account_gstin', 'entity'],
        roundDocumentToRupee: true,
        compositeSegments: ['residential_rooftop', 'commercial_epc'],
      },
      opportunity: { handoverLockHours: 48, reopenWindowDays: 30 },
      quote: { validityDays: 15 },
      numbering: {
        docCodes: {
          quote: 'Q',
          sales_order: 'SO',
          proforma: 'PI',
          challan: 'DC',
          purchase_order: 'PO',
          // R3 warranty claims
          warranty_claim: 'WC',
          // U2 goods receipts.
          goods_receipt: 'GRN',
          project: 'PRJ',
        },
        separator: '/',
        serialDigits: 4,
      },
      pricing: { tierByAccountType: {}, kitPricing: 'fixed' },
      credit: { exposureCountsConfirmedOrders: true },
      dispatch: { ewayBillThresholdPaise: 5_000_000n, ewayWarningHours: 6 },
      // H1 stock ledger
      stock: {
        reversalDays: 7,
        reservationHoldDays: 15,
        reservationReminderDays: 2,
        // H4: the days without a movement after which an item counts as not moving.
        noMovementDays: 180,
      },
      // U2 purchase orders
      procurement: { poApprovalFromRupees: 200_000, overdueAfterDays: 7 },
      // HR1 people and leave: HR-1's answer of 02-11-2026.
      hr: {
        workdayStart: '09:30',
        workdayEnd: '18:00',
        lunchMinutes: 30,
        workingDaysPerMonth: 26,
        graceMinutes: 10,
        halfDayUnderHours: 4,
        // The owner's decision of 25-12-2026.
        signInAfterLeaving: 'close',
        // HR2: until HR-1 answers.
        missingCheckOut: 'half_day',
        leaveTypes: [],
        holidays: [],
      },
      // J1 projects
      projects: {
        standardSteps: ['survey', 'dispatch', 'install', 'commission', 'handover'],
        // J5 scheduling board
        schedule: {
          roadFactor: 1.4,
          averageSpeedKmh: 30,
          bufferMin: 15,
          workingDay: { startMin: 570, endMin: 1080 },
        },
        // J9 visit booking
        visitMinutes: 120,
        // J11 handover, warranty and the CMC register
        handover: {
          warrantyStartsAt: 'handover',
          cmc: { termYears: 5, reminderDaysBefore: 30 },
        },
      },
      // The owner, 24-12-2026: a claim with its vendor this long asks for a person.
      warranty: { vendorAnswerDays: 15 },
      // Q1 labels
      labels: { sizeByKind: { serial: '50x25', bin: '50x25', package: '100x50' } },
      // FN1 payment milestones
      finance: {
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
        // FN3 collections
        reminderDays: [0, 3, 7],
        ageingBucketDays: [30, 60, 90],
        // FN6 job costing: the GST ledgers' names, the lead's decision of 01-12-2026
        gstLedgerWords: ['CGST', 'SGST', 'UTGST', 'IGST', 'Cess'],
      },
      crm: {
        dispositions: [
          { key: 1, code: 'interested', label: 'Interested', nextAction: 'callback' },
          { key: 2, code: 'call_back_later', label: 'Call back later', nextAction: 'callback' },
          { key: 3, code: 'not_reachable', label: 'Not reachable', nextAction: 'retry' },
          { key: 4, code: 'switched_off', label: 'Switched off', nextAction: 'retry' },
          { key: 5, code: 'wrong_number', label: 'Wrong number', nextAction: 'wrong_number' },
          { key: 6, code: 'not_interested', label: 'Not interested', nextAction: 'not_interested' },
          { key: 7, code: 'already_bought', label: 'Already bought', nextAction: 'not_interested' },
          { key: 8, code: 'qualified', label: 'Qualified', nextAction: 'qualified' },
        ],
        scoreBase: 50,
        scoreRules: [],
        firstContactSlaMinutes: null,
      },
      // The owner's defaults of 05-10-2026 for CALL-3 and CALL-5, the 15-minute log grace of
      // 13-10-2026 for CALL-8, for the sales head to confirm, and the 7-day DND check of the
      // Phase 2 design (§11, LAW-4), approved 13-11-2026.
      calling: {
        attemptDays: [0, 1, 2],
        nurtureCallDays: [7, 30, 90],
        logGraceMinutes: 15,
        dndFreshDays: 7,
        recordingNotice: 'call_recording_notice',
      },
      // The Phase 2 design §11 (W1), each for the client to confirm in the final phase.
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
        leadPipelineKey: 'farmer_pumps',
        // Question 5 (a) and §7.1 (S3): the code from ₹2,00,000, 5 minutes, 3 tries.
        otpFromRupees: 200_000,
        otpMinutes: 5,
        otpTries: 3,
      },
      sizing: {
        hazenWilliamsC: { hdpe: 140, gi: 120 },
        fittingsLossFraction: 0.1,
        efficiency: {
          submersible: { pump: 0.55, motor: 0.78 },
          surface: { pump: 0.6, motor: 0.82 },
        },
        solarArrayOversize: 1.3,
        moduleWp: 540,
        peakSunHours: 5.5,
        performanceRatio: 0.75,
        roofAreaPerKwSqm: 10,
        motorMarginFraction: 0.1,
        standardHp: [0.5, 1, 1.5, 2, 3, 5, 7.5, 10, 12.5, 15, 20, 25, 30],
        dutyFlowTolerance: 0.1,
        dutyFlowOvershootFactor: 1.5,
        surfaceMaxSuctionLiftM: 7,
        maxPipeVelocityMps: 2,
        sanctionedLoadRatio: 1,
        dcrSchemes: ['pm_surya_ghar', 'pm_kusum'],
      },
      // HP1: feedback a person may send a day.
      help: { feedbackPerDay: 10 },
      // J3: the requirement lists per flow and step (phase4 §10, PROJ-1), for the client to confirm.
      documents: {
        requirements: [
          {
            flow: 'standard',
            stepKey: 'survey',
            requirementKey: 'electricity_bill',
            mandatory: true,
            acceptedKinds: ['electricity_bill'],
            position: 1,
          },
          {
            flow: 'standard',
            stepKey: 'survey',
            requirementKey: 'identity_proof',
            mandatory: true,
            acceptedKinds: ['identity_proof'],
            position: 2,
          },
          {
            flow: 'standard',
            stepKey: 'survey',
            requirementKey: 'site_photos',
            mandatory: true,
            acceptedKinds: ['site_photo'],
            position: 3,
          },
          {
            flow: 'standard',
            stepKey: 'survey',
            requirementKey: 'property_papers',
            mandatory: false,
            acceptedKinds: ['property_papers'],
            position: 4,
          },
          {
            flow: 'standard',
            stepKey: 'commission',
            requirementKey: 'commissioning_report',
            mandatory: true,
            acceptedKinds: ['commissioning_report'],
            position: 1,
          },
          {
            flow: 'surya_ghar',
            stepKey: 'survey',
            requirementKey: 'electricity_bill',
            mandatory: true,
            acceptedKinds: ['electricity_bill'],
            position: 1,
          },
          {
            flow: 'surya_ghar',
            stepKey: 'survey',
            requirementKey: 'identity_proof',
            mandatory: true,
            acceptedKinds: ['identity_proof'],
            position: 2,
          },
          {
            flow: 'surya_ghar',
            stepKey: 'survey',
            requirementKey: 'site_photos',
            mandatory: true,
            acceptedKinds: ['site_photo'],
            position: 3,
          },
          {
            flow: 'surya_ghar',
            stepKey: 'survey',
            requirementKey: 'property_papers',
            mandatory: true,
            acceptedKinds: ['property_papers'],
            position: 4,
          },
          {
            flow: 'surya_ghar',
            stepKey: 'feasibility',
            requirementKey: 'sanctioned_load_letter',
            mandatory: true,
            acceptedKinds: ['sanctioned_load_letter'],
            position: 1,
          },
          {
            flow: 'surya_ghar',
            stepKey: 'agreement',
            requirementKey: 'agreement',
            mandatory: true,
            acceptedKinds: ['agreement'],
            position: 1,
          },
          {
            flow: 'surya_ghar',
            stepKey: 'installation',
            requirementKey: 'commissioning_report',
            mandatory: true,
            acceptedKinds: ['commissioning_report'],
            position: 1,
          },
          {
            flow: 'surya_ghar',
            stepKey: 'net_metering',
            requirementKey: 'net_meter_certificate',
            mandatory: true,
            acceptedKinds: ['net_meter_certificate'],
            position: 1,
          },
        ],
        // J7: the classifier's threshold (PROJ-3).
        classifyThreshold: 0.85,
      },
      // F1: five days offline (ADR 0012, PROJ-4) and the first release as the oldest app served.
      field: {
        offlineDays: 5,
        minimumAppVersion: '1.0.0',
        syncPageLimit: 500,
        syncCursorDays: 30,
        finishedProjectDays: 7,
        visitDaysAhead: 14,
      },
      // F4: HR-1's geofence and the selfie's 90 days; no expense limit until HR-3.
      attendance: { geofenceMetres: 200, selfieDays: 90 },
      expenses: {
        categoryLimits: { travel: null, fuel: null, food: null, site_purchase: null },
        // FN5: no role's limit until HR-3.
        roleLimits: {},
      },
      // BLUEPRINT §7.9, for the CA to confirm.
      retention: {
        unqualifiedLeadMonths: 24,
        importReconciliationDays: 30,
        unusedFileDays: 60,
        importFileOpenDays: 7,
        webhookPayloadDays: 30,
        webhookRowDays: 90,
        whatsappMediaYears: 3,
        askDays: 90,
        callRecordingMonths: 12,
        projectYears: 8,
        agentTraceDays: 30,
        chiefBriefingDays: 90,
        // The owner's decision of 23-12-2026.
        packageLabelDays: 30,
      },
      // AG3: no cash floor until the client names one.
      briefing: { cashFloorRupeesByCompany: {} },
      // DP1 privacy rights: named defaults pending legal advice.
      privacy: {
        requestDueDays: 30,
        exportExpiryDays: 7,
        incidentBoardHours: 72,
        incidentPeopleHours: 72,
        noticeInForceOn: null,
      },
    });
  });

  it('gives the default call outcomes nine number keys at most, each key and code once', () => {
    const list = WORKSHOP_DEFAULTS.crm.dispositions;
    expect(list.length).toBeLessThanOrEqual(9);
    expect(new Set(list.map((d) => d.key)).size).toBe(list.length);
    expect(new Set(list.map((d) => d.code)).size).toBe(list.length);
    for (const d of list) expect(d.key).toBeGreaterThanOrEqual(1);
  });

  it('lists the standard HP ratings in ascending order, each once', () => {
    const ratings = WORKSHOP_DEFAULTS.sizing.standardHp;
    expect([...ratings].sort((a, b) => a - b)).toEqual(ratings);
    expect(new Set(ratings).size).toBe(ratings.length);
  });

  it('keeps every sizing efficiency and ratio a fraction above 0 and at most 1', () => {
    const { efficiency, performanceRatio } = WORKSHOP_DEFAULTS.sizing;
    for (const value of [
      performanceRatio,
      ...Object.values(efficiency).flatMap((pair) => [pair.pump, pair.motor]),
    ]) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('always ends the place-of-supply order with the entity, so a document always has one', () => {
    expect(WORKSHOP_DEFAULTS.tax.placeOfSupplyOrder.at(-1)).toBe('entity');
  });
});
