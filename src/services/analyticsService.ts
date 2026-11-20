import AsyncStorage from "@react-native-async-storage/async-storage";
import { API } from "../config/config";
import axiosService from "./axiosService";

// Funnel-tracking events the backend accepts from the client (see
// CLIENT_EVENT_NAMES in limitter-api). Milestones the backend can already
// observe itself (signup, first limit, override use) are logged server-side
// instead and aren't listed here.
export type ClientAnalyticsEvent =
  | "app_open"
  | "signup_started"
  | "permission_step_viewed"
  | "permission_granted"
  | "permission_denied";

const SESSION_ID_KEY = "@limitter_analytics_session_id";

let cachedSessionId: string | null = null;

async function getOrCreateSessionId(): Promise<string> {
  if (cachedSessionId) return cachedSessionId;
  try {
    const existing = await AsyncStorage.getItem(SESSION_ID_KEY);
    if (existing) {
      cachedSessionId = existing;
      return existing;
    }
    const fresh = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    await AsyncStorage.setItem(SESSION_ID_KEY, fresh);
    cachedSessionId = fresh;
    return fresh;
  } catch {
    // Storage unavailable — fall back to an in-memory id for this run only.
    cachedSessionId = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    return cachedSessionId;
  }
}

// Fire-and-forget by design — analytics must never block or fail the UI
// action it's observing.
export async function logAnalyticsEvent(
  eventName: ClientAnalyticsEvent,
  metadata?: Record<string, any>,
): Promise<void> {
  try {
    const sessionId = await getOrCreateSessionId();
    await axiosService.post(API.AnalyticsEvent, { eventName, sessionId, metadata });
  } catch (err) {
    console.warn(`[analyticsService] Failed to log "${eventName}":`, err);
  }
}
