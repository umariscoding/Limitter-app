// Turns any error thrown during sign-in/sign-up into a sentence a user can act
// on. Raw SDK output ("INTERNAL_ERROR", "Firebase: Error (auth/...)") must
// never reach the screen. Messages that came from our own backend (axiosService
// copies the API message onto the error) are already human-written and pass
// through untouched.

const RAW_SDK_PATTERN = /^(Firebase:|[A-Z0-9_]{4,}$|auth\/|Error:|Request failed with status code|Network Error|timeout of)/;

export function friendlyAuthMessage(err: any, fallback: string): string {
  const code: string = typeof err?.code === "string" ? err.code : "";
  const message: string = typeof err?.message === "string" ? err.message : "";

  if (code === "device/limit-reached") {
    return "Device limit reached. Remove Limitter from your other phone, then try again.";
  }
  if (code === "auth/network-request-failed" || code === "NETWORK_ERROR") {
    return "No connection. Check your internet and try again.";
  }
  if (code === "PLAY_SERVICES_NOT_AVAILABLE") {
    return "Google Play services is missing or out of date on this phone.";
  }
  if (code === "auth/account-exists-with-different-credential") {
    return "An account with this email already exists. Sign in with your email and password instead.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many attempts. Try again in a few minutes.";
  }
  if (code === "auth/google-no-email") {
    return "Your Google account has no email address, so we can't use it to sign in.";
  }

  if (/^(Network Error|timeout of)/.test(message)) {
    return "No connection. Check your internet and try again.";
  }

  if (message && !RAW_SDK_PATTERN.test(message)) return message;

  if (__DEV__) console.warn("[auth] unmapped error:", code, message);
  return fallback;
}
