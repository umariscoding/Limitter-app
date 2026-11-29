import { useEffect } from 'react';
import { subscribeTimerTicks, subscribeTimerBlocked } from '../services/timerRealtimeService';
import { getPolicyPackageKey } from '../utils/policyMapper';

const TICK_FLUSH_MS = 2000;

function nativeKeyMatches(policyKey: string, eventPkg: string): boolean {
  if (policyKey === eventPkg) return true;
  if (policyKey === `website:${eventPkg}`) return true;
  return false;
}

export function useNativeTimerSync(
  setState: React.Dispatch<React.SetStateAction<any[]>>,
) {
  useEffect(() => {
    const markBlockedInState = (eventPkg: string) => {
      setState(prev => {
        let changed = false;
        const next = prev.map(item => {
          if (!nativeKeyMatches(getPolicyPackageKey(item), eventPkg)) return item;
          if (item.is_blocked && item.status === 'blocked') return item;
          changed = true;
          return {
            ...item,
            is_blocked: true,
            status: 'blocked' as const,
          };
        });
        return changed ? next : prev;
      });
    };

    // Native ticks arrive about once a second per app. Re-rendering the whole
    // dashboard that often makes scrolling stutter, so non-blocking ticks are
    // coalesced (latest per package) and applied every TICK_FLUSH_MS.
    const pending = new Map<string, any>();
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      flushTimer = null;
      const events = Array.from(pending.values());
      pending.clear();
      if (!events.length) return;
      setState(prev => {
        let changed = false;
        const next = prev.map(item => {
          const key = getPolicyPackageKey(item);
          const event = events.find(e => nativeKeyMatches(key, String(e.package).trim().toLowerCase()));
          if (!event) return item;
          const maxSeconds = Number(item.max_time_minutes || 0) * 60;
          const remaining = Math.max(0, Number(event.remaining || 0));
          const consumedSeconds = Math.min(Math.max(0, maxSeconds - remaining), maxSeconds);
          const newUsedMinutes = consumedSeconds / 60;
          if (Math.abs(item.time_used_minutes - newUsedMinutes) < 0.01) return item;
          changed = true;
          return { ...item, time_used_minutes: newUsedMinutes };
        });
        return changed ? next : prev;
      });
    };

    const unsubTick = subscribeTimerTicks(event => {
      if (!event?.package) return;
      const eventPkg = String(event.package).trim().toLowerCase();
      const isBlockedStatus =
        event.isBlocked === true || String(event.status || '').toLowerCase() === 'blocked';
      // Propagate the block immediately so the badge/bar reflect "Blocked"
      // without waiting for a manual refresh or the next 15s server tick.
      // We deliberately do NOT mutate time_used_minutes here — when native is
      // in blocked status its `remaining` saturates at 0, and forcing the
      // value to max would break the manual-lock snapshot freeze during the
      // race between the block event and the marker becoming active.
      // PolicyCard handles the visual full-bar treatment for the blocked-but-
      // not-manually-locked case.
      if (isBlockedStatus) {
        pending.delete(eventPkg);
        markBlockedInState(eventPkg);
        return;
      }

      pending.set(eventPkg, event);
      if (!flushTimer) flushTimer = setTimeout(flush, TICK_FLUSH_MS);
    });

    const unsubBlocked = subscribeTimerBlocked(event => {
      if (!event?.package) return;
      // Mirror the tick-path treatment so a TIMER_BLOCKED event arriving without
      // a preceding blocked-status TIMER_TICK also flips the UI to blocked
      // immediately. Do NOT touch time_used_minutes — see tick handler comment.
      markBlockedInState(String(event.package).trim().toLowerCase());
    });

    return () => {
      if (flushTimer) clearTimeout(flushTimer);
      unsubTick();
      unsubBlocked();
    };
  }, [setState]);
}
