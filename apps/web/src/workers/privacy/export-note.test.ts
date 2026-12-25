import { describe, expect, it } from 'vitest';
import { privacyExportCopy } from './export-event';

// The note a person reads first in the copy of their records: what is not in it is said, without
// a name (docs/runs/phase7/fu-lead-asker.md, the people's side, P3).
describe('the note of a copy', () => {
  const copy = privacyExportCopy(new Date('2030-03-05T10:00:00.000Z'));
  const none = 'We hold no other records about you.';
  const others =
    'Some enquiries on your phone number were made by somebody else, or we could not tell who made them, so they are not here.';
  const theirName = "You also asked on an enquiry that is in another person's name.";

  it('says that enquiries somebody else made are not in it, and never that there is nothing', () => {
    const said = copy.note({}, { leftOut: false, askedByOthers: true, askedOnOthers: false });
    expect(said).toContain(others);
    expect(said).not.toContain(none);
    expect(said).not.toContain(theirName);
  });

  it('says to the one who asked on another’s enquiry that it is that, and not that others did', () => {
    const said = copy.note({}, { leftOut: true, askedByOthers: false, askedOnOthers: true });
    expect(said).toContain(theirName);
    expect(said).not.toContain(others);
    expect(said).not.toContain(none);
  });

  it('says nothing of the kind when there are none', () => {
    const said = copy.note({}, { leftOut: false, askedByOthers: false, askedOnOthers: false });
    expect(said).toContain(none);
    expect(said).not.toContain(others);
  });
});
