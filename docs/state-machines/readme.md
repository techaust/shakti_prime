# State-machine specifications

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

The state-machine specifications (BLUEPRINT §19 item 2), with the checks of an upload. Each machine is data in `packages/domain/src/state-machines/machines`; `transition()` in `define-machine.ts` checks the permission, runs the guard and returns the target state and effects, and answers `conflict` with `<machine>_transition_not_allowed` for any other move (docs/03-roadmap-appendix/backend-weeks-3-5.md §7.1).

A machine marked **yes** under *Driven by commands* has commands that call `transition()` with it (`MACHINES_IN_USE` in `registry.ts`, checked against the commands by `registry.test.ts`). The others are specifications: the commands of their phase follow them when they are built (ROADMAP §3 onwards).

| Machine | Driven by commands | States | Events | Proposed items | Specification |
|---|---|---|---|---|---|
| Opportunity | **yes** | 4 | 7 | 1 | [opportunity.md](opportunity.md) |
| Task | **yes** | 3 | 4 | 0 | [task.md](task.md) |
| Duplicate candidate | **yes** | 3 | 3 | 0 | [duplicate-candidate.md](duplicate-candidate.md) |
| Quote | **yes** | 6 | 7 | 0 | [quote.md](quote.md) |
| Sales order | **yes** | 7 | 13 | 5 | [sales-order.md](sales-order.md) |
| Dispatch | **yes** | 5 | 8 | 5 | [dispatch.md](dispatch.md) |
| Project, standard install flow | **yes** | 4 | 6 | 9 | [project-standard.md](project-standard.md) |
| Project, PM Surya Ghar flow | **yes** | 12 | 13 | 3 | [project-surya-ghar.md](project-surya-ghar.md) |
| Subsidy gate | **yes** | 4 | 5 | 9 | [subsidy-gate.md](subsidy-gate.md) |
| Customer loan | **yes** | 4 | 4 | 1 | [customer-loan.md](customer-loan.md) |
| Warranty claim | **yes** | 6 | 6 | 7 | [warranty-claim.md](warranty-claim.md) |
| WhatsApp document filing | **yes** | 5 | 5 | 1 | [document-filing.md](document-filing.md) |
| File upload | **yes** | 6 | 8 | 0 | [file-upload.md](file-upload.md) |
| Expense claim | **yes** | 6 | 6 | 6 | [expense-claim.md](expense-claim.md) |
| Playbook directive | **yes** | 3 | 4 | 0 | [playbook-directive.md](playbook-directive.md) |
| Tally voucher | **yes** | 5 | 8 | 7 | [tally-voucher.md](tally-voucher.md) |
| Agent action | **yes** | 6 | 6 | 0 | [agent-action.md](agent-action.md) |
| Inbox item | **yes** | 2 | 5 | 0 | [inbox-item.md](inbox-item.md) |
| Knowledge Vault file | **yes** | 5 | 7 | 0 | [knowledge-file.md](knowledge-file.md) |
| Serial | **yes** | 8 | 22 | 18 | [serial.md](serial.md) |
| QC inspection | **yes** | 3 | 3 | 6 | [qc-inspection.md](qc-inspection.md) |
| Stock count | **yes** | 5 | 6 | 0 | [stock-count.md](stock-count.md) |
| Scheduled visit | **yes** | 4 | 7 | 4 | [schedule-slot.md](schedule-slot.md) |
| Purchase order | **yes** | 7 | 11 | 1 | [purchase-order.md](purchase-order.md) |
| Leave request | **yes** | 4 | 6 | 0 | [leave-request.md](leave-request.md) |
| Proforma | **yes** | 2 | 2 | 0 | [proforma.md](proforma.md) |
| Payment milestone | **yes** | 6 | 9 | 5 | [payment-milestone.md](payment-milestone.md) |
| Reservation | **yes** | 4 | 9 | 2 | [reservation.md](reservation.md) |
| Privacy request | **yes** | 4 | 4 | 0 | [privacy-request.md](privacy-request.md) |
| Site survey | **yes** | 2 | 5 | 0 | [survey.md](survey.md) |
| Incentive accrual | **yes** | 4 | 4 | 0 | [incentive-accrual.md](incentive-accrual.md) |
| Voice command | **yes** | 3 | 3 | 0 | [voice-command.md](voice-command.md) |
| Attendance correction | **yes** | 4 | 4 | 0 | [regularisation.md](regularisation.md) |
| Stock return | **yes** | 5 | 7 | 7 | [stock-return.md](stock-return.md) |
| CMC term | **yes** | 4 | 4 | 7 | [cmc.md](cmc.md) |
| Import | **yes** | 8 | 10 | 0 | [import-job.md](import-job.md) |

## Workshop defaults

Values used until the discovery workshop answers (docs/03-roadmap-appendix/backend-weeks-3-5.md §11); they live in `packages/domain/src/workshop-defaults.ts` and nowhere else.

| Setting | Default |
|---|---|
| `help.feedbackPerDay` | 10 |
| `tax.placeOfSupplyOrder` | site, account_gstin, entity |
| `tax.roundDocumentToRupee` | true |
| `tax.compositeSegments` | residential_rooftop, commercial_epc |
| `opportunity.handoverLockHours` | 48 |
| `opportunity.reopenWindowDays` | 30 |
| `quote.validityDays` | 15 |
| `numbering.docCodes.quote` | Q |
| `numbering.docCodes.sales_order` | SO |
| `numbering.docCodes.proforma` | PI |
| `numbering.docCodes.challan` | DC |
| `numbering.docCodes.purchase_order` | PO |
| `numbering.docCodes.warranty_claim` | WC |
| `numbering.docCodes.goods_receipt` | GRN |
| `numbering.docCodes.project` | PRJ |
| `numbering.separator` | / |
| `numbering.serialDigits` | 4 |
| `pricing.kitPricing` | fixed |
| `credit.exposureCountsConfirmedOrders` | true |
| `dispatch.ewayBillThresholdPaise` | 5000000 |
| `dispatch.ewayWarningHours` | 6 |
| `stock.reversalDays` | 7 |
| `stock.reservationHoldDays` | 15 |
| `stock.reservationReminderDays` | 2 |
| `stock.noMovementDays` | 180 |
| `warranty.vendorAnswerDays` | 15 |
| `hr.workdayStart` | 09:30 |
| `hr.workdayEnd` | 18:00 |
| `hr.lunchMinutes` | 30 |
| `hr.workingDaysPerMonth` | 26 |
| `hr.graceMinutes` | 10 |
| `hr.halfDayUnderHours` | 4 |
| `hr.signInAfterLeaving` | close |
| `hr.missingCheckOut` | half_day |
| `hr.leaveTypes` | none |
| `hr.holidays` | none |
| `projects.standardSteps` | survey, dispatch, install, commission, handover |
| `projects.schedule.roadFactor` | 1.4 |
| `projects.schedule.averageSpeedKmh` | 30 |
| `projects.schedule.bufferMin` | 15 |
| `projects.schedule.workingDay.startMin` | 570 |
| `projects.schedule.workingDay.endMin` | 1080 |
| `projects.visitMinutes` | 120 |
| `projects.handover.warrantyStartsAt` | handover |
| `projects.handover.cmc.termYears` | 5 |
| `projects.handover.cmc.reminderDaysBefore` | 30 |
| `procurement.poApprovalFromRupees` | 200000 |
| `procurement.overdueAfterDays` | 7 |
| `labels.sizeByKind.serial` | 50x25 |
| `labels.sizeByKind.bin` | 50x25 |
| `labels.sizeByKind.package` | 100x50 |
| `finance.milestoneSteps` | key: advance; label: Advance; percent: 50.00; amount: null; dueRule: on_confirmation; dueDays: null; loanGate: none<br>key: balance; label: Balance; percent: 50.00; amount: null; dueRule: before_dispatch; dueDays: null; loanGate: none |
| `finance.reminderDays` | 0, 3, 7 |
| `finance.ageingBucketDays` | 30, 60, 90 |
| `finance.gstLedgerWords` | CGST, SGST, UTGST, IGST, Cess |
| `crm.dispositions` | key: 1; code: interested; label: Interested; nextAction: callback<br>key: 2; code: call_back_later; label: Call back later; nextAction: callback<br>key: 3; code: not_reachable; label: Not reachable; nextAction: retry<br>key: 4; code: switched_off; label: Switched off; nextAction: retry<br>key: 5; code: wrong_number; label: Wrong number; nextAction: wrong_number<br>key: 6; code: not_interested; label: Not interested; nextAction: not_interested<br>key: 7; code: already_bought; label: Already bought; nextAction: not_interested<br>key: 8; code: qualified; label: Qualified; nextAction: qualified |
| `crm.scoreBase` | 50 |
| `crm.scoreRules` | none |
| `crm.firstContactSlaMinutes` | null |
| `calling.attemptDays` | 0, 1, 2 |
| `calling.nurtureCallDays` | 7, 30, 90 |
| `calling.logGraceMinutes` | 15 |
| `calling.dndFreshDays` | 7 |
| `calling.recordingNotice` | call_recording_notice |
| `whatsapp.keywords.stop` | stop, unsubscribe, stop all, stop promotions, band karo, band kar do, mat bhejo, message mat bhejo |
| `whatsapp.keywords.start` | start |
| `whatsapp.keywords.human` | human, agent, person, talk to a person, insaan, insaan se baat, kisi se baat karni hai |
| `whatsapp.keywords.status` | status, order status, quote status, mera order, mera quote, order kahan hai, status batao |
| `whatsapp.marketingHoldShare` | 0.8 |
| `whatsapp.startingLimit` | 250 |
| `whatsapp.messagesPerThreadHour` | 20 |
| `whatsapp.replyWaitMinutes` | 10 |
| `whatsapp.linkHosts` | none |
| `whatsapp.keepVideos` | false |
| `whatsapp.promiseWords` | discount, guarantee, gaurantee, free, free of cost, cashback, cash back, lowest price, best price, cheapest, promise, assured, waiver, muft, chhoot, chhut, pakka |
| `whatsapp.handoffWords.complaint` | complaint, complain, not working, stopped working, broken, damaged, faulty, refund, cheated, fraud, shikayat, kharab, band ho gaya, kaam nahi kar raha, dhokha |
| `whatsapp.handoffWords.legal` | legal, lawyer, advocate, court, police, consumer forum, legal notice, vakil, kanooni, adalat |
| `whatsapp.handoffWords.price` | price, prices, rate, rates, cost, costs, how much, quotation, kitna, kitne, kitne ka, kimat, keemat, daam, paisa, paise |
| `whatsapp.handoffWords.subsidy` | subsidy, subsidies, sabsidi, anudan, kusum, pm kusum, surya ghar, yojana, scheme, government scheme, sarkari |
| `whatsapp.leadPipelineKey` | farmer_pumps |
| `whatsapp.otpFromRupees` | 200000 |
| `whatsapp.otpMinutes` | 5 |
| `whatsapp.otpTries` | 3 |
| `sizing.hazenWilliamsC.hdpe` | 140 |
| `sizing.hazenWilliamsC.gi` | 120 |
| `sizing.fittingsLossFraction` | 0.1 |
| `sizing.efficiency.submersible.pump` | 0.55 |
| `sizing.efficiency.submersible.motor` | 0.78 |
| `sizing.efficiency.surface.pump` | 0.6 |
| `sizing.efficiency.surface.motor` | 0.82 |
| `sizing.solarArrayOversize` | 1.3 |
| `sizing.moduleWp` | 540 |
| `sizing.peakSunHours` | 5.5 |
| `sizing.performanceRatio` | 0.75 |
| `sizing.roofAreaPerKwSqm` | 10 |
| `sizing.motorMarginFraction` | 0.1 |
| `sizing.standardHp` | 0.5, 1, 1.5, 2, 3, 5, 7.5, 10, 12.5, 15, 20, 25, 30 |
| `sizing.dutyFlowTolerance` | 0.1 |
| `sizing.dutyFlowOvershootFactor` | 1.5 |
| `sizing.surfaceMaxSuctionLiftM` | 7 |
| `sizing.maxPipeVelocityMps` | 2 |
| `sizing.sanctionedLoadRatio` | 1 |
| `sizing.dcrSchemes` | pm_surya_ghar, pm_kusum |
| `documents.requirements` | flow: standard; stepKey: survey; requirementKey: electricity_bill; mandatory: true; acceptedKinds: electricity_bill; position: 1<br>flow: standard; stepKey: survey; requirementKey: identity_proof; mandatory: true; acceptedKinds: identity_proof; position: 2<br>flow: standard; stepKey: survey; requirementKey: site_photos; mandatory: true; acceptedKinds: site_photo; position: 3<br>flow: standard; stepKey: survey; requirementKey: property_papers; mandatory: false; acceptedKinds: property_papers; position: 4<br>flow: standard; stepKey: commission; requirementKey: commissioning_report; mandatory: true; acceptedKinds: commissioning_report; position: 1<br>flow: surya_ghar; stepKey: survey; requirementKey: electricity_bill; mandatory: true; acceptedKinds: electricity_bill; position: 1<br>flow: surya_ghar; stepKey: survey; requirementKey: identity_proof; mandatory: true; acceptedKinds: identity_proof; position: 2<br>flow: surya_ghar; stepKey: survey; requirementKey: site_photos; mandatory: true; acceptedKinds: site_photo; position: 3<br>flow: surya_ghar; stepKey: survey; requirementKey: property_papers; mandatory: true; acceptedKinds: property_papers; position: 4<br>flow: surya_ghar; stepKey: feasibility; requirementKey: sanctioned_load_letter; mandatory: true; acceptedKinds: sanctioned_load_letter; position: 1<br>flow: surya_ghar; stepKey: agreement; requirementKey: agreement; mandatory: true; acceptedKinds: agreement; position: 1<br>flow: surya_ghar; stepKey: installation; requirementKey: commissioning_report; mandatory: true; acceptedKinds: commissioning_report; position: 1<br>flow: surya_ghar; stepKey: net_metering; requirementKey: net_meter_certificate; mandatory: true; acceptedKinds: net_meter_certificate; position: 1 |
| `documents.classifyThreshold` | 0.85 |
| `field.offlineDays` | 5 |
| `field.minimumAppVersion` | 1.0.0 |
| `field.syncPageLimit` | 500 |
| `field.syncCursorDays` | 30 |
| `field.finishedProjectDays` | 7 |
| `field.visitDaysAhead` | 14 |
| `attendance.geofenceMetres` | 200 |
| `attendance.selfieDays` | 90 |
| `expenses.categoryLimits.travel` | null |
| `expenses.categoryLimits.fuel` | null |
| `expenses.categoryLimits.food` | null |
| `expenses.categoryLimits.site_purchase` | null |
| `retention.unqualifiedLeadMonths` | 24 |
| `retention.importReconciliationDays` | 30 |
| `retention.importFileOpenDays` | 7 |
| `retention.webhookPayloadDays` | 30 |
| `retention.webhookRowDays` | 90 |
| `retention.whatsappMediaYears` | 3 |
| `retention.askDays` | 90 |
| `retention.callRecordingMonths` | 12 |
| `retention.projectYears` | 8 |
| `retention.agentTraceDays` | 30 |
| `retention.chiefBriefingDays` | 90 |
| `retention.packageLabelDays` | 30 |
| `privacy.requestDueDays` | 30 |
| `privacy.exportExpiryDays` | 7 |
| `privacy.incidentBoardHours` | 72 |
| `privacy.incidentPeopleHours` | 72 |
| `privacy.noticeInForceOn` | null |
