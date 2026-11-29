import {
  GoogleAuthProvider,
  signInWithCredential,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut as fbSignOut,
  onAuthStateChanged as fbOnAuthStateChanged,
  updateProfile,
  type User,
} from "firebase/auth";
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import { auth } from "../config/firebase";
import axiosService from "../services/axiosService";
import { API, GOOGLE_WEB_CLIENT_ID } from "../config/config";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const INSTALLATION_ID_KEY = "@limitter_installation_id";

export async function getOrCreateInstallationId(): Promise<string> {
  let id = await AsyncStorage.getItem(INSTALLATION_ID_KEY);
  if (!id) {
    id =
      Date.now().toString(36) +
      Math.random().toString(36).substring(2, 10);
    await AsyncStorage.setItem(INSTALLATION_ID_KEY, id);
  }
  return id;
}

function getDeviceName(): string {
  if (Platform.OS === "android") {
    const constants = Platform.constants as any;
    const brand = constants?.Brand || constants?.brand || "";
    const model = constants?.Model || constants?.model || "";
    if (brand && model) {
      const brandCap = brand.charAt(0).toUpperCase() + brand.slice(1).toLowerCase();
      return model.toLowerCase().startsWith(brand.toLowerCase())
        ? model
        : `${brandCap} ${model}`;
    }
    return "Android Phone";
  }
  return "iPhone";
}

function getDeviceInfo() {
  return {
    platform: Platform.OS === "ios" ? ("ios" as const) : ("android" as const),
    deviceType: "phone" as const,
    deviceName: getDeviceName(),
    osVersion: String(Platform.Version),
    appVersion: "1.0.0",
  };
}

export async function signUp(
  email: string,
  password: string,
  displayName: string,
) {
  const credential = await createUserWithEmailAndPassword(auth, email, password);

  if (displayName) {
    await updateProfile(credential.user, { displayName });
  }

  const installationId = await getOrCreateInstallationId();
  const deviceInfo = getDeviceInfo();

  try {
    await axiosService.post(API.SetupAccount, {
      email,
      displayName,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      device: { installationId, ...deviceInfo },
    });
  } catch (setupError) {
    try {
      await credential.user.delete();
    } catch { /* surface the original setup error */ }
    throw setupError;
  }

  await sendVerificationEmail(credential.user);
  await fbSignOut(auth);

  return { firebaseUser: null, accountData: null };
}

// Asks our backend to send the verification email (branded, with a button, and a
// link that verifies on open). If that fails for any reason, fall back to Firebase's
// own email so the user is never left without a way to verify.
async function sendVerificationEmail(user: User) {
  try {
    await axiosService.post(API.ResendVerification, { email: user.email });
  } catch {
    await sendEmailVerification(user);
  }
}

export async function signIn(email: string, password: string) {
  const credential = await signInWithEmailAndPassword(auth, email, password);

  if (!credential.user.emailVerified) {
    await sendVerificationEmail(credential.user);
    await fbSignOut(auth);
    const err: any = new Error("Email not verified. We've sent a verification link to your email.");
    err.code = "auth/email-not-verified";
    throw err;
  }

  return completeSignIn(credential.user, email);
}

async function completeSignIn(user: User, email: string) {
  const installationId = await getOrCreateInstallationId();
  const deviceInfo = getDeviceInfo();

  let accountData: any;
  try {
    accountData = await axiosService.post(API.SetupAccount, {
      email,
      displayName: user.displayName || email.split("@")[0],
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      device: { installationId, ...deviceInfo },
    });
  } catch (setupErr: any) {
    const errorCode = setupErr?.response?.data?.errorCode;
    if (errorCode === "DEVICE_LIMIT_REACHED") {
      const devices = setupErr?.response?.data?.devices || [];
      await fbSignOut(auth);
      const err: any = new Error(setupErr?.response?.data?.message || "Device limit reached");
      err.code = "device/limit-reached";
      err.devices = devices;
      throw err;
    }
    throw setupErr;
  }

  return { firebaseUser: user, accountData };
}

// Google accounts come back already email-verified, so there is no verify-email
// step. The same call creates the account for a new user and signs in an
// existing one: the backend's setup-account is idempotent. Returns null when
// the user dismisses the Google sheet.
export async function signInWithGoogle() {
  GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

  const result = await GoogleSignin.signIn();
  if (result.type !== "success") return null;

  const idToken = result.data.idToken;
  if (!idToken) {
    const err: any = new Error("Google did not return an ID token");
    err.code = "auth/google-no-token";
    throw err;
  }

  const credential = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
  const email = credential.user.email;
  if (!email) {
    await fbSignOut(auth);
    const err: any = new Error("Your Google account has no email address");
    err.code = "auth/google-no-email";
    throw err;
  }

  return completeSignIn(credential.user, email);
}

export async function bootstrap() {
  return await axiosService.get<any>(API.Bootstrap);
}

export async function getIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken(true);
}

const SESSION_STORAGE_KEYS = [
  "@limitter_current_device_id",
  "@limitter_cached_policies",
  "limitter_unflushed_sessions",
  "@limitter_usage_queue",
];

export async function clearSessionData() {
  try {
    await AsyncStorage.multiRemove(SESSION_STORAGE_KEYS);
  } catch { /* best effort — sign-out must still proceed */ }
}

export async function signOut() {
  try {
    await axiosService.post(API.Logout);
  } catch { /* silenced */ }
  await clearSessionData();
  await fbSignOut(auth);
}

export async function updateDisplayName(name: string) {
  const user = auth.currentUser;
  if (!user) throw new Error("Not authenticated");
  // Firestore is the durable source of truth (CLAUDE.md §2.2). Persist there
  // first so that the profile endpoint — which reads from Firestore — returns
  // the new name on refresh. Firebase Auth is updated afterwards to keep the
  // auth-provider record in sync for any consumer that reads user.displayName
  // directly (tokens, ID claims, etc.).
  await axiosService.patch(API.AccountProfile, { displayName: name });
  await updateProfile(user, { displayName: name });
}

export async function resetPassword(email: string) {
  await sendPasswordResetEmail(auth, email);
}

export function onAuthStateChanged(callback: (user: User | null) => void) {
  return fbOnAuthStateChanged(auth, callback);
}
