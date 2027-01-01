import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  Platform,
  Linking,
  AppState,
  PermissionsAndroid,
  type AppStateStatus,
} from "react-native";
import { showAlert } from '../components/AppAlert';

import { LimitterModule, warnIfCustomNativeMissing } from "../config/nativeModules";
import { logAnalyticsEvent, logPermissionsCompleted } from "./analyticsService";

// Must match android/app/src/main/res/values/strings.xml app_name (launcher + Usage access list).
const ANDROID_APP_LABEL = "Limitter";


export interface PermissionStatus {
  overlay: boolean;
  usage: boolean;
  battery: boolean;
  accessibility: boolean;
  notifications: boolean;
}

type PermissionStep = "notifications" | "usage" | "overlay" | "battery";

// After this many settings round-trips for a given step without it reading
// as granted, stop re-prompting. Some OEM battery managers (MIUI, ColorOS,
// Vivo, etc.) never actually update the AOSP allowlist this check reads even
// after the user grants it, which would otherwise trap the user in an
// infinite "Background Access" alert loop they can't get past.
const MAX_STEP_ATTEMPTS = 2;

// Background access is a nice-to-have, and on those OEM phones its status never
// flips even after the user allows it. So we send the user there once, remember
// it, and never prompt for it again on later launches.
const BATTERY_PROMPTED_KEY = "@limitter_battery_prompted";

async function wasBatteryPrompted(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(BATTERY_PROMPTED_KEY)) === "1"; } catch { return false; }
}
async function markBatteryPrompted(): Promise<void> {
  try { await AsyncStorage.setItem(BATTERY_PROMPTED_KEY, "1"); } catch { /* best effort */ }
}

// These brands stop apps from starting after a restart until the user allows it on
// a screen of the brand's own. Android can't tell us whether it is allowed, so
// explain it once and leave it there.
const AUTOSTART_BRANDS = ["xiaomi", "redmi", "poco", "oppo", "realme", "vivo", "iqoo", "huawei", "honor"];
const AUTOSTART_PROMPTED_KEY = "@limitter_autostart_prompted";

async function showAutostartHelpOnce(): Promise<void> {
  const brand = String(LimitterModule?.manufacturer || "").toLowerCase();
  if (!AUTOSTART_BRANDS.includes(brand) || !LimitterModule?.openAutostartSettings) return;
  try {
    if ((await AsyncStorage.getItem(AUTOSTART_PROMPTED_KEY)) === "1") return;
    await AsyncStorage.setItem(AUTOSTART_PROMPTED_KEY, "1");
  } catch {
    return; // Can't remember the answer, so don't risk asking on every launch.
  }

  const open = await new Promise<boolean>((resolve) => {
    showAlert(
      "Keep limits on after a restart",
      "Your phone may stop " + ANDROID_APP_LABEL + " from starting again after a restart.\n\n" +
        "On the next screen, find " + ANDROID_APP_LABEL + " and allow auto start. Some phones call it auto launch.",
      [
        { text: "Not now", style: "cancel", onPress: () => resolve(false) },
        { text: "Open settings", onPress: () => resolve(true) },
      ],
    );
  });
  if (!open) return;
  const waiter = waitForNextForeground();
  try {
    await LimitterModule.openAutostartSettings();
  } catch {
    return; // Nothing opened, so there is no return to wait for.
  }
  await waiter;
}

// PowerManager.isIgnoringBatteryOptimizations() can briefly still report the
// pre-grant state in the instant the app resumes from the system settings
// screen. One short delay-and-recheck avoids treating that propagation lag
// as a genuine denial.
const BATTERY_RECHECK_DELAY_MS = 600;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForNextForeground(): Promise<void> {
  return new Promise((resolve) => {
    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (next === "active") {
        sub.remove();
        resolve();
      }
    });
  });
}

async function openApplicationDetailsSettings(): Promise<void> {
  try {
    if (LimitterModule?.openApplicationDetailsSettings) {
      await LimitterModule.openApplicationDetailsSettings();
      return;
    }
    await Linking.openSettings();
  } catch {
    await Linking.openSettings();
  }
}

async function openStepSettings(step: PermissionStep): Promise<void> {
  try {
    if (step === "usage" && LimitterModule?.openUsageAccessSettings) {
      await LimitterModule.openUsageAccessSettings();
      return;
    }
    if (step === "overlay" && LimitterModule?.openOverlaySettings) {
      await LimitterModule.openOverlaySettings();
      return;
    }
    if (step === "battery" && LimitterModule?.requestBatteryOptimizationExemption) {
      await LimitterModule.requestBatteryOptimizationExemption();
      return;
    }
    if (step === "notifications") {
      // No dedicated settings screen for a single permission — app info's
      // notification toggle is the fallback once the direct system prompt
      // has already been denied once (see requestRequiredPermissions).
      await openApplicationDetailsSettings();
      return;
    }
    await Linking.openSettings();
  } catch {
    await Linking.openSettings();
  }
}

function stepCopy(step: PermissionStep): { title: string; message: string } {
  if (step === 'notifications') {
    return {
      title: 'Notifications Required',
      message:
        ANDROID_APP_LABEL + ' shows your active limits and remaining time in a notification, ' +
        'with the ability to override right from it. Please allow notifications.',
    };
  }
  if (step === 'usage') {
    return {
      title: 'Usage Access Required',
      message:
        ANDROID_APP_LABEL + ' needs usage access to track your app screen time.\n\n' +
        'On the next screen, turn the switch on. If you see a list of apps, pick ' + ANDROID_APP_LABEL + ' first.',
    };
  }
  if (step === 'overlay') {
    return {
      title: 'Overlay Permission Required',
      message:
        ANDROID_APP_LABEL + ' needs this to show a block screen when your time limit is reached.\n\n' +
        'On the next screen, turn the switch on. If you see a list of apps, pick ' + ANDROID_APP_LABEL + ' first.',
    };
  }
  return {
    title: 'Background Access',
    message:
      ANDROID_APP_LABEL + ' needs to run in the background so your timers stay accurate.\n\n' +
      'Tap Allow on the next screen.',
  };
}

function promptStep(step: PermissionStep): Promise<void> {
  const { title, message } = stepCopy(step);
  return new Promise((resolve) => {
    // Single button for every step, matching the rest of the flow — Android
    // 11+ removed the ability for any app to deep-link past the full app
    // list on both the usage-access and overlay settings screens (a platform
    // anti-abuse change, not something fixable here), so offering a second
    // "shortcut" choice no longer buys anything and only made this prompt
    // visually inconsistent with the others.
    showAlert(title, message, [
      { text: "Open settings", onPress: resolve },
    ]);
  });
}

function getFirstMissingStep(
  status: PermissionStatus,
  skipped: Set<PermissionStep>,
): PermissionStep | null {
  if (!status.notifications && !skipped.has("notifications")) return "notifications";
  if (!status.usage && !skipped.has("usage")) return "usage";
  if (!status.overlay && !skipped.has("overlay")) return "overlay";
  if (!status.battery && !skipped.has("battery")) return "battery";
  return null;
}

async function checkNotificationsGranted(): Promise<boolean> {
  if (Platform.OS !== "android" || Number(Platform.Version) < 33) return true;
  try {
    return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  } catch {
    return false;
  }
}

export const checkPermissions = async (): Promise<PermissionStatus> => {
  if (Platform.OS !== "android") {
    return { overlay: true, usage: true, battery: true, accessibility: true, notifications: true };
  }

  const notifications = await checkNotificationsGranted();

  if (!LimitterModule?.checkPermissions) {
    warnIfCustomNativeMissing();
    return {
      overlay: false,
      usage: false,
      battery: false,
      accessibility: false,
      notifications,
    };
  }

  try {
    const res = await LimitterModule.checkPermissions();
    const batteryOptimized = !!res?.batteryOptimized;
    return {
      overlay: !!res?.overlay,
      usage: !!res?.usage,
      battery: !batteryOptimized,
      accessibility: !!res?.accessibility,
      notifications,
    };
  } catch {
    return {
      overlay: false,
      usage: false,
      battery: false,
      accessibility: false,
      notifications,
    };
  }
};

// Onboarding shows the prompts itself. Home opens right after it and must not
// repeat them to someone who just said no, so it skips them that one time.
let skipNextHomePrompt = false;
export const skipPermissionsOnNextHome = () => { skipNextHomePrompt = true; };
export const requestPermissionsOnHome = async (): Promise<void> => {
  if (skipNextHomePrompt) {
    skipNextHomePrompt = false;
    return;
  }
  await requestRequiredPermissions();
};

export const requestRequiredPermissions = async (): Promise<PermissionStatus> => {
  let status = await checkPermissions();

  if (Platform.OS !== "android") return status;

  const skipped = new Set<PermissionStep>();
  if (!status.battery && (await wasBatteryPrompted())) skipped.add("battery");
  const attempts: Record<PermissionStep, number> = {
    notifications: 0,
    usage: 0,
    overlay: 0,
    battery: 0,
  };

  if (getFirstMissingStep(status, skipped)) {
    await new Promise<void>((resolve) => {
      showAlert(
        "Let's set up " + ANDROID_APP_LABEL,
        "We need a few permissions to get your limits working. We'll walk you through each one. Tap Allow on the screens that follow.",
        [{ text: "Get started", onPress: resolve }],
      );
    });
  }

  for (;;) {
    const step = getFirstMissingStep(status, skipped);
    if (!step) {
      if (status.notifications && status.usage && status.overlay && status.battery) {
        logPermissionsCompleted();
      }
      // Without these two nothing can be blocked, so a restart doesn't matter yet.
      if (status.usage && status.overlay) await showAutostartHelpOnce();
      return status;
    }

    attempts[step] += 1;
    const maxAttempts =
      step === "usage" || step === "overlay" ? MAX_STEP_ATTEMPTS + 1 : step === "battery" ? 1 : MAX_STEP_ATTEMPTS;
    if (attempts[step] > maxAttempts) {
      // Already sent the user to settings for this permission more than
      // once and it still isn't reading as granted — stop re-prompting so
      // they aren't stuck unable to use the app. The real status (still
      // missing) is preserved in what we return below.
      skipped.add(step);
      logAnalyticsEvent("permission_denied", { step });
      continue;
    }

    logAnalyticsEvent("permission_step_viewed", { step });

    if (step === "notifications") {
      // Unlike usage/overlay/battery, this can be granted with a direct
      // system dialog — no settings navigation needed on the first attempt.
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      } catch { /* best effort */ }
      status = await checkPermissions();
      if (status.notifications) {
        logAnalyticsEvent("permission_granted", { step });
        continue;
      }

      // Already denied once — the system won't show the dialog again, so
      // fall back to the same settings-prompt flow as the other steps.
      await promptStep(step);
      const waiter = waitForNextForeground();
      await openStepSettings(step);
      await waiter;
      status = await checkPermissions();
      if (status.notifications) logAnalyticsEvent("permission_granted", { step });
      continue;
    }

    if (attempts[step] === 3 && (step === "usage" || step === "overlay")) {
      // Third visit: the switch is probably locked. Apps installed outside Google
      // Play (a downloaded APK or a tester link) get "App was denied access" until
      // restricted settings are allowed from the app's info page.
      await new Promise<void>((resolve) => {
        showAlert(
          "Can't turn it on?",
          "If Android says \"App was denied access\", it has locked this switch for apps installed outside Google Play.\n\n" +
            "Tap Open app info, then the three dots at the top right, then Allow restricted settings. " +
            "Come back and we'll try again.",
          [{ text: "Open app info", onPress: resolve }],
        );
      });
      const infoWaiter = waitForNextForeground();
      await openApplicationDetailsSettings();
      await infoWaiter;
    } else {
      await promptStep(step);
    }

    const waiter = waitForNextForeground();
    await openStepSettings(step);
    await waiter;

    status = await checkPermissions();

    if (step === "battery") {
      await markBatteryPrompted();
      if (!status.battery) {
        await delay(BATTERY_RECHECK_DELAY_MS);
        status = await checkPermissions();
      }
    }

    if (status[step]) logAnalyticsEvent("permission_granted", { step });
  }
};
