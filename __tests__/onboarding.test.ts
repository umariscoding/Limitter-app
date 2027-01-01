import { formatMinutes, isNewAccount, suggestLimits, timestampToMs } from '../src/utils/onboarding';

const app = (packageName: string, appName: string, isGame = false) => ({ packageName, appName, isGame });
const phone = [
  app('com.whatsapp', 'WhatsApp'),
  app('com.instagram.android', 'Instagram'),
  app('com.google.android.youtube', 'YouTube'),
  app('com.zhiliaoapp.musically', 'TikTok'),
  app('com.king.candy', 'Candy', true),
];
const free = { customTimers: false, maxLimits: 3 };
const names = (l: { appName: string }[]) => l.map(x => x.appName);

test('every goal gets an app before any goal gets a second one', () => {
  expect(names(suggestLimits(['social', 'video', 'games'], phone, free))).toEqual(['Instagram', 'YouTube', 'Candy']);
});

test('an app that fits two goals is suggested once, and only installed apps are suggested', () => {
  expect(names(suggestLimits(['social', 'focus'], phone, free))).toEqual(['Instagram', 'TikTok', 'YouTube']);
  expect(names(suggestLimits(['games'], phone, free))).toEqual(['Candy']);
  expect(suggestLimits(['games'], [app('com.whatsapp', 'WhatsApp')], free)).toEqual([]);
});

test('no goal picked still gives a start; messaging is never suggested', () => {
  const result = names(suggestLimits([], phone, free));
  expect(result).toHaveLength(3);
  expect(result).not.toContain('WhatsApp');
});

test('times follow the plan, two are ticked, and the plan maximum is respected', () => {
  expect(suggestLimits(['video'], phone, free).map(l => l.minutes)).toEqual([60, 60]);
  expect(suggestLimits(['video'], phone, { customTimers: true, maxLimits: Infinity }).map(l => l.minutes)).toEqual([45, 30]);
  expect(suggestLimits([], phone, free).map(l => l.selected)).toEqual([true, true, false]);
  expect(suggestLimits([], phone, { ...free, maxLimits: 1 })).toHaveLength(1);
  expect(suggestLimits([], phone, { ...free, maxLimits: 0 })).toEqual([]);
});

test('small helpers', () => {
  expect([30, 60, 90].map(formatMinutes)).toEqual(['30m', '1h', '1h 30m']);
  const now = Date.now();
  expect(isNewAccount(now - 60_000, now)).toBe(true);
  expect(isNewAccount(now - 8 * 86_400_000, now)).toBe(false);
  expect(isNewAccount(null, now)).toBe(false);
  expect(timestampToMs({ _seconds: 5, _nanoseconds: 1 })).toBe(5000);
  expect(timestampToMs(undefined)).toBeNull();
});
