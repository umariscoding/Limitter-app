const mockStore = new Map<string, string>();
const mockAlert = jest.fn();
const mockOpen = jest.fn();
const mockModule: any = { manufacturer: 'Xiaomi', openAutostartSettings: () => mockOpen() };
let mockForeground: ((s: string) => void) | undefined;
let mockGranted: any;

jest.mock('react-native', () => ({
  Platform: { OS: 'android', Version: 33 },
  Linking: { openSettings: jest.fn() },
  AppState: { addEventListener: (_e: string, fn: any) => { mockForeground = fn; return { remove: () => {} }; } },
  PermissionsAndroid: { PERMISSIONS: { POST_NOTIFICATIONS: 'n' }, check: async () => mockGranted.notifications, request: jest.fn() },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (k: string) => mockStore.get(k) ?? null,
  setItem: async (k: string, v: string) => { mockStore.set(k, v); },
}));
jest.mock('../src/components/AppAlert', () => ({ showAlert: (...a: any[]) => mockAlert(...a) }));
jest.mock('../src/config/nativeModules', () => ({ get LimitterModule() { return mockModule; }, warnIfCustomNativeMissing: jest.fn() }));
jest.mock('../src/services/analyticsService', () => ({ logAnalyticsEvent: jest.fn(), logPermissionsCompleted: jest.fn() }));

import { requestRequiredPermissions } from '../src/services/permissionsService';

const answer = (label: string) => mockAlert.mockImplementation((_t, _m, buttons) => buttons.find((b: any) => b.text === label).onPress());

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.clear();
  mockModule.manufacturer = 'Xiaomi';
  mockGranted = { overlay: true, usage: true, batteryOptimized: false, accessibility: false, notifications: true };
  mockModule.checkPermissions = async () => mockGranted;
  mockOpen.mockImplementation(async () => { setTimeout(() => mockForeground?.('active'), 0); });
});

test('a brand that blocks auto start gets the help once, and can open the settings', async () => {
  answer('Open settings');
  await requestRequiredPermissions();
  expect(mockAlert).toHaveBeenCalledTimes(1);
  expect(mockOpen).toHaveBeenCalledTimes(1);
  await requestRequiredPermissions();
  expect(mockAlert).toHaveBeenCalledTimes(1);
});

test('"Not now" opens nothing and is not asked again', async () => {
  answer('Not now');
  await requestRequiredPermissions();
  await requestRequiredPermissions();
  expect(mockAlert).toHaveBeenCalledTimes(1);
  expect(mockOpen).not.toHaveBeenCalled();
});

test('a settings screen that fails to open does not leave the app waiting', async () => {
  answer('Open settings');
  mockOpen.mockRejectedValue(new Error('no screen'));
  await expect(requestRequiredPermissions()).resolves.toMatchObject({ usage: true });
});

test('other brands never see it', async () => {
  for (const brand of ['OnePlus', 'samsung', 'Google', '']) {
    mockModule.manufacturer = brand;
    await requestRequiredPermissions();
  }
  expect(mockAlert).not.toHaveBeenCalled();
});
