import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { VoiceSpendSection } from './voice-spend-section';

vi.mock('../../actions/voice', () => ({ setVoiceStop: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const copy = en.agents.voice;

function render({
  stopped,
  canChooseAll = false,
  ...props
}: {
  stopped: boolean;
  atGroup: boolean;
  canStop: boolean;
  canChooseAll?: boolean;
}): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      <VoiceSpendSection
        voice={{
          today: '12.50',
          monthToDate: '1480.00',
          talksToday: 1,
          talksMonthToDate: 37,
          stopped,
        }}
        {...props}
        canChooseAll={canChooseAll}
      />
    </NextIntlClientProvider>,
  );
}

describe('Talk to Shakti on Admin › Agents', () => {
  it('shows what talks cost, and the switch as it stands to an Executive viewing every company', () => {
    const running = render({ stopped: false, atGroup: true, canStop: true });
    expect(running).toContain(
      'Spent today: ₹12.50 in 1 talk. This month so far: ₹1,480.00 in 37 talks.',
    );
    expect(running).not.toContain(copy.acrossCompanies);
    expect(running).toContain(copy.running);
    expect(running).toContain(copy.stop);
    const stopped = render({ stopped: true, atGroup: true, canStop: true });
    expect(stopped).toContain(copy.stopped);
    expect(stopped).toContain(copy.letRun);
  });

  it('gives no switch for one company, nor to anyone else, and says so', () => {
    const oneCompany = render({
      stopped: false,
      atGroup: false,
      canStop: true,
      canChooseAll: true,
    });
    expect(oneCompany).toContain(copy.chooseAll);
    // One company's spend leaves out talks across several, and says so.
    expect(oneCompany).toContain(copy.acrossCompanies);
    expect(oneCompany).not.toContain('<button');
    const manager = render({ stopped: true, atGroup: true, canStop: false });
    expect(manager).toContain(copy.stopped);
    expect(manager).toContain(copy.readOnly);
    expect(manager).not.toContain('<button');
  });
});
