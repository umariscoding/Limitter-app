import { useCallback, useEffect, useState } from "react";
import { DayStart, fetchDayStart, getCachedDayStart, subscribeDayStart } from "../services/dayStartService";

// Shared, always-fresh view of the account's day start. Every caller sees the
// same value, so changing it in one place updates the others straight away.
export function useDayStart(): { dayStart: DayStart; refresh: () => Promise<void> } {
  const [dayStart, setDayStart] = useState<DayStart>(getCachedDayStart());

  useEffect(() => {
    const unsub = subscribeDayStart(setDayStart);
    fetchDayStart().catch(() => {
      /* offline: keep the last known value */
    });
    return unsub;
  }, []);

  const refresh = useCallback(async () => {
    try {
      await fetchDayStart();
    } catch {
      /* ignore */
    }
  }, []);

  return { dayStart, refresh };
}
