import AsyncStorage from "@react-native-async-storage/async-storage";
import { LimitterModule } from "../config/nativeModules";

const SESSION_ID_KEY = "@limitter_analytics_session_id";

let pending: Promise<string> | null = null;

function newId(): string {
  // The server reads the first-open time out of this id, so keep the format.
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// One id for as long as this installation lasts. The promise is shared so that
// two calls at startup can't each create their own id.
export function getInstallId(): Promise<string> {
  if (!pending) {
    pending = (async () => {
      try {
        const existing = await AsyncStorage.getItem(SESSION_ID_KEY);
        if (existing) return existing;
        const fresh = newId();
        await AsyncStorage.setItem(SESSION_ID_KEY, fresh);
        return fresh;
      } catch {
        return newId(); // storage unavailable: use an id for this run only
      }
    })();
  }
  return pending;
}

// versionName from android/app/build.gradle, e.g. "1.4.1".
export function getAppVersion(): string | null {
  try {
    const version = LimitterModule?.getConstants?.()?.appVersion ?? LimitterModule?.appVersion;
    return typeof version === "string" && version ? version : null;
  } catch {
    return null;
  }
}
