import { createContext } from 'react';

/**
 * Whether the screen shows. The router keeps a screen when another is opened over it, as an alert
 * of another job does, so what lies on top of a screen and what it read are its own to put right.
 */
export const ShownContext = createContext(true);
