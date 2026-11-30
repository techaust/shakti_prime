import { settleOutbox } from '@shakti/db/testing';
import { beforeAll } from 'vitest';

// Before each file: the events earlier files left waiting are marked delivered, as the suite's
// global setup does once. The files' commands write events and most run no publisher, while a
// server action's nudge, a delivery check or a publisher run claims the oldest due events first.
// Left waiting, an earlier file's events would stand ahead of a later test's own, and whichever
// test ran a publisher first would deliver them all inside its own time (a printed document takes
// a second each), so which test failed changed with the order the files ran in.
beforeAll(settleOutbox);
