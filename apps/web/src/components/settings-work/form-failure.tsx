'use client';

import { useEffect, useRef } from 'react';
import { FailureMessage } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';
import { useChangedWords, type ChangedSetting } from './changed-words';

/**
 * Why a form was not saved, at the top of the form and brought into sight: Save stands in the
 * header, which is in sight wherever the person is on a long form. Where somebody else changed the
 * setting since the form was opened (`setting`), it says who changed what; what was typed stays.
 */
export function FormFailure({
  failure,
  setting,
  fieldName,
}: {
  failure: CommandFailure | undefined;
  setting?: ChangedSetting;
  fieldName?: (field: string) => string;
}) {
  const place = useRef<HTMLDivElement>(null);
  const changedWords = useChangedWords(fieldName);
  const attempt = failure?.attempt;
  useEffect(() => {
    if (attempt !== undefined) place.current?.scrollIntoView({ block: 'nearest' });
  }, [attempt]);
  const said =
    failure?.changed === undefined || setting === undefined
      ? failure
      : { ...failure, sentence: changedWords(failure.changed, setting) };
  return (
    <div ref={place} className="scroll-mt-2 empty:hidden">
      <FailureMessage failure={said} />
    </div>
  );
}
