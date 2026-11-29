import { API } from "../config/config";
import axiosService from "./axiosService";

// Account-wide "day starts at". Every limit resets at this time.
export interface DayStart {
  time: string; // "HH:MM", the time limits reset at right now
  pendingTime: string | null; // queued change, takes effect at pendingEffectiveAtMs
  pendingEffectiveAtMs: number | null;
  nextChangeAllowedAtMs: number | null; // null when a change is allowed now
}

export const DEFAULT_DAY_START: DayStart = {
  time: "00:00",
  pendingTime: null,
  pendingEffectiveAtMs: null,
  nextChangeAllowedAtMs: null,
};

let cache: DayStart | null = null;
const listeners = new Set<(d: DayStart) => void>();

export const getCachedDayStart = (): DayStart => cache || DEFAULT_DAY_START;

export const subscribeDayStart = (fn: (d: DayStart) => void): (() => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

const publish = (d: DayStart) => {
  cache = d;
  listeners.forEach((fn) => {
    try {
      fn(d);
    } catch {
      /* a listener must not break the others */
    }
  });
};

export const fetchDayStart = async (): Promise<DayStart> => {
  const d = await axiosService.get<DayStart>(API.DayStart);
  publish({ ...DEFAULT_DAY_START, ...d });
  return getCachedDayStart();
};

export const saveDayStart = async (time: string): Promise<DayStart> => {
  const d = await axiosService.put<DayStart>(API.DayStart, { time });
  publish({ ...DEFAULT_DAY_START, ...d });
  return getCachedDayStart();
};

export const clearDayStartCache = () => {
  cache = null;
};
