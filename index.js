import { LogBox } from "react-native";
import { registerRootComponent } from "expo";
import { Settings } from "react-native-fbsdk-next";
import { logAnalyticsEvent } from "./src/services/analyticsService";

// Keep a failure in an SDK or analytics call at startup from taking the app down.
try {
  Settings.initializeSDK();
} catch (e) {
  console.warn("[startup] Facebook SDK init failed", e);
}
try {
  logAnalyticsEvent("app_open");
} catch (e) {
  console.warn("[startup] analytics failed", e);
}

// An error thrown in a timer, native event callback or promise chain is "fatal" to RN
// and closes the app. In release, log it and keep running; in dev keep the red screen.
const previousHandler = global.ErrorUtils && global.ErrorUtils.getGlobalHandler && global.ErrorUtils.getGlobalHandler();
if (global.ErrorUtils && global.ErrorUtils.setGlobalHandler) {
  global.ErrorUtils.setGlobalHandler((error, isFatal) => {
    console.error("[global error]", isFatal ? "fatal" : "non-fatal", error);
    if (__DEV__ && previousHandler) previousHandler(error, isFatal);
  });
}

LogBox.ignoreLogs([
  '`new NativeEventEmitter()` was called with a non-null argument without the required `addListener` method.',
  '`new NativeEventEmitter()` was called with a non-null argument without the required `removeListeners` method.',
  'SafeAreaView has been deprecated and will be removed in a future release.',
  // Dev-client only: Expo auto-activates KeepAwake before the Android Activity
  // is attached, rejecting with this message. Harmless — does not affect prod.
  'ExpoKeepAwake.activate',
  'The current activity is no longer available',
]);

import App from "./App";

registerRootComponent(App);
