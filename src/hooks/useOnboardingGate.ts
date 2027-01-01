import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getPoliciesAPI } from '../services/policyService';
import { isNewAccount } from '../utils/onboarding';

const doneKey = (accountId: string) => `@limitter/onboarding_done/${accountId}`;

const CHECK_TIMEOUT_MS = 6000;

type Gate = 'checking' | 'show' | 'hide';

// Shown once, to accounts from the last few days that have no limit yet. Anyone
// else goes straight to Home, without waiting for this check.
export function useOnboardingGate(
  accountId: string,
  createdAtMs: number | null | undefined,
  ready: boolean,
): { gate: Gate; finish: () => void } {
  const [result, setResult] = useState<{ accountId: string; gate: Gate } | null>(null);
  const candidate = ready && !!accountId && isNewAccount(createdAtMs);

  useEffect(() => {
    if (!candidate) return;
    let cancelled = false;
    // A hanging connection must not hold the splash screen; Home opens instead.
    const timer = setTimeout(() => {
      if (!cancelled) setResult(prev => (prev?.accountId === accountId ? prev : { accountId, gate: 'hide' }));
    }, CHECK_TIMEOUT_MS);
    (async () => {
      let gate: Gate = 'hide';
      try {
        if ((await AsyncStorage.getItem(doneKey(accountId))) !== '1') {
          const policies = await getPoliciesAPI();
          if (Array.isArray(policies) && policies.length === 0) gate = 'show';
        }
      } catch {
        // Offline: Home handles that already. Onboarding is tried again next time.
      }
      if (!cancelled) setResult(prev => (prev?.accountId === accountId ? prev : { accountId, gate }));
    })();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [candidate, accountId]);

  const finish = useCallback(() => {
    AsyncStorage.setItem(doneKey(accountId), '1').catch(() => {});
    setResult({ accountId, gate: 'hide' });
  }, [accountId]);

  if (!candidate) return { gate: 'hide', finish };
  return { gate: result?.accountId === accountId ? result.gate : 'checking', finish };
}
