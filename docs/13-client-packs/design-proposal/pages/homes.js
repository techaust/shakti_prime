/* The homes pages: drawn by the lane design-homes. Home of the nine roles home.js does not draw, each a page of its own in the
   Page list too, and two pages of what Home shows when little waits and when a part of it could not be read. */
(() => {
const DAY = 'Wednesday 23-12-2026';
const wrap = (...parts) => `<div class="homes-page">${parts.join('')}</div>`;
const cols = (main, side) => `<div class="two-col"><div>${main.join('')}</div><aside>${side.join('')}</aside></div>`;
/* A date, a number of a paper and a size never break over two lines. */
/* One thing that waits: icon, what it is, the facts, the button's word, the screen it opens. o: late, p (the page's main action), label (the button said in full). */
const whole = t => t.replace(/\d\d-\d\d-\d{4}|(?:Q|SO)-\d{4}|[\d.]+ (?:HP|kW|km)\b/g, '<span class="nowrap">$&</span>');
const w = (icon, title, text, word, to, o = {}) => [icon, whole(title), whole(text), word ? btn(word, { k: o.p ? 'p sm' : 'sm', to, label: o.label }) : '', o.late];
/* The day line, with its hours said in words. The words of a long bar stay in sight when a phone has scrolled past its start. */
const clock = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
const said = lanes => 'Today, hour by hour. ' + lanes.map(([n, ev]) => `${n}: ${ev.map(([f, l, t, s]) => t + (l >= 9.5 ? ', all day' : `, ${clock(f)} to ${clock(f + l)}`) + (s === 'done' ? ', done' : s === 'late' ? ', late' : '')).join('; ') || 'nothing'}.`).join(' ');
const line = lanes => `<div class="homes-day">${day(lanes).replace(/aria-label="[^"]*"/, `tabindex="0" aria-label="${said(lanes)}"`).replace(/(<span class="ev [^>]*>)([^<]*)<\/span>/g, '$1<span class="homes-ev">$2</span></span>')}</div>`;
/* A target: what is done of what was set. */
const meters = l => `<div class="homes-meters">${l.map(([n, a, b, u = '']) => `<div><p><span>${n}</span><span class="num muted">${a} of ${b}${u}</span></p><div class="meter" role="img" aria-label="${n}: ${a} of ${b}${u}"><i style="width:${Math.min(100, a / b * 100)}%"></i></div></div>`).join('')}</div>`;
/* Bars of one measure: name, value, and the value as it is written. */
const bars = (l, wide = '') => { const m = Math.max(...l.map(x => x[1])); return `<dl class="homes-bars ${wide}">${l.map(([n, v, t]) => `<div><dt>${n}</dt><dd><span class="homes-bar"><i style="width:${(v / m * 100).toFixed(1)}%"></i></span><span class="num">${t ?? v}</span></dd></div>`).join('')}</dl>`; };
const table = (heads, rows) => `<table class="cards"><thead><tr>${heads.map(([t, c = '']) => `<th class="${c}">${t}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((v, k) => `<td class="${heads[k][1] || ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const name = (t, two, to) => `${to ? `<a href="#${to}" class="strong homes-link">${t}</a>` : `<span class="strong">${t}</span>`}${two ? `<span class="two">${two}</span>` : ''}`;

/* The day of the whole group, as the General Manager sees it. */
HOME.G = () => wrap(head({ title: 'Today', sub: DAY + ', all four companies' }),
 line([['Visits', [[9.5, 1.5, 'Survey, Chomu', 'done'], [11, 2, 'Installation, Bagru'], [14, 1.5, 'Inspection, Sikar']]], ['Left', [[10, 1, '2 dispatches', 'done']]], ['To leave', [[10.2, 1.2, '3 are packed']]], ['Late', [[9, 2.4, '3 first calls', 'late']]]]),
 cols([
  block('Past its limit', todo([
   w('phone-call', '3 new leads have had no first call', 'The oldest came at 09:00. Rohit has 2 of them, Neha has 1.', 'Open', 'leads', { late: 1, p: 1, label: 'Open the 3 leads' }),
   w('receipt-text', 'Cable from Marudhar Cables is 9 days late', 'It was due on 14-12-2026. Two orders wait for it.', 'Open', 'purchasing', { late: 1, label: 'Open the purchase order' }),
   w('hard-hat', 'Bagru, 10 HP pump, has not moved for 6 days', 'The electricity company has not given the load sanction. Suresh looks after it.', 'Open', 'projects', { late: 1, label: 'Open the Bagru project' })]), { note: '3' }),
  block('Also waiting', todo([
   w('user-round', '2 leads have no owner', 'Both came from the website this morning, from Chaksu and Dudu.', 'Give out', 'leads', { label: 'Give out the 2 leads' }),
   w('shopping-cart', 'Shree Traders is held for credit', 'Order SO-1184 for ₹2,40,000, held for 2 days. An Executive decides.', 'Open', 'order', { label: 'Open order SO-1184' }),
   w('truck', 'Goods for Bagru have no e-way bill number', 'Packed at 10:10. Accounts or the Inventory Manager enters the number.', 'Open', 'dispatch', { label: 'Open the dispatch for Bagru' }),
   w('calendar-days', '3 people asked for leave', 'The first of them starts on 28-12-2026.', 'Decide', 'leave', { label: 'Decide on leave for 3 people' })]), { note: '4' }),
  block('This week so far', `<div class="figs">${fig('Orders confirmed', '14', '3 more than by last Wednesday', 'up')}${fig('First calls in time', '86 of 94', '5 more in time than last week', 'up')}${fig('Visits done', '11', '2 fewer than by last Wednesday', 'down')}${fig('Dispatches delivered', '9', '1 more than by last Wednesday', 'up')}</div>`, { to: ['Open reports', 'reports'] })],
 [block('Open leads', bars([['New', 38], ['Contacted', 64], ['Qualified', 41], ['Quoted', 29]]) + `<p class="muted homes-under">172 open leads in all.</p>`, { to: ['Open the board', 'leads'] }),
  block('People today', facts([['At work', '52 of 59'], ['Not in yet', '3'], ['On leave', '4']]), { to: ['See who', 'attendance'] })]));

/* A team lead sees each caller's day, so a late call shows on the person who has it. */
const sorted = 'Calls';
HOME.T = () => wrap(head({ title: '4 late calls in your team', sub: DAY + ', five callers', acts: btn('Set targets', { to: 'targets' }) + btn('Open Rohit’s queue', { k: 'p', i: 'phone-call', to: 'calling' }) }),
 line([['Rohit', [[9, 2.4, '2 first calls', 'late'], [13, .9, '2 callbacks']]], ['Neha', [[9.7, 1.7, '1 first call', 'late'], [14.5, .9, 'Callback']]], ['Priya', [[10, .8, 'Sunita D.', 'done'], [11, .8, 'Imran K.', 'late'], [12.5, .9, 'Ramesh C.'], [15, .9, '2 callbacks']]], ['Aman', [[9.5, 1.1, '3 callbacks', 'done'], [16, .9, 'Callback']]], ['Pooja', [[10.2, .9, 'Callback', 'done'], [12, .9, '2 callbacks']]]]),
 cols([
  block('Needs you', todo([
   w('phone-call', 'Rohit has 2 late first calls', 'Mahendra S. of Renwal has waited since 09:00. Rohit has made 6 calls today.', 'Open queue', 'calling', { late: 1, label: 'Open queue of Rohit' }),
   w('phone-call', 'Neha has 1 late first call', 'Kamla B. of Sambhar has waited since 09:40.', 'Open queue', 'calling', { late: 1, label: 'Open queue of Neha' }),
   w('phone-call', 'Priya has 1 late callback', 'Imran K. of Chomu asked for a call at 11:00.', 'Open queue', 'calling', { late: 1, label: 'Open queue of Priya' }),
   w('user-round', '2 leads have no owner', 'Both came from the website this morning, from Chaksu and Dudu.', 'Give out', 'leads', { label: 'Give out the 2 leads' }),
   w('calendar-days', 'Aman asked for 2 days of leave', '28-12-2026 to 29-12-2026. Nobody else in the team is away then.', 'Decide', 'leave', { label: 'Decide the leave of Aman' }),
   w('wallet', 'Pooja sent an expense claim', '₹640 for two journeys to the Phulera camp.', 'Check', 'claims', { label: 'Check the claim of Pooja' })])),
  block('Callers', `<div class="homes-seg" role="group" aria-label="Period">${['Today', 'This week', 'This month'].map((t, k) => `<button type="button" aria-pressed="${!k}">${t}</button>`).join('')}</div><table class="cards"><thead><tr><th>Caller</th>${['Calls', 'Qualified', 'Orders', 'kW sold', 'Waiting'].map(t => `<th class="right" ${t === sorted ? 'aria-sort="descending"' : ''}><button type="button" class="homes-sort">${t}${t === sorted ? i('arrow-down', 's') : ''}</button></th>`).join('')}</tr></thead><tbody>${[['Aman', 18, 3, 1, '7.7', 11], ['Pooja', 15, 2, 0, '0', 16], ['Neha', 14, 1, 1, '3.3', 17], ['Priya', 9, 2, 0, '0', 14], ['Rohit', 6, 1, 0, '0', 21]].map(([n, c, q, o, k, wait]) => `<tr><td>${name(n, '', 'calling')}<span class="two homes-phone">${q} qualified, ${o} ${o === 1 ? 'order' : 'orders'}, ${wait} waiting</span></td><td class="right">${c} <span class="muted">of 40</span></td><td class="right hidep">${q} <span class="muted">of 5</span></td><td class="right hidep">${o}</td><td class="right hidep">${k}</td><td class="right hidep">${wait}</td></tr>`).join('')}</tbody></table>`)],
 [block('Team target today', meters([['Calls', 62, 200], ['Leads qualified', 9, 25], ['Orders confirmed', 2, 4], ['kW sold', 11, 30, ' kW']]))]));

/* The Lead Converter: Converting's own order of work, never the tele-caller's queue. */
HOME.L = () => wrap(head({ title: '7 customers to move on', sub: DAY, acts: btn('Start with Lalita D.', { k: 'p', i: 'phone-call', to: 'converting' }) }),
 line([['Callbacks', [[10.5, .9, 'Lalita D.', 'late'], [12, 1.1, 'Om Prakash'], [15.5, 1.1, 'Bhanwar S.']]], ['New leads', [[10.2, 1.1, '2 handed over']]], ['Quotes', [[9, 10, '2 quotes end today']]]]),
 cols([
  block('Next up', todo([
   w('phone-call', 'Lalita D., Phagi', 'Callback was due at 10:30. Quote Q-2231 for a 7.5 HP pump, ₹3,42,000, sent on Monday.', 'Call', 'converting', { late: 1, label: 'Call Lalita D.' }),
   w('file-text', 'Om Prakash, Sanganer: his quote ends today', 'Q-2204 for a 3.3 kW rooftop, ₹1,98,000. He asked for a call at 12:00.', 'Call', 'converting', { label: 'Call Om Prakash' }),
   w('file-text', 'Rekha M., Bassi: her quote ends today', 'Q-2209 for a 5 HP pump, ₹2,74,500. Sent 8 days ago, no answer yet.', 'Call', 'converting', { label: 'Call Rekha M.' }),
   w('shopping-cart', 'Ramesh Choudhary: his order waits for money', 'SO-1179. The second payment of ₹1,15,500 is 5 days late.', 'Open', 'orders', { label: 'Open order SO-1179' }),
   w('sliders-horizontal', 'Kailash Y., Jobner: no pump size yet', 'Qualified 2 days ago. The bore is 180 feet deep.', 'Size pump', 'converting', { label: 'Size pump for Kailash Y.' }),
   w('user-round', '2 new leads were handed to you', 'Sita R. of Chaksu and Harish K. of Dudu, both at 10:15.', 'Open', 'leads', { label: 'Open the 2 new leads' })]), { to: ['Open Converting', 'converting'] })],
 [block('Your target this month', meters([['Orders confirmed', 9, 14], ['kW sold', 46, 70, ' kW']]) + '<p class="muted homes-under">8 days left.</p>'),
  block('Chats', todo([w('message-square-text', '2 wait for a reply', 'The oldest came 25 minutes ago.', 'Open', 'messages', { label: 'Open the 2 chats' })]))]));

/* The Store Manager: the person at the counter first, then what goes out and what comes in. */
HOME.S = () => wrap(head({ title: 'The store today', sub: DAY + ', Jaipur store', acts: btn('Add a walk-in customer', { k: 'p', i: 'plus', to: 'leadform' }) }),
 line([['Left', [[10, 1, '2 dispatches', 'done']]], ['To leave', [[10.2, 1.2, '3 are packed']]], ['Coming in', [[9.6, 1.4, 'Pipe counted in', 'done'], [12, 7, 'Solar panels, expected today']]], ['Callbacks', [[13, 1, 'Vimla J.'], [16.5, 1, 'Gopal L.']]]]),
 cols([
  block('Your customers', todo([
   w('store', 'Dinesh P. collects his order today', 'A 3 HP pump and 60 metres of pipe. Packed, on shelf A-04.', 'Open', 'dispatch', { label: 'Open the goods for Dinesh P.' }),
   w('phone-call', 'Call Vimla J., Bassi, at 13:00', 'She came in on Monday about a 2 kW rooftop.', 'Call', 'converting', { label: 'Call Vimla J.' }),
   w('file-text', 'Gopal L., Chaksu: his quote ends tomorrow', 'Q-2214 for a 5 HP pump, ₹2,68,000. A callback is set for 16:30.', 'Open', 'quotes', { label: 'Open quote Q-2214' })])),
  block('Goods going out', table([['For'], ['Packed at', 'hidep'], ['Status', 'right']], [
   [name('Gram Panchayat Bagru', 'SO-1172, 14 items', 'dispatch'), '10:10', st('No e-way bill number', 'bad')],
   [name('Jain Agencies, Kotputli', 'SO-1175, 6 items', 'dispatch'), '10:40', st('Ready to leave', 'ok')],
   [name('Meena Krishi Kendra, Dausa', 'SO-1177, 9 items', 'dispatch'), '11:05', st('Ready to leave', 'ok')]]), { to: ['All dispatches', 'dispatch'] }),
  block('Goods coming in', table([['Goods'], ['Due', 'hidep'], ['Status', 'right']], [
   [name('Cable 4 sq mm, 500 metres', 'Marudhar Cables', 'purchasing'), '14-12-2026', st('9 days late', 'bad')],
   [name('Solar panel 540 W, 60 pieces', 'Rajdhani Solar', 'purchasing'), '23-12-2026', st('Expected today', 'info')],
   [name('Pump controller 5 HP, 10 pieces', 'Aravali Electricals. 2 go to Kisan Seva Kendra', 'purchasing'), '26-12-2026', st('On the way')]]))],
 [block('Running low', meters([['Solar panel 540 W', 12, 20], ['MC4 connector, pair', 40, 100], ['PVC pipe 63 mm', 90, 150, ' metres']]) + '<p class="muted homes-under">What is free now, of the level to buy more at.</p>', { to: ['All 6 items', 'stock'] }),
  block('Stock count', todo([w('clipboard-check', 'Shelf A, Jaipur', '14 of 22 bins are counted.', 'Go on', 'counts', { label: 'Go on with the count of shelf A' })]))]));

/* The Inventory Manager: today's 17 figures become the ones that need a hand, in the order of the clock. */
HOME.I = () => wrap(head({ title: '4 dispatches to pick', sub: DAY + ', Jaipur store', acts: btn('Start picking', { k: 'p', i: 'package', to: 'dispatch' }) }),
 line([['Left', [[10, 1, '2 dispatches', 'done']]], ['To leave', [[10.2, 1.2, '3 are packed']]], ['E-way bills', [[10.2, 1.2, 'Bagru has none', 'late']]], ['Coming in', [[9.6, 1.4, 'Pipe counted in', 'done'], [12, 7, 'Solar panels, expected today']]]]),
 cols([
  block('Needs you', todo([
   w('truck', 'Goods for Bagru cannot leave yet', 'Packed at 10:10 for SO-1172, ₹6,12,500. The e-way bill number is missing.', 'Add number', 'dispatch', { late: 1, label: 'Add number of the e-way bill for Bagru' }),
   w('truck', 'Kotputli and Dausa are ready to leave', 'Packed at 10:40 and 11:05. Both have their papers.', 'Send', 'dispatch', { label: 'Send the 2 dispatches' }),
   w('receipt-text', 'Cable from Marudhar Cables is 9 days late', 'It was due on 14-12-2026. Two orders wait for it.', 'Open', 'purchasing', { late: 1, label: 'Open the purchase order' }),
   w('receipt-text', '2 purchase orders wait for your approval', 'Connectors and pipe, ₹86,400 in all. They were drafted because stock ran low.', 'Review', 'purchasing', { label: 'Review the 2 purchase orders' }),
   w('clipboard-check', 'The count of rack C is ready to check', '3 of 40 items differ from the record.', 'Check', 'counts', { label: 'Check the count of rack C' }),
   w('shield-check', '2 warranty claims wait for a supplier', 'The older one, a 5 HP controller, was sent 12 days ago.', 'Open', 'warranty', { label: 'Open the 2 warranty claims' })])),
  block('To pick', table([['For'], ['Items', 'right hidep'], ['Asked for', 'right']], [
   [name('Balaji Traders, Sanganer', 'SO-1180', 'dispatch'), '5', 'Yesterday 16:20'],
   [name('Shyam Lal, Bagru', 'SO-1181', 'dispatch'), '3', 'Yesterday 17:45'],
   [name('Prem Devi, Phulera', 'SO-1182', 'dispatch'), '7', 'Today 09:30'],
   [name('Bherulal, Dudu', 'SO-1183', 'dispatch'), '4', 'Today 10:50']]))],
 [block('Running low', meters([['Solar panel 540 W', 12, 20], ['MC4 connector, pair', 40, 100], ['PVC pipe 63 mm', 90, 150, ' metres']]) + '<p class="muted homes-under">What is free now, of the level to buy more at.</p>', { to: ['All 6 items', 'stock'] }),
  block('Not moving', fig('Items with no movement in 90 days', '11', 'Look at them before you buy more') + `<p class="homes-under">${btn('See the 11 items', { k: 'sm', to: 'stock' })}</p>`)]));

/* The Project Manager: one lane an engineer, so a clash shows as two visits on one line. */
HOME.P = () => wrap(head({ title: '3 visits today, 1 clash', sub: DAY, acts: btn('Book a visit', { k: 'p', i: 'calendar-range', to: 'schedule' }) }),
 line([['Suresh', [[9.5, 1.5, 'Survey, Chomu', 'done'], [11, 2, 'Installation, Bagru']]], ['Mukesh', [[14, 1.5, 'Inspection, Sikar'], [15.25, 1.5, 'Survey, Renwal', 'late']]], ['Vikram', [[9, 10, 'On leave', 'done']]]]),
 cols([
  block('Needs you', todo([
   w('calendar-clock', 'Mukesh has two visits at 15:15', 'The Renwal survey is not confirmed yet, and Suresh is free from 13:00.', 'Change', 'schedule', { late: 1, label: 'Change the Renwal visit' }),
   w('hard-hat', 'Bagru, 10 HP pump, has not moved for 6 days', 'The electricity company has not given the load sanction.', 'Open', 'projects', { late: 1, label: 'Open the Bagru project' }),
   w('hard-hat', 'Sikar, 3 kW rooftop, has no visit booked', 'Installation is next. It has waited 4 days.', 'Book', 'schedule', { late: 1, label: 'Book the visit in Sikar' }),
   w('clipboard-check', 'A quality check waits for your sign-off', 'Phulera, 5 HP pump. Suresh filled all 24 points yesterday.', 'Check', 'projects', { label: 'Check the Phulera quality list' }),
   w('landmark', '2 subsidy papers are ready to send', 'Portal registration for Om Prakash, net meter for Geeta S.', 'Open', 'approvals', { label: 'Open the 2 subsidy papers' }),
   w('file-check', '5 papers from customers are not filed', 'They came on WhatsApp. The oldest came yesterday at 18:10.', 'File them', 'approvals', { label: 'File them: 5 papers' })])),
  block('Tomorrow', table([['Visit'], ['Who', 'hidep'], ['Time', 'right']], [
   [name('Survey, Dudu', 'Mangal Ram, 7.5 HP pump', 'schedule'), 'Suresh', '10:00 to 11:30'],
   [name('Installation, Phagi', 'Nathu Lal, 5 HP pump', 'schedule'), 'Mukesh', '10:30 to 14:00'],
   [name('Handover, Phulera', 'Sharda D., 5 HP pump', 'schedule'), 'Suresh', '15:00 to 16:00']]), { to: ['Open the schedule', 'schedule'] })],
 [block('Subsidy, by stage', bars([['Portal registration', 6], ['Feasibility', 4], ['Installation', 5], ['Net meter', 3], ['Waiting for the subsidy', 7]], 'homes-long') + '<p class="muted homes-under">25 applications are running.</p>', { to: ['All applications', 'approvals'] }),
  block('Your team', todo([
   w('calendar-check', '6 of 7 are at work', 'Vikram is on leave until 24-12-2026.', '', ''),
   w('wallet', 'Mukesh sent an expense claim', '₹1,180 for diesel and food.', 'Check', 'claims', { label: 'Check the claim of Mukesh' })]))]));

/* The Field Engineer: the job of this hour, and what it asks for. */
HOME.F = () => wrap(head({ title: 'Installation at Bagru, until 13:00', sub: DAY + '. Hanuman Sahay, 5 HP pump', acts: btn('Open this job', { k: 'p', i: 'hard-hat', to: 'projects' }) }),
 line([['Visits', [[9.5, 1.5, 'Survey, Chomu', 'done'], [11, 2, 'Installation, Bagru']]], ['At work', [[9.1, 2.3, 'Checked in at 09:06', 'done']]]]),
 cols([
  block('What this job needs', todo([
   w('package', 'The goods are at the site', 'Pump, controller and 120 metres of cable came yesterday at 16:30.', '', ''),
   w('clipboard-check', 'The installation checklist, 24 points', '9 are filled. The earthing and the pump plate each need a photo.', '', ''),
   w('signature', 'The customer’s signature', 'It comes last, on your phone.', '', '')]), { note: 'Fill these in the field app' }),
  block('Next visits', table([['Visit'], ['Day', 'hidep'], ['Time', 'right']], [
   [name('Survey, Dudu', 'Mangal Ram, 7.5 HP pump<span class="homes-phone">Tomorrow</span>', 'projects'), 'Tomorrow', '10:00 to 11:30'],
   [name('Handover, Phulera', 'Sharda D., 5 HP pump<span class="homes-phone">Tomorrow</span>', 'projects'), 'Tomorrow', '15:00 to 16:00'],
   [name('Installation, Renwal', 'Girdhari Lal, 5 HP pump<span class="homes-phone">Saturday 26-12-2026</span>', 'projects'), 'Saturday 26-12-2026', '10:00 to 14:00']]), { to: ['All your projects', 'projects'] })],
 [block('Your attendance', facts([['Days at work this month', '18'], ['Leave taken', '1'], ['Waits for HR', '21-12-2026']]) + '<p class="muted homes-under">You did not check out on 21-12-2026. HR has your correction.</p>', { to: ['My work', 'mywork'] }),
  block('Your claims', facts([['Approved, to be paid', '₹860'], ['Waits for approval', '₹420']]), { to: ['My work', 'mywork'] })]));

/* Accounts: what stops goods or money first, then who owes, then the month end. */
HOME.A = () => wrap(head({ title: 'Money to settle today', sub: DAY }),
 line([['E-way bills', [[10.2, 1.2, 'Bagru has none', 'late']]], ['Reminders', [[10, 1, '4 sent', 'done']]], ['Tally', [[9, 2.2, 'Records in until 11:10', 'done']]]]),
 cols([
  block('Needs you', todo([
   w('truck', 'Goods for Bagru cannot leave yet', 'Packed at 10:10 for SO-1172, ₹6,12,500. The e-way bill number is missing.', 'Add number', 'dispatch', { late: 1, p: 1, label: 'Add number of the e-way bill for Bagru' }),
   w('link-2', '4 payments in Tally have no order', '₹1,62,000 in all. The oldest came on Monday.', 'Match', 'tally', { label: 'Match the 4 payments' }),
   w('triangle-alert', 'Tally dropped 38 entries at once', 'Nothing changed here yet. Look in Tally, then say if it is right.', 'Check', 'tally', { label: 'Check the 38 entries' }),
   w('wallet', '3 expense claims to check', '₹7,420 in all. The oldest, from Vikram, has waited 3 days.', 'Check', 'claims', { label: 'Check the 3 claims' }),
   w('wallet', '2 approved claims to pay', '₹2,960 in all, for Suresh and Pooja.', 'Pay', 'claims', { label: 'Pay the 2 claims' })])),
  block('Who to ask first', table([['Customer'], ['Late by', 'right hidep'], ['Last reminder', 'right hidep'], ['Past due', 'right']], [
   [name('Jai Bhawani Pumps, Dausa', 'SO-1093, due on 13-10-2026', 'due'), '71 days', '20-10-2026', '₹60,000'],
   [name('Choudhary Krishi Farm, Phulera', 'SO-1131, due on 11-11-2026', 'due'), '42 days', '18-11-2026', '₹1,10,000'],
   [name('Ramesh Choudhary, Phagi', 'SO-1179, due on 18-12-2026', 'due'), '5 days', '21-12-2026', '₹1,15,500']]), { to: ['All 7 customers', 'due'] })],
 [block('Money to come in', fig('Past due', '₹4,10,000', 'from 7 customers') + bars([['1 to 30 days', 240, '₹2,40,000'], ['31 to 60 days', 110, '₹1,10,000'], ['Over 60 days', 60, '₹60,000']], 'homes-money'), { to: ['Payments due', 'due'] }),
  block('Dealers over their limit', table([['Dealer'], ['Owes', 'right']], [
   [name('Kothari Traders', 'Limit ₹2,00,000', 'credit'), '₹2,15,000'],
   [name('Laxmi Agencies', 'Limit ₹1,50,000', 'credit'), '₹1,58,000']]), { to: ['Dealer credit', 'credit'] }),
  block('Month end, in 8 days', todo([
   w('scale', 'Stock value against Tally', 'Can start on 01-01-2027.', '', ''),
   w('file-spreadsheet', 'Salary sheet', 'Comes from HR after incentives close.', '', '')]))]));

/* HR: the day's people on the line, then each person who waits for an answer. */
HOME.H = () => wrap(head({ title: '6 people wait for your answer', sub: DAY + ', 59 people in four companies' }),
 line([['At work', [[9, 2.4, '52 checked in', 'done']]], ['Not in yet', [[9.5, 1.9, '3 people', 'late']]], ['On leave', [[9, 10, '4 people', 'done']]]]),
 cols([
  block('Waits for you', todo([
   w('calendar-days', 'Aman asked for 2 days of leave', '28-12-2026 to 29-12-2026. He has 6 days left, and nobody else in his team is away.', 'Decide', 'leave', { p: 1, label: 'Decide the leave of Aman' }),
   w('calendar-days', 'Farida asked for 1 day of leave', '31-12-2026. Two others in Accounts are away that day.', 'Decide', 'leave', { label: 'Decide the leave of Farida' }),
   w('calendar-days', 'Lokesh asked for 5 days of leave', '04-01-2027 to 08-01-2027. He has 3 days left.', 'Decide', 'leave', { label: 'Decide the leave of Lokesh' }),
   w('calendar-check', '2 people ask to correct a day', 'Suresh did not check out on 21-12-2026. Meena was at a camp on 22-12-2026.', 'Open', 'attendance', { label: 'Open the 2 corrections' }),
   w('map-pin', 'Mukesh checked in away from the office', '2.3 km from the Sikar office, today at 09:12.', 'Check', 'attendance', { label: 'Check where Mukesh checked in' })])),
  block('Not in yet', table([['Person'], ['Company', 'hidep'], ['Shift began', 'right']], [
   [name('Rakesh', 'Store, no leave asked for', 'attendance'), 'Shakti Motor Pumps', '09:00'],
   [name('Tara', 'Tele-caller, no leave asked for', 'attendance'), 'Agro Solar Hub', '09:30'],
   [name('Yusuf', 'Field Engineer, no leave asked for', 'attendance'), 'RCREF', '09:30']]), { to: ['The whole day', 'attendance'] })],
 [block('Month end, in 8 days', todo([
   w('calendar-check', 'Attendance', '5 of the 6 answers belong to December.', '', ''),
   w('star', 'Incentives', 'November is closed. December can close on 01-01-2027.', '', ''),
   w('file-spreadsheet', 'Salary sheet', 'Made after incentives close.', '', '')]), { to: ['Salary sheets', 'salary'] })]));

const WHY = {
 G: 'What is past its limit comes first, from sales, stock and projects in one list, so the page can no longer say that nothing waits above a figure that does. The comparison with last week is new.',
 T: 'The page opens on the callers with late calls, not on a ranking, and each caller has a line of the day. The callbacks of a whole team, hour by hour, are new; the choice of period no longer looks like an action.',
 L: 'A Lead Converter gets a home of their own: the next customers in the order Converting works them, not a count of calls. An order held for credit takes its place in this list too.',
 S: 'The Store Manager’s home was only a copy of the menu. It now starts with the person at the counter, then the goods that go out and come in today.',
 I: 'Seventeen figures become the six things that need a hand, and a figure that is zero is left out. The four dispatches to pick are on the page, oldest first.',
 P: 'The Project Manager’s home was only a copy of the menu. It now shows each engineer’s day, where a clash is two visits on one line, and then what is stuck and who can free it.',
 F: 'An engineer mostly works in the field app, so this page is short: the job of this hour, what it needs, and the next visits.',
 A: 'Accounts saw dealer credit alone. The page now starts with what stops goods or money, then says who to ask first, with claims and Tally work beside it.',
 H: 'HR’s home was only a copy of the menu. Each person who waits for an answer is now a line with what is needed to decide it, and the month end is in sight.' };
/* Choosing another role in the bar leaves these pages for Home, which draws that role's own. */
const own = (r, html) => role => role === r ? html() : (setTimeout(() => { location.hash = 'home'; }), PAGES.home.html(role));
for (const [r, why] of Object.entries(WHY)) page('home' + r.toLowerCase(), { title: 'Home: ' + ROLES[r], group: '3', nav: 'home', role: r, why, html: own(r, HOME[r]) });

page('homequiet', { title: 'Home: when little waits', group: '3', nav: 'home', role: 'L', why: 'When nothing waits, the page says so in one sentence, says what comes next and offers one button. A part with nothing in it is left out, except a target nobody has set, which says who sets it.', html: own('L', () => wrap(head({ title: 'Nobody waits for you right now', sub: DAY }),
 line([['Callbacks', [[10, 1.1, 'Lalita D.', 'done'], [15.5, 1.1, 'Bhanwar S.']]]]),
 cols([`<div class="homes-empty"><h2>Your next callback is at 15:30</h2><p>Bhanwar S. of Phulera asked about the price of a 5 HP pump. Until then, 12 of your quotes have no answer yet.</p>${btn('See the 12 quotes', { k: 'p', to: 'quotes' })}</div>`],
 [block('Your target this month', '<p class="muted">Kavita, your team lead, has not set one for December yet.</p>')]))) });

page('homepartly', { title: 'Home: a part still loading, a part not read', group: '3', nav: 'home', role: 'A', why: 'Each part of Home arrives on its own, so a slow or failed one never holds back or hides the others. The failed part says what to do in its own place, with Try again beside it.', html: own('A', () => wrap(head({ title: 'Money to settle today', sub: DAY }),
 line([['E-way bills', [[10.2, 1.2, 'Bagru has none', 'late']]], ['Reminders', [[10, 1, '4 sent', 'done']]], ['Tally', [[9, 2.2, 'Records in until 11:10', 'done']]]]),
 cols([
  block('Needs you', todo([
   w('truck', 'Goods for Bagru cannot leave yet', 'Packed at 10:10 for SO-1172, ₹6,12,500. The e-way bill number is missing.', 'Add number', 'dispatch', { late: 1, p: 1, label: 'Add number of the e-way bill for Bagru' }),
   w('wallet', '3 expense claims to check', '₹7,420 in all. The oldest, from Vikram, has waited 3 days.', 'Check', 'claims', { label: 'Check the 3 claims' })])),
  block('Tally work', `<div class="homes-failed" role="status">${i('circle-alert')}<p><span class="strong">We couldn’t load the Tally work.</span><br><span class="muted">Everything else on this page is up to date.</span></p>${btn('Try again', { k: 'sm', i: 'refresh-cw' })}</div>`),
  block('Who to ask first', `<div role="status"><span class="homes-hidden">Loading who to ask first</span>${[62, 48, 55].map(n => `<div class="homes-wait" aria-hidden="true"><div><div class="sk" style="width:${n}%"></div><div class="sk" style="width:${n - 18}%"></div></div><div class="sk" style="width:72px"></div></div>`).join('')}</div>`)],
 [block('Money to come in', fig('Past due', '₹4,10,000', 'from 7 customers') + bars([['1 to 30 days', 240, '₹2,40,000'], ['31 to 60 days', 110, '₹1,10,000'], ['Over 60 days', 60, '₹60,000']], 'homes-money'), { to: ['Payments due', 'due'] })]))) });
})();
