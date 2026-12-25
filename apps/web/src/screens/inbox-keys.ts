// The keys of the Agent Inbox. Pure functions; browser code.

/** What a key press does on the inbox list, or undefined for a key it leaves alone. */
export type InboxKeyAction =
  'next' | 'previous' | 'approve' | 'edit' | 'reject' | 'open' | 'dismiss';

export function inboxKeyAction(event: {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}): InboxKeyAction | undefined {
  if (event.altKey || event.ctrlKey || event.metaKey) return undefined;
  switch (event.key) {
    case 'j':
    case 'J':
    case 'ArrowDown':
      return 'next';
    case 'k':
    case 'K':
    case 'ArrowUp':
      return 'previous';
    case 'a':
    case 'A':
      return 'approve';
    case 'e':
    case 'E':
      return 'edit';
    case 'r':
    case 'R':
      return 'reject';
    case 'o':
    case 'O':
      return 'open';
    case 'd':
    case 'D':
      return 'dismiss';
    default:
      return undefined;
  }
}
