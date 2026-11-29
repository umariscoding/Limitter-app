import { NativeEventEmitter } from 'react-native';
import { TimerEventModule, warnIfCustomNativeMissing } from '../config/nativeModules';
import { realtimeDB } from '../config/firebase';
import { ref, onValue } from 'firebase/database';

export type TimerTickEvent = {
  package: string;
  appName: string;
  remaining: number;
  isBlocked: boolean;
  status?: 'waiting' | 'active' | 'blocked';
  blockedAt?: number;
};

export type TimerBlockedEvent = {
  package: string;
  appName: string;
  blockedAt?: number;
};

export type TimerSessionEndEvent = {
  package: string;
  appName: string;
  sessionSeconds: number;
};

const tickListeners = new Set<(event: TimerTickEvent) => void>();
const blockedListeners = new Set<(event: TimerBlockedEvent) => void>();
const sessionEndListeners = new Set<(event: TimerSessionEndEvent) => void>();

let eventEmitter: NativeEventEmitter | null = null;
let tickSubscription: { remove: () => void } | null = null;
let blockedSubscription: { remove: () => void } | null = null;
let sessionEndSubscription: { remove: () => void } | null = null;
let isStarted = false;

// Listener errors must never propagate into the native event emitter callback
// (an uncaught throw there is fatal in release builds).
const handleTick = (event: TimerTickEvent) => {
  Array.from(tickListeners).forEach(listener => {
    try { listener(event); } catch (err) { console.warn('[timerRealtime] tick listener failed:', err); }
  });
};

const handleBlocked = (event: TimerBlockedEvent) => {
  Array.from(blockedListeners).forEach(listener => {
    try { listener(event); } catch (err) { console.warn('[timerRealtime] blocked listener failed:', err); }
  });
};

const handleSessionEnd = (event: TimerSessionEndEvent) => {
  Array.from(sessionEndListeners).forEach(listener => {
    try { listener(event); } catch (err) { console.warn('[timerRealtime] session-end listener failed:', err); }
  });
};

export const startTimerRealtimeTracking = () => {
  if (isStarted) return;
  if (!TimerEventModule) {
    warnIfCustomNativeMissing();
    return;
  }

  eventEmitter = new NativeEventEmitter(TimerEventModule);
  try {
    TimerEventModule.startListening?.();
  } catch (err) {
    console.warn('[timerRealtime] startListening failed:', err);
  }

  tickSubscription = eventEmitter.addListener('TIMER_TICK', (event: TimerTickEvent) => {
    handleTick(event);
  });

  blockedSubscription = eventEmitter.addListener('TIMER_BLOCKED', (event: TimerBlockedEvent) => {
    handleBlocked(event);
  });

  sessionEndSubscription = eventEmitter.addListener('TIMER_SESSION_END', (event: TimerSessionEndEvent) => {
    handleSessionEnd(event);
  });

  isStarted = true;
};

export const stopTimerRealtimeTracking = () => {
  try {
    tickSubscription?.remove();
    blockedSubscription?.remove();
    sessionEndSubscription?.remove();
  } catch (err) {
    console.warn('[timerRealtime] failed to remove subscriptions:', err);
  }
  tickSubscription = null;
  blockedSubscription = null;
  sessionEndSubscription = null;
  try {
    TimerEventModule?.stopListening?.();
  } catch (err) {
    console.warn('[timerRealtime] stopListening failed:', err);
  }
  isStarted = false;
};

export const subscribeTimerTicks = (listener: (event: TimerTickEvent) => void) => {
  tickListeners.add(listener);
  return () => {
    tickListeners.delete(listener);
  };
};

export const subscribeTimerBlocked = (listener: (event: TimerBlockedEvent) => void) => {
  blockedListeners.add(listener);
  return () => {
    blockedListeners.delete(listener);
  };
};

export const subscribeTimerSessionEnd = (listener: (event: TimerSessionEndEvent) => void) => {
  sessionEndListeners.add(listener);
  return () => {
    sessionEndListeners.delete(listener);
  };
};

export interface LiveLockEvent {
  policyId: string;
  targetKey: string;
  isLocked: boolean;
  blockedUntil: number | null;
  reason: string;
}

type LockChangeListener = (locks: Record<string, LiveLockEvent>) => void;

let lockListenerUnsubscribe: (() => void) | null = null;

export const subscribeLockState = (
  accountId: string,
  listener: LockChangeListener,
): (() => void) => {
  const locksRef = ref(realtimeDB, `live/accounts/${accountId}/locks`);

  // onValue returns the unsubscribe function directly. The third arg is the
  // cancel/error callback — without it, a transient permission_denied (common
  // right after a fresh install when the Auth ID token has not yet propagated
  // to the database client) surfaces as an unhandled promise rejection /
  // red-box. Treat any error as "no locks visible right now" so downstream
  // state stays consistent; the next reconnect will deliver real data.
  const unsubscribeHandler = onValue(
    locksRef,
    (snapshot) => {
      // Listener errors must not escape into the Firebase callback.
      try {
        const val = snapshot.val();
        if (!val || typeof val !== 'object') {
          listener({});
          return;
        }
        listener(val as Record<string, LiveLockEvent>);
      } catch (err) {
        console.warn('[subscribeLockState] listener failed:', err);
      }
    },
    (error) => {
      console.warn('[subscribeLockState] RTDB listener error:', error?.message || error);
      try {
        listener({});
      } catch (err) {
        console.warn('[subscribeLockState] listener failed:', err);
      }
    },
  );

  const unsubscribe = () => {
    unsubscribeHandler();
  };

  lockListenerUnsubscribe = unsubscribe;
  return unsubscribe;
};

export const unsubscribeLockState = () => {
  lockListenerUnsubscribe?.();
  lockListenerUnsubscribe = null;
};
