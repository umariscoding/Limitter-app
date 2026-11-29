import { useEffect, useRef } from 'react';
import { subscribeLockState, type LiveLockEvent } from '../services/timerRealtimeService';
import { usePolicyContext } from '../context/PolicyContext';
import { usePolicyFetcher } from './usePolicyFetcher';
import { getPolicyPackageKey, type UIPolicy } from '../utils/policyMapper';
import {
  grantTemporaryOverrideAccess,
  grantTemporaryWebsiteOverride,
  startAppBlockerService,
  startAppUsageTimer,
  startBulkWebsiteTimers,
  updateBlockedApps,
} from '../services/appBlockerService';
import {
  popManualLockMarker,
  getAllManualLockMarkers,
  deleteManualLockMarker,
  type ManualLockMarker,
} from '../services/lockPolicyNow';

// When a manual-lock ends, reset the native timer to a fresh window:
// usedSeconds=0, original durationSeconds preserved, so the user gets the
// FULL daily limit again, tracked from zero — they do NOT resume from where
// the lock started. The marker's snapshotUsedSeconds field is kept around
// only for the freeze-time display in PolicyCard; it is intentionally
// ignored here on unlock.
async function restoreFromMarker(marker: ManualLockMarker, key: string): Promise<void> {
  const isWebsite = marker.packageName.startsWith('website:') || key.startsWith('website:');
  if (isWebsite) {
    const domain = marker.packageName.replace(/^website:/, '');
    await grantTemporaryWebsiteOverride(domain);
    await startBulkWebsiteTimers([
      {
        domain,
        durationSeconds: marker.durationSeconds,
        usedSeconds: 0,
      },
    ]);
  } else {
    await grantTemporaryOverrideAccess(marker.packageName, marker.appName, 0);
    await startAppUsageTimer(
      marker.packageName,
      marker.appName,
      marker.durationSeconds,
      0,
    );
  }
}

// Startup scan: find markers whose locks ended while the app was killed and
// restore the native timer state. Without this, the native side stays
// sticky-blocked even though the server says the policy is no longer locked.
//
// Conditions for restoring a marker (all must hold):
//   - marker.untilTs < now  (lock should have ended)
//   - matching policy exists in current state
//   - policy.is_blocked === false  (server-side lock is gone)
//   - no active RTDB lock entry for this policy's key
async function runStartupRestoreScan(
  locks: Record<string, LiveLockEvent>,
  policies: UIPolicy[],
): Promise<number> {
  const allMarkers = await getAllManualLockMarkers();
  const now = Date.now();
  let restored = 0;

  for (const [policyId, marker] of Object.entries(allMarkers)) {
    if (!marker || typeof marker.untilTs !== 'number' || marker.untilTs >= now) continue;

    const policy = policies.find(p => p.id === policyId);
    if (!policy) continue;

    if (policy.is_blocked) continue;

    const key = getPolicyPackageKey(policy);
    const rawKey = key.replace(/^website:/, '');
    const lock = locks[key] || locks[rawKey];
    const isStillLocked =
      lock &&
      lock.isLocked &&
      typeof lock.blockedUntil === 'number' &&
      lock.blockedUntil > now;
    if (isStillLocked) continue;

    try {
      await restoreFromMarker(marker, key);
      // Only delete the marker AFTER a successful restore, so a failed
      // restore (e.g., native module not ready) is retried on the next mount.
      await deleteManualLockMarker(policyId);
      restored += 1;
    } catch (err) {
      console.error('[useLockStateSync] startup restore failed for', policyId, err);
    }
  }

  if (restored > 0) {
    console.log(
      '[useLockStateSync] Restored',
      restored,
      'expired manual lock(s) on startup',
    );
  }
  return restored;
}

export function useLockStateSync(accountId: string | undefined) {
  // Only write to rtdbLocks — never touch setPolicies.
  // The derived `policies` value in PolicyContext is computed as:
  //   httpPolicies.map(p => selectPolicyState(rtdbLocks, manualLocks, p))
  // so updating rtdbLocks is the ONLY correct way to propagate lock state.
  const { setRtdbLocks, policies: currentPolicies, refreshManualLocks } = usePolicyContext();
  const { fetchPolicies } = usePolicyFetcher();
  const setRtdbLocksRef = useRef(setRtdbLocks);
  setRtdbLocksRef.current = setRtdbLocks;
  const refreshManualLocksRef = useRef(refreshManualLocks);
  refreshManualLocksRef.current = refreshManualLocks;
  const fetchPoliciesRef = useRef(fetchPolicies);
  fetchPoliciesRef.current = fetchPolicies;

  // Keep a ref to current policies purely for side-effect commands (native blocker).
  // We do NOT use them as merge inputs — they are read-only here.
  const currentPoliciesRef = useRef(currentPolicies);
  currentPoliciesRef.current = currentPolicies;

  // Startup-restore scan plumbing. The scan must wait for BOTH the first RTDB
  // snapshot AND a non-empty policies list before running, so it has the data
  // needed to make safe decisions. It can run only once per mount; failures
  // re-arm via clearing the ran flag inside the IIFE.
  const rtdbLocksRef = useRef<Record<string, LiveLockEvent>>({});
  const rtdbInitializedRef = useRef(false);
  const startupScanRanRef = useRef(false);

  // Tracks the set of currently-locked target keys (lowercased) from the most
  // recent RTDB snapshot. Used to detect lock→unlock TRANSITIONS by diffing
  // against the next snapshot. Must be transition-based: looking up by key in
  // the new snapshot is unsafe because RTDB may key lock entries by policyId
  // while our policies are keyed by package name — that mismatch would falsely
  // mark every locked policy as "newly unlocked" on every callback and nuke
  // its manual-lock marker.
  const prevLockedTargetsRef = useRef<Set<string>>(new Set());
  const maybeRunStartupScanRef = useRef<() => void>(() => {});
  maybeRunStartupScanRef.current = () => {
    if (startupScanRanRef.current) return;
    if (!rtdbInitializedRef.current) return;
    const policies = currentPoliciesRef.current;
    if (!policies || policies.length === 0) return;
    startupScanRanRef.current = true;
    void (async () => {
      try {
        const restored = await runStartupRestoreScan(rtdbLocksRef.current, policies);
        if (restored > 0) {
          // Markers were deleted from storage — pull the new (smaller) set into
          // PolicyContext so any still-displayed Locked badges clear.
          await refreshManualLocksRef.current();
        }
      } catch (err) {
        console.error('[useLockStateSync] startup restore scan failed:', err);
        // Clear the flag so a later trigger can retry (e.g., next policies update).
        startupScanRanRef.current = false;
      }
    })();
  };

  useEffect(() => {
    if (!accountId) return;

    const unsubscribe = subscribeLockState(accountId, (locks: Record<string, LiveLockEvent>) => {
      const now = Date.now();

      // === SIDE EFFECTS ONLY (native blocker commands) ===
      // Determine which targets are newly locked vs. newly unlocked so we can
      // command the OS-level blocker. This is purely a side effect; it does NOT
      // influence the React state derivation.
      const newlyBlocked: Array<{ package_name: string; app_name: string; blocked_until_timestamp: number }> = [];
      const newlyUnlocked: Array<{ key: string; policyId: string }> = [];

      const prevPolicies = currentPoliciesRef.current;
      for (const [, lock] of Object.entries(locks)) {
        if (!lock || !lock.isLocked || !lock.targetKey || typeof lock.targetKey !== 'string') continue;
        if (typeof lock.blockedUntil === 'number' && lock.blockedUntil <= now) continue;

        const raw = lock.targetKey.trim().toLowerCase();
        const blockedUntil = typeof lock.blockedUntil === 'number'
          ? lock.blockedUntil
          : now + 24 * 60 * 60 * 1000; // safety fallback only — server should always provide this

        // Find the matching UI policy to see if the native blocker already knows about it
        const matchingPolicy = prevPolicies.find(p => {
          const key = getPolicyPackageKey(p);
          return key === raw || key === `website:${raw}` || key.replace(/^website:/, '') === raw;
        });
        if (matchingPolicy && !matchingPolicy.is_blocked) {
          const pkg = matchingPolicy.app_name || matchingPolicy.package_name || matchingPolicy.packageName;
          if (pkg) {
            newlyBlocked.push({ package_name: pkg, app_name: pkg, blocked_until_timestamp: blockedUntil });
          }
        }
      }

      // Build the set of target keys that are CURRENTLY locked in this RTDB
      // snapshot. Walking values (not RTDB keys) lets us match by `targetKey`
      // regardless of whether the RTDB node is keyed by policyId or package
      // name — which is the same pattern the newly-blocked loop above uses.
      const currentLockedTargets = new Set<string>();
      for (const lock of Object.values(locks)) {
        if (!lock || !lock.isLocked || !lock.targetKey || typeof lock.targetKey !== 'string') continue;
        if (typeof lock.blockedUntil !== 'number' || lock.blockedUntil <= now) continue;
        currentLockedTargets.add(lock.targetKey.trim().toLowerCase());
      }

      // A policy is "newly unlocked" iff its target was in the PREVIOUS locked
      // set and is missing from the current one. This is the only safe way to
      // detect transitions — looking up by key in `locks` directly is unsafe
      // because RTDB key format may not match our policy key format.
      for (const prevTarget of prevLockedTargetsRef.current) {
        if (currentLockedTargets.has(prevTarget)) continue;
        const matchingPolicy = prevPolicies.find(p => {
          const k = getPolicyPackageKey(p);
          return (
            k === prevTarget ||
            k === `website:${prevTarget}` ||
            k.replace(/^website:/, '') === prevTarget
          );
        });
        if (!matchingPolicy) continue;
        newlyUnlocked.push({ key: getPolicyPackageKey(matchingPolicy), policyId: matchingPolicy.id });
      }
      prevLockedTargetsRef.current = currentLockedTargets;

      // === PURE STATE UPDATE ===
      // Push the raw RTDB snapshot directly into state. No merging with UI state.
      // PolicyContext will re-derive `policies` via selectPolicyState(rtdbLocks, httpPolicy).
      setRtdbLocksRef.current(locks);

      // Keep the local mirror up to date for the startup scan and trigger it.
      rtdbLocksRef.current = locks;
      rtdbInitializedRef.current = true;
      maybeRunStartupScanRef.current();

      // === NATIVE SIDE EFFECTS ===
      if (newlyBlocked.length > 0) {
        startAppBlockerService(newlyBlocked).catch(err =>
          console.error('[useLockStateSync] startAppBlockerService failed:', err),
        );
        updateBlockedApps(newlyBlocked);
      }

      // Unlock-side handling needs an async marker check per policy (manual
      // locks must restore the snapshotted usedSeconds; override-end uses the
      // existing reset path). Fire-and-forget the loop so we don't block the
      // RTDB callback.
      if (newlyUnlocked.length > 0) {
        void (async () => {
          for (const item of newlyUnlocked) {
            try {
              const marker = await popManualLockMarker(item.policyId);
              if (marker) {
                // Distinguish natural manual-lock end vs early reset-driven
                // unlock. If now is within 5s of the planned untilTs, treat
                // as natural end → restore snapshotted usedSeconds. If unlock
                // fired EARLIER, the daily reset (or admin) cleared the lock
                // — server is truth, drop the snapshot, fall through to the
                // existing reset-to-0 path so native re-syncs to server's
                // fresh usageTodayMinutes=0.
                const now = Date.now();
                const NATURAL_END_TOLERANCE_MS = 5_000;
                const isNaturalEnd = now >= marker.untilTs - NATURAL_END_TOLERANCE_MS;
                if (isNaturalEnd) {
                  await restoreFromMarker(marker, item.key);
                  continue;
                }
                // else: fall through to the reset-to-0 path below.
              }

              // No marker (or marker was discarded by reset-wins rule above):
              // unlock came from override-end / daily reset / unknown source.
              // Reset usedSeconds=0 (matches override grants-fresh-window
              // behavior, and matches what the daily reset just did server-
              // side).
              const raw = item.key.replace(/^website:/, '');
              const isWebsite = item.key.startsWith('website:') || raw.includes('.');
              if (isWebsite) {
                await grantTemporaryWebsiteOverride(raw);
              } else {
                await grantTemporaryOverrideAccess(raw, '', 0);
              }
            } catch (err) {
              console.error('[useLockStateSync] unlock handling failed for', item.key, err);
            }
          }
          // Refetch policies BEFORE clearing the marker from React state, so
          // httpState.is_blocked is already false by the time markerActive flips.
          // Without this ordering the marker disappears from state while the
          // stale is_blocked=true is still in httpPolicies, briefly flashing
          // the card to red "Blocked" before the next fetch catches up.
          await fetchPoliciesRef.current();
          // Always refresh after an unlock batch — popManualLockMarker silently
          // mutates storage when it finds a stale marker too, so we can't tell
          // from its return value alone whether storage changed.
          await refreshManualLocksRef.current();
        })();
      }
    });

    return () => {
      unsubscribe();
    };
  }, [accountId]);

  // Also retry the startup scan whenever policies become available, in case
  // the first RTDB snapshot arrived before policies were loaded.
  useEffect(() => {
    maybeRunStartupScanRef.current();
  }, [currentPolicies]);

  // Per-marker expiry trigger. RTDB does not emit on time-based expiry — its
  // events fire only on data writes — so when the user is sitting on a screen
  // and the manual-lock end time arrives, nothing else fires. We schedule a
  // setTimeout per active marker that calls fetchPolicies() at untilTs. That
  // single fetch causes the server's getPolicies cleanup to run (clears the
  // RTDB lock + zeroes server usage), updates httpPolicies (UI shows 0/full
  // limit), and re-arms the native blocker via reconcile/armTimers — all the
  // existing flow, just triggered at the right moment.
  useEffect(() => {
    const timers: Array<ReturnType<typeof setTimeout>> = [];

    for (const policy of currentPolicies) {
      if (!policy.is_manual_locked) continue;
      if (typeof policy.manual_lock_until_ms !== 'number') continue;

      const delayMs = Math.max(0, policy.manual_lock_until_ms - Date.now()) + 100;
      const timer = setTimeout(() => {
        fetchPoliciesRef.current().catch(err =>
          console.error('[useLockStateSync] manual lock expiry fetch failed:', err),
        );
      }, delayMs);

      timers.push(timer);
    }

    return () => {
      timers.forEach(t => clearTimeout(t));
    };
  }, [currentPolicies]);

  // Keep the phone's blocker in step with what the app shows as blocked. The native
  // service only enforces apps that have a "blocked" entry. That entry is lost whenever
  // the app restarts with a lock already in place (the lock arrives before the policy
  // list it needs to match) or the service restarts, which left a "Locked" app openable.
  // Sending a full-duration usage is idempotent: an already blocked entry stays blocked.
  const blockedSig = (currentPolicies || [])
    .filter(p => p.is_blocked && p.max_time_minutes > 0)
    .map(p => p.id)
    .sort()
    .join(',');
  useEffect(() => {
    if (!accountId || !blockedSig) return;
    const reassert = () => {
      const blocked = (currentPoliciesRef.current || []).filter(p => p.is_blocked && p.max_time_minutes > 0);
      const apps = blocked.filter(p => p.target_type === 'app');
      const sites = blocked.filter(p => p.target_type === 'website');
      for (const p of apps) {
        const pkg = p.app_name || (p as any).package_name || (p as any).packageName;
        if (!pkg) continue;
        const total = Math.max(1, Math.floor(p.max_time_minutes * 60));
        startAppUsageTimer(pkg, p.target_label || pkg, total, total).catch(() => {});
      }
      if (sites.length > 0) {
        startBulkWebsiteTimers(
          sites.map(p => {
            const total = Math.max(1, Math.floor(p.max_time_minutes * 60));
            return { domain: p.app_name || (p as any).package_name || '', durationSeconds: total, usedSeconds: total };
          }).filter(w => w.domain),
        ).catch(() => {});
      }
    };
    const first = setTimeout(reassert, 3000); // after the refresh has armed its timers
    const every = setInterval(reassert, 30000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [accountId, blockedSig]);
}
