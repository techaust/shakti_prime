import { hearHistoryFirst } from './components/screens/history-first';

// Next.js runs this file in the browser once per load, before the app and its router start: the one
// place in the app's own code from which a page can hear Back before the router does. It is no
// inline script, since the sign-in page's HTML has no bytes left for one (js-budget.json).
hearHistoryFirst();
