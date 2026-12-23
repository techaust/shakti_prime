import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { t } from '../i18n';
import { Bar } from './bar';
import { ShownContext } from '../navigation/shown';
import { DayLine, DayStop } from './day-line';
import { WellPicture } from '../jobs/well-picture';
import { CoveredContext, Overlay } from './overlay';
import {
  ActionRow,
  Actions,
  Band,
  Bones,
  Button,
  Choice,
  ChoiceGroup,
  EmptyState,
  Fact,
  Field,
  Icon,
  Logo,
  More,
  Notice,
  OpenRow,
  Page,
  PasswordField,
  Question,
  StateLabel,
  Tick,
} from './ui';

let mockScale = 1;
let mockWidth = 360;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 800, scale: 2, fontScale: mockScale }),
}));
beforeEach(() => {
  mockScale = 1;
  mockWidth = 360;
});
const nothing = () => undefined;
const words = () => {
  const found: string[] = [];
  const read = (node: unknown) => {
    if (typeof node === 'string') found.push(node);
    else if (Array.isArray(node)) node.forEach(read);
    else if (node !== null && typeof node === 'object')
      read((node as { children: unknown }).children);
  };
  read(screen.toJSON());
  return found;
};

describe('a button', () => {
  it('is named by its word, or by the whole of it when the word is short', async () => {
    const press = jest.fn();
    await render(<Button label="Open" name="Open the delivery to Pushkar" onPress={press} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Open the delivery to Pushkar' }));
    expect(screen.getByText('Open')).toBeTruthy();
    expect(press).toHaveBeenCalledTimes(1);
  });

  it('says it is busy while its work is under way, and takes no second press', async () => {
    const press = jest.fn();
    await render(<Button label="Send" pending onPress={press} />);
    const button = screen.getByRole('button', { name: 'Send' });
    expect(button.props.accessibilityState).toEqual({ busy: true, disabled: true });
    await fireEvent.press(button);
    expect(press).not.toHaveBeenCalled();
  });

  it('pressed too early says what is missing, and acts once it is there', async () => {
    const press = jest.fn();
    const missing = 'Answer the 2 items left first.';
    const app = await render(<Button label="Send" missing={missing} onPress={press} />);
    expect(screen.queryByText(missing)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByText(missing)).toBeTruthy();
    expect(press).not.toHaveBeenCalled();
    await app.rerender(<Button label="Send" onPress={press} />);
    expect(screen.queryByText(missing)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(press).toHaveBeenCalledTimes(1);
  });
});

describe('a box', () => {
  it('is read with its hint, and with what is wrong in its place', async () => {
    const app = await render(
      <Field label="Pipe length" hint="From the pump to the tank" unit="m" />,
    );
    const box = () => screen.getByLabelText('Pipe length');
    expect(box().props.accessibilityHint).toBe('From the pump to the tank');
    expect(screen.getByText('m')).toBeTruthy();
    await app.rerender(
      <Field label="Pipe length" hint="From the pump to the tank" error="Type a length above 0." />,
    );
    expect(box().props.accessibilityHint).toBe('Type a length above 0.');
    expect(screen.queryByText('From the pump to the tank')).toBeNull();
  });

  it('of a password shows what is typed when asked, and hides it again', async () => {
    await render(
      <PasswordField
        label="Password"
        showLabel="Show"
        showName="Show password"
        hideLabel="Hide"
        hideName="Hide password"
      />,
    );
    const hidden = () => screen.getByLabelText('Password').props.secureTextEntry as boolean;
    expect(hidden()).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Show password' }));
    expect(hidden()).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Hide password' }));
    expect(hidden()).toBe(true);
  });
});

describe('rows, facts and states', () => {
  it('are each read whole, in one go', async () => {
    const open = jest.fn();
    const act = jest.fn();
    await render(
      <>
        <OpenRow
          title="Sita Devi, Nasirabad"
          detail="SAMPLE/0002"
          state={{
            words: 'On hold',
            label: (
              <StateLabel tone="warning" icon="waits">
                On hold
              </StateLabel>
            ),
          }}
          onPress={open}
        />
        <ActionRow
          icon="dispatch"
          title="Material is on its way"
          detail="It left the store at 09:40."
          action={{ label: 'Open', name: 'Open the delivery', onPress: act }}
        />
        <Fact label="Project">SAMPLE/0002</Fact>
      </>,
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Sita Devi, Nasirabad, SAMPLE/0002, On hold' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Open the delivery' }));
    expect([open, act].map((f) => f.mock.calls.length)).toEqual([1, 1]);
  });

  it('a band, a message, an empty day and a day being read say so in words', async () => {
    const go = jest.fn();
    await render(
      <>
        <Band tone="you" title="Fill in the checklist" detail="4 items" />
        <Notice>That did not work.</Notice>
        <EmptyState
          title="No visits today"
          detail="Your next one is tomorrow."
          action={{ label: 'Open it', onPress: go }}
        />
        <Bones label="Reading your work." />
        <Logo />
      </>,
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByRole('image', { name: t('app.logo') })).toBeTruthy();
    expect(words()).toEqual(
      expect.arrayContaining(['Fill in the checklist', '4 items', 'Reading your work.']),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Open it' }));
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('a choice and a tick tell a screen reader what holds', async () => {
    await render(
      <>
        <ChoiceGroup label="How should the app look?">
          <Choice label="Light" selected onPress={nothing} />
          <Choice label="Dark" selected={false} onPress={nothing} />
        </ChoiceGroup>
        <Tick label="Higher contrast" checked={false} onPress={nothing} />
      </>,
    );
    const state = (role: 'radio' | 'checkbox', name: string) =>
      screen.getByRole(role, { name }).props.accessibilityState as unknown;
    expect(state('radio', 'Light')).toEqual({ selected: true });
    expect(state('radio', 'Dark')).toEqual({ selected: false });
    expect(state('checkbox', 'Higher contrast')).toEqual({ checked: false });
  });
});

describe('a fact with a long name', () => {
  it('keeps its value on the line: the name gives way, down to two fifths of it', async () => {
    await render(<Fact label="Depth the pump hangs at, from the top of the casing">60</Fact>);
    expect(StyleSheet.flatten(screen.getByText('60').props.style)).toMatchObject({
      maxWidth: '60%',
    });
    const [name, value] = [/^Depth/, '60'].map(
      (text) => screen.getByText(text).props.className as string,
    );
    expect(name?.split(' ')).toContain('shrink');
    expect(value?.split(' ')).toContain('shrink-0');
  });
});

describe('the picture of the well', () => {
  it('has room for its words on a phone 320 wide', async () => {
    await render(<WellPicture />);
    /** The picture's inside at 320 px, a depth's line, gaps and number, and its word in Inter. */
    const [inside, line, longest] = [286, 8 + 4 + 20 + 4, { Outlet: 36, 'While pumping': 84 }];
    const placeOf = (word: string) => {
      const words = screen.getByText(word, { includeHiddenElements: true });
      return StyleSheet.flatten(words.parent?.props.style as StyleProp<ViewStyle>) ?? {};
    };
    const right = placeOf(t('survey.pictureOutlet'));
    const left = placeOf(t('survey.picturePumping'));
    const from = (place: unknown, margin: unknown) =>
      (Number.parseFloat(String(place)) / 100) * inside + Number(margin);
    expect(from(right.left, right.marginLeft) + line + longest.Outlet).toBeLessThan(inside - 4);
    expect(from(left.right, left.marginRight) + line + longest['While pumping']).toBeLessThan(
      inside - 4,
    );
  });
});

describe('a visit on the line of the day', () => {
  it('says its hour once to a screen reader, in its own words', async () => {
    await render(
      <DayLine label="Today's visits">
        <DayStop
          hour="12:00"
          state="next"
          title="Installation, Dudu"
          lines={[]}
          words="12:00, Installation, Dudu"
          hint="Open the job"
          last
          onPress={nothing}
        />
      </DayLine>,
    );
    expect(screen.getByText('12:00').props.importantForAccessibility).toBe('no');
    expect(screen.getByRole('button', { name: '12:00, Installation, Dudu' })).toBeTruthy();
  });
});

describe('a question', () => {
  const question = (props: Partial<Parameters<typeof Question>[0]> = {}) => (
    <Question
      open
      title="Mark this visit done?"
      detail="The office sees it at once."
      confirmLabel="Mark it done"
      keepLabel="Not yet"
      onConfirm={nothing}
      onClose={nothing}
      {...props}
    />
  );

  it('names what happens on its button, and the phone’s Back keeps things as they are', async () => {
    const confirm = jest.fn();
    const close = jest.fn();
    const app = await render(question({ onConfirm: confirm, onClose: close }));
    expect(screen.getByRole('header', { name: 'Mark this visit done?' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Mark it done' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Not yet' }));
    await fireEvent(screen.getByRole('header'), 'requestClose');
    expect([confirm, close].map((f) => f.mock.calls.length)).toEqual([1, 2]);
    // Its act under way: nothing closes it before it has ended.
    await app.rerender(question({ onConfirm: confirm, onClose: close, pending: true }));
    await fireEvent(screen.getByRole('header'), 'requestClose');
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('is put away while the authenticator code is asked over the app, and comes back after', async () => {
    const app = await render(<CoveredContext value>{question()}</CoveredContext>);
    expect(screen.queryByText('Mark this visit done?')).toBeNull();
    await app.rerender(<CoveredContext value={false}>{question()}</CoveredContext>);
    expect(screen.getByText('Mark this visit done?')).toBeTruthy();
  });
});

describe('what lies on top of a screen', () => {
  type Place = 'middle' | 'foot';
  const top = (place: Place, shown = true, onClose: () => void = nothing) => (
    <SafeAreaInsetsContext value={{ top: 24, bottom: 48, left: 0, right: 0 }}>
      <ShownContext value={shown}>
        <Overlay open place={place} label="Mark it done?" onClose={onClose}>
          <Text accessibilityRole="header">Mark it done?</Text>
        </Overlay>
      </ShownContext>
    </SafeAreaInsetsContext>
  );
  /** The room kept free at the foot, by the box that keeps it. */
  const free = () => {
    const found: unknown[] = [];
    const read = (node: unknown) => {
      if (node === null || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach(read);
        return;
      }
      const { props, children } = node as {
        props: { style?: StyleProp<ViewStyle> };
        children: unknown;
      };
      const { paddingBottom } = StyleSheet.flatten(props.style) ?? {};
      if (paddingBottom !== undefined && paddingBottom !== 0) found.push(paddingBottom);
      read(children);
    };
    read(screen.toJSON());
    return found;
  };

  it.each<[Place]>([['middle'], ['foot']])(
    'keeps clear of the phone’s own buttons at the foot, once: %s',
    async (place) => {
      await render(top(place));
      expect(free()).toEqual([48]);
    },
  );

  it('is read from its title: the ground behind it is no button to a screen reader', async () => {
    const close = jest.fn();
    await render(top('middle', true, close));
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    const [ground] = screen.container.queryAll(
      (part) => part.props.importantForAccessibility === 'no',
    );
    if (ground === undefined) throw new Error('the ground is read');
    expect(ground.props.accessible).toBe(false);
    // A finger beside the question still closes it.
    await fireEvent.press(ground);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes when its screen is left, so nothing asked waits out of sight', async () => {
    const close = jest.fn();
    const app = await render(top('middle', true, close));
    expect(close).not.toHaveBeenCalled();
    await app.rerender(top('middle', false, close));
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Mark it done?')).toBeNull();
  });
});

describe('what else a page can do', () => {
  it('is behind one button, the serious one last, and closes before it acts', async () => {
    const remove = jest.fn();
    await render(
      <More
        title="More for this job"
        items={[
          {
            key: 'remove',
            label: 'Clear the answers',
            icon: 'needsYou',
            serious: true,
            onPress: remove,
          },
          { key: 'photo', label: 'Take a photo', icon: 'photo', onPress: nothing },
        ]}
      />,
    );
    expect(screen.queryByText('Take a photo')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'More for this job' }));
    const names = words();
    expect(names.indexOf('Take a photo')).toBeLessThan(names.indexOf('Clear the answers'));
    await fireEvent.press(screen.getByRole('button', { name: 'Clear the answers' }));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Take a photo')).toBeNull();
  });

  it('has no button when there is nothing', async () => {
    await render(<More title="More" items={[]} />);
    expect(screen.toJSON()).toBeNull();
  });
});

describe('the bar', () => {
  it.each([
    [360, 1.25],
    [320, 1],
  ])('on a phone %s wide its words grow %s times at most', async (width, times) => {
    mockScale = 2;
    mockWidth = width;
    const item = { key: 'a', label: 'To check', icon: 'needsYou', selected: false } as const;
    await render(<Bar below={0} items={[{ ...item, onPress: nothing }]} />);
    expect(screen.getByText('To check').props.maxFontSizeMultiplier).toBe(times);
  });

  it('marks where the person is, and says how many wait in words', async () => {
    const go = jest.fn();
    await render(
      <Bar
        below={24}
        items={[
          { key: 'a', label: 'Today', icon: 'today', selected: true, onPress: nothing },
          {
            key: 'b',
            label: 'To check',
            icon: 'needsYou',
            selected: false,
            onPress: go,
            count: { shown: 2, words: '2 waiting' },
          },
        ]}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Today' }).props.accessibilityState).toEqual({
      selected: true,
    });
    await fireEvent.press(screen.getByRole('tab', { name: 'To check, 2 waiting' }));
    expect(go).toHaveBeenCalledTimes(1);
  });
});

describe('the phone’s own text size', () => {
  const page = () => (
    <Page
      title="Today"
      actions={
        <Actions
          main={<Button label="Directions" onPress={nothing} />}
          other={<Button label="Open the job" onPress={nothing} />}
        />
      }
    >
      <Text>The day</Text>
      <Icon name="today" color="text" />
    </Page>
  );
  const order = () => words().filter((w) => w !== 'Today');

  it('at its usual size: the main button at the foot, under the thumb on the right', async () => {
    await render(page());
    expect(order()).toEqual(['The day', 'Open the job', 'Directions']);
  });

  it('makes the buttons of the foot as high as each other when one takes two lines', async () => {
    const fills = (name: string) =>
      (screen.getByRole('button', { name }).props.className as string).split(' ').includes('grow');
    const app = await render(page());
    expect([fills('Directions'), fills('Open the job')]).toEqual([true, true]);
    // Anywhere else a button is as wide as its words ask.
    await app.rerender(<Button label="Send" onPress={nothing} />);
    expect(fills('Send')).toBe(false);
  });

  it('from 1.3 times: the buttons one above the other at the foot, the main one first', async () => {
    mockScale = 1.3;
    await render(page());
    expect(order()).toEqual(['The day', 'Directions', 'Open the job']);
  });

  it('at twice: the buttons with the page, so that the foot takes no room from it', async () => {
    mockScale = 2;
    await render(page());
    expect(order()).toEqual(['Directions', 'Open the job', 'The day']);
  });

  it.each([
    [1, 18],
    [1.3, 23],
    [2, 27],
  ])('at %s times, an icon of 18 is %s wide', async (scale, side) => {
    mockScale = scale;
    await render(<Icon name="today" color="text" />);
    const icon = screen.toJSON() as unknown as { props: { style: object } };
    expect(StyleSheet.flatten(icon.props.style)).toMatchObject({ width: side, height: side });
  });
});

describe('a choice with a number', () => {
  it('is drawn in one piece, cut before its last part in very large text, and read as written', async () => {
    const number = 'SMP/PRJ/2026-27/0142';
    const marks = (text: string) => text.replaceAll('\u2060', '+').replaceAll('\u200B', '|');
    for (const [scale, drawn] of [
      [1, 'SMP/+PRJ/+2026-+27/+0142'],
      [2, 'SMP/+PRJ/+2026-+27/|0142'],
    ] as const) {
      mockScale = scale;
      const app = await render(
        <Choice label="Mahendra Singh" number={number} selected={false} onPress={nothing} />,
      );
      expect(screen.getByRole('radio', { name: `Mahendra Singh, ${number}` })).toBeTruthy();
      expect(words().map(marks)).toContain(drawn);
      await app.unmount();
    }
  });
});

describe('a stop of the day that opens nothing', () => {
  it('is read, and is no button', async () => {
    await render(
      <DayStop
        hour="09:12"
        state="done"
        title="In at Bagru"
        lines={[]}
        words="09:12, In at Bagru"
        last
      />,
    );
    expect(screen.getByLabelText('09:12, In at Bagru')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
