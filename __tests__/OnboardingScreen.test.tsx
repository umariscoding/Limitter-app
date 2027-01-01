import React from 'react';
import renderer, { act } from 'react-test-renderer';

const mockCreate = jest.fn();
const mockPermissions = jest.fn();
const mockTimer = jest.fn();
const mockAlert = jest.fn();
const mockLog = jest.fn();
let mockPlan: any;
let mockGoBack: () => boolean;

// Plain stand-ins: the project's Babel preset (0.84) breaks React Native 0.83's own mocks.
jest.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator', ScrollView: 'ScrollView', StatusBar: 'StatusBar',
  Text: 'Text', TouchableOpacity: 'TouchableOpacity', View: 'View',
  StyleSheet: { create: (x: any) => x },
  Platform: { OS: 'android', select: (o: any) => o.android ?? o.default },
  BackHandler: { addEventListener: (_e: string, fn: () => boolean) => { mockGoBack = fn; return { remove: () => {} }; } },
}));

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('lucide-react-native', () => ({ Check: () => null }));
jest.mock('../src/components/AppIcon', () => () => null);
jest.mock('../src/components/TimerDial', () => ({ children }: any) => children);
jest.mock('../src/components/CreateLimitModal', () => 'CreateLimitModal');
jest.mock('../src/components/AppAlert', () => ({ showAlert: (...a: any[]) => mockAlert(...a) }));
jest.mock('../src/services/analyticsService', () => ({ logAnalyticsEvent: (...a: any[]) => mockLog(...a) }));
jest.mock('../src/services/appBlockerService', () => ({ startAppUsageTimer: (...a: any[]) => mockTimer(...a) }));
jest.mock('../src/services/appListService', () => ({
  preloadInstalledApps: async () => [
    { packageName: 'com.instagram.android', appName: 'Instagram' },
    { packageName: 'com.google.android.youtube', appName: 'YouTube' },
    { packageName: 'com.facebook.katana', appName: 'Facebook' },
  ],
}));
jest.mock('../src/services/permissionsService', () => ({
  requestRequiredPermissions: () => mockPermissions(),
  skipPermissionsOnNextHome: jest.fn(),
}));
jest.mock('../src/services/planGuardService', () => ({ getPlanLimits: async () => mockPlan, invalidatePlanCache: jest.fn() }));
jest.mock('../src/services/policyService', () => ({ createPolicyAPI: (...a: any[]) => mockCreate(...a) }));

import OnboardingScreen from '../src/screens/OnboardingScreen';

let tree: renderer.ReactTestRenderer;
let onFinish: jest.Mock;

const texts = () => tree.root.findAllByType('Text' as any).map(t => [t.props.children].flat(9).filter(c => typeof c === 'string').join(''));
const sees = (label: string) => texts().some(t => t.includes(label));
async function tap(label: string) {
  let node: any = tree.root.findAllByType('Text' as any).find(t => t.props.children === label);
  if (!node) throw new Error(`"${label}" is not on screen: ${texts().join(' | ')}`);
  while (node && !node.props.onPress) node = node.parent;
  await act(async () => { await node.props.onPress(); });
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockPlan = { customTimers: false, maxPolicies: 3, policiesRemaining: 3 };
  mockCreate.mockResolvedValue({});
  mockPermissions.mockResolvedValue({});
  mockTimer.mockResolvedValue({ success: true });
  onFinish = jest.fn();
  await act(async () => { tree = renderer.create(<OnboardingScreen onFinish={onFinish} />); });
});
afterEach(async () => { await act(async () => tree.unmount()); });

test('free plan: goals, suggestions, permissions, then the congratulations screen', async () => {
  await tap('Social media');
  await tap('Videos and streaming');
  await tap('See my suggestions');
  expect(sees('Instagram')).toBe(true);
  expect(sees('1h a day')).toBe(true);
  await tap('YouTube'); // untick
  await tap('Set 1 limit');
  expect(mockPermissions).toHaveBeenCalledTimes(1);
  expect(mockPermissions.mock.invocationCallOrder[0]).toBeLessThan(mockCreate.mock.invocationCallOrder[0]);
  expect(mockCreate).toHaveBeenCalledTimes(1);
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ targetKey: 'com.instagram.android', dailyLimitMinutes: 60 }));
  expect(mockTimer).toHaveBeenCalledWith('com.instagram.android', 'Instagram', 3600);
  expect(sees('Congratulations, your first limit is set')).toBe(true);
  await tap('Go to Home');
  expect(onFinish).toHaveBeenCalledTimes(1);
});

test('skip leaves without creating anything or asking for permissions', async () => {
  await tap('Skip for now');
  expect(onFinish).toHaveBeenCalled();
  expect(mockCreate).not.toHaveBeenCalled();
  expect(mockPermissions).not.toHaveBeenCalled();
});

test('unticking everything hides the set button', async () => {
  await tap('See my suggestions');
  await tap('Instagram');
  await tap('YouTube');
  expect(sees('Set ')).toBe(false);
  expect(sees("No thanks, I'll do it later")).toBe(true);
});

test('a plan with custom times can change the time', async () => {
  mockPlan = { customTimers: true, maxPolicies: -1, policiesRemaining: -1 };
  await tap('Social media');
  await tap('See my suggestions');
  await tap('30m');
  await tap('1h 30m');
  await tap('Save time');
  await tap('Set 2 limits');
  expect(mockCreate.mock.calls.map(c => c[0].dailyLimitMinutes)).toEqual([90, 30]);
});

test('the free maximum cannot be passed', async () => {
  mockPlan = { customTimers: false, maxPolicies: 2, policiesRemaining: 2 };
  await tap('See my suggestions');
  await tap('Choose a different app');
  expect(mockAlert).toHaveBeenCalledWith('That is all your plan includes', expect.any(String));
  expect(tree.root.findByType('CreateLimitModal' as any).props.visible).toBe(false);
});

test('an app chosen by hand joins the list with the fixed time', async () => {
  await tap('See my suggestions');
  await tap('Choose a different app');
  const picker = tree.root.findByType('CreateLimitModal' as any);
  expect(picker.props.visible).toBe(true);
  await act(async () => {
    picker.props.onClose();
    picker.props.onSubmit({ selectedInstalledApp: { packageName: 'com.x', appName: 'Chess' } });
  });
  await tap('Set 3 limits');
  expect(mockCreate.mock.calls.map(c => c[0].targetKey)).toContain('com.x');
});

test('when saving fails the user stays on the list and can try again', async () => {
  mockCreate.mockRejectedValue(new Error('Network Error'));
  await tap('See my suggestions');
  await tap('Set 2 limits');
  expect(mockAlert).toHaveBeenCalledWith("Couldn't set your limits", 'Network Error');
  mockCreate.mockRejectedValue(new Error('A policy for this target already exists'));
  await tap('Set 2 limits');
  expect(sees('Congratulations, your first limits are set')).toBe(true);
});

test('the back button goes one step back, and leaves the app only from the first step', async () => {
  await tap('Games');
  await tap('See my suggestions');
  expect(sees('Choose your first app')).toBe(true); // no games on this phone
  await act(async () => { expect(mockGoBack()).toBe(true); });
  expect(sees('What would you like to cut down on?')).toBe(true);
  expect(mockGoBack()).toBe(false);
});
