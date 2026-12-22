/* The way in for the owner: what to look at, and what to decide. Written by the lead. */
(() => {
const tour = [
  ['The day', 'Home for each of the eleven roles', 'home', 'Change the role at the top. Each person opens on their own day, then on what waits for them.'],
  ['The menu', 'At most 14 entries, from 74', 'orders', 'Open an area at the left. The screens a role uses daily stay on top.'],
  ['Finding things', 'Lists that open on what needs a person', 'leads', 'Then a record: it says what it waits for, and who moves it on.'],
  ['Selling', 'A quote made in one page', 'quote-new', 'Calling and Converting are one way of working, with two queues.'],
  ['Delivering', 'The visit schedule', 'schedule', 'With one queue for papers and approvals, and each dispatch saying why it waits.'],
  ['Money', 'Payments due, and a claim beside its receipts', 'due', 'My work holds a person’s own leave, attendance and claims.'],
  ['The assistants', 'The Agent Inbox', 'inbox', 'The customer’s own words stand above the reply that is suggested.'],
  ['Settings', 'One place, in groups', 'set-all', 'The 21 set-up entries leave the menu.'],
  ['Customers see', 'The quotation, and the way in', 'paper-quote', 'The landing page, sign-in, the challan, the labels and the emails are in the list too.'],
  ['In the field', 'The app on a phone', 'field-today', 'A job opens on its next work, and the main button does it.'],
  ['The system', 'Colours, type and parts', 'system', 'What stays, what changes, and why.'],
];
const ask = [
  ['The direction as a whole', 'The short menu, one place for the buttons, records that say what they wait for, the day on Home.', 'Yes. Everything else is built from it.'],
  ['The names of the assistants', 'Lead sorting, WhatsApp replies, Call notes, Draft quotes, Project follow-up, Morning briefing, in place of Triage, Concierge, Co-pilot and the rest.', 'Yes. A new person understands them on the first day.'],
  ['Stopping every assistant', 'One press in sight on their page, or under More with the other rare actions.', 'In sight. It is the emergency stop.'],
  ['A customer who cannot draw a signature', 'May accept a handover with a tick and their name, with the photo and the place kept.', 'Yes, if your electricity company and lenders accept it. Ask them first.'],
  ['Comparing vendors’ rates', 'On each item’s page, with a button to order. The table over a whole category goes.', 'Yes, unless somebody uses that table to buy.'],
  ['The name of the price list for farmers', 'The product says Retail. The drawing says Farmer.', 'Farmer, since that is what your staff say. Tell us if they do not.'],
  ['A code to scan on the proforma', 'The customer pays the exact sum by UPI from the paper.', 'Yes. It needs each company’s UPI ID from the group.'],
];
page('start', { title: 'Start here', group: '0', nav: 'none', bare: true, why: '', html: () => `<main class="panel-main start-page" style="border:0;border-radius:0;min-height:100%"><div style="max-width:980px;margin:0 auto">
${head({ title: 'How Shakti Prime will look and work', sub: 'A drawing you can click through. Nothing of it is built yet: it waits for your yes. The names, orders and figures are invented.' })}
<div class="next">${i('eye')}<div><b>Look at it as each person will</b><p>Change the Role at the top to see another person’s menu and pages. Phone and Dark show the other looks.</p></div></div>
${block('A walk through it, about 15 minutes', `<table class="cards"><thead><tr><th>Part</th><th>Open</th><th>What to look for</th></tr></thead><tbody>${tour.map(([a, b, id, c]) => `<tr><td class="hidep">${a}</td><td><a class="strong" href="#${id}" style="color:var(--accent-text)">${b}</a></td><td class="wide muted">${c}</td></tr>`).join('')}</tbody></table>`)}
${block('What we need you to decide', `<table class="cards"><thead><tr><th>Question</th><th>Our advice</th></tr></thead><tbody>${ask.map(([a, b, c], n) => `<tr><td class="wide"><span class="strong">${n + 1}. ${a}</span><span class="two">${b}</span></td><td class="wide" style="max-width:300px">${c}</td></tr>`).join('')}</tbody></table>`)}
${block('What is new, not only redrawn', `<p style="max-width:72ch;line-height:22px">Most pages show what the product already does. These things it does not do yet, and they are built with the pages if you say yes to the direction: the day line on Home, a page of its own for each lead, search over customers, projects, vendors and purchase orders, last month beside this month in reports, Undo for ten seconds after a decision in the Agent Inbox, visits for home rooftop projects, and the electricity company’s answers with their day.</p>`)}
</div></main>` });
})();
