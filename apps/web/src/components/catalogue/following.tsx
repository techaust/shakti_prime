'use client';

import { Input, Select } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { useState, type ComponentProps } from 'react';

/*
 * The boxes of a form that saves a whole record. Each shows what stands (`useAsRead()`) until a
 * person changes it, so that after a colleague's change a save puts back nothing they did not see.
 * What was typed stays.
 */

interface Stands<T> {
  stands: T;
}

export function FollowingInput({
  stands,
  ...props
}: Stands<string> & ComponentProps<typeof Input>) {
  const [typed, setTyped] = useState<string>();
  return (
    <Input
      {...props}
      value={typed ?? stands}
      onChange={(e) => {
        setTyped(e.currentTarget.value);
        props.onChange?.(e);
      }}
    />
  );
}

export function FollowingSelect({
  stands,
  ...props
}: Stands<string> & ComponentProps<typeof Select>) {
  const [chosen, setChosen] = useState<string>();
  return (
    <Select
      {...props}
      value={chosen ?? stands}
      onChange={(e) => {
        setChosen(e.currentTarget.value);
      }}
    />
  );
}

export function FollowingCheck({
  stands,
  ...props
}: Stands<boolean> & ComponentProps<typeof CheckField>) {
  const [set, setSet] = useState<boolean>();
  return (
    <CheckField
      {...props}
      checked={set ?? stands}
      onChange={(e) => {
        setSet(e.currentTarget.checked);
      }}
    />
  );
}
