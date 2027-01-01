import AsyncStorage from "@react-native-async-storage/async-storage";
import { API } from "../config/config";
import { auth } from "../config/firebase";
import axiosService from "./axiosService";
import { getInstallId } from "./installInfo";

// Funnel-tracking events the backend accepts from the client (see
// CLIENT_EVENT_NAMES in limitter-api). Milestones the backend can already
// observe itself (signup, first limit, override use, purchases) are logged
// server-side instead and aren't listed here.
export type ClientAnalyticsEvent =
  | "app_open"
  | "app_active"
  | "signup_started"
  | "permission_step_viewed"
  | "permission_granted"
  | "permission_denied"
  | "permissions_completed"
  | "accessibility_viewed"
  | "accessibility_granted"
  | "accessibility_declined"
  | "plans_viewed"
  | "purchase_started"
  | "purchase_not_completed"
  | "onboarding_started"
  | "onboarding_goals_chosen"
  | "onboarding_skipped"
  | "onboarding_completed";

// Never throws: analytics must not block or fail the UI action it's observing.
// Resolves to true once the server has the event.
export async function logAnalyticsEvent(
  eventName: ClientAnalyticsEvent,
  metadata?: Record<string, any>,
): Promise<boolean> {
  try {
    const sessionId = await getInstallId();
    await axiosService.post(API.AnalyticsEvent, { eventName, sessionId, metadata });
    return true;
  } catch (err) {
    console.warn(`[analyticsService] Failed to log "${eventName}":`, err);
    return false;
  }
}

const inFlight = new Set<string>();

// Sends the event unless `value` was already sent under `key`. Only remembered
// after the server has it, so an offline attempt is tried again next time.
async function logOnce(eventName: ClientAnalyticsEvent, key: string, value: string): Promise<void> {
  if (inFlight.has(key)) return;
  inFlight.add(key);
  try {
    if ((await AsyncStorage.getItem(key)) === value) return;
    if (await logAnalyticsEvent(eventName)) await AsyncStorage.setItem(key, value);
  } catch {
    /* best effort */
  } finally {
    inFlight.delete(key);
  }
}

// The signed-in user has the app on screen today. Sent once a day; this is what
// day 1, 7 and 30 retention is counted from.
export async function logActiveToday(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const now = new Date();
  const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  await logOnce("app_active", "@limitter_active_day", `${uid}|${day}`);
}

export async function logPermissionsCompleted(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (uid) await logOnce("permissions_completed", "@limitter_permissions_completed", uid);
}
