import React, { useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, ActivityIndicator, AppState } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Toast } from "../../components";
import { colors, font, radius } from "../theme";
import axiosService from "../services/axiosService";
import { API } from "../config/config";
import { useUser } from "../context/UserContext";
import { auth } from "../config/firebase";
import { signInWithEmailAndPassword, signOut as fbSignOut } from "firebase/auth";
import { signIn } from "../auth/firebaseAuthService";

const CHECK_EVERY_MS = 4000;

const VerifyEmailScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const email = route.params?.email || "";
  // Kept in memory only, so the screen can notice the verification by itself.
  // Without it (older navigation paths) the screen still works with its buttons.
  const password: string = route.params?.password || "";
  const { setAccountData } = useUser();
  const finishedRef = useRef(false);
  const [isResending, setIsResending] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState<"success" | "error">("success");


  // Once the user taps the link in their email, move on to the app without
  // making them press anything. We sign in quietly, ask Firebase every few
  // seconds whether the email is verified, and do a normal sign-in when it is.
  useEffect(() => {
    if (!email || !password) return;
    let cancelled = false;
    let checking = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const finish = async () => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      try {
        // Start from signed out, so the app's auth listener sees a fresh sign-in
        // and loads the account exactly like it does after a normal login.
        await fbSignOut(auth);
        const { accountData } = await signIn(email, password);
        if (!cancelled) setAccountData(accountData);
      } catch (err: any) {
        finishedRef.current = false;
        if (cancelled) return;
        if (err?.code === "device/limit-reached") {
          navigation.navigate("DeviceConflict", { devices: err.devices || [], email, password });
        }
        // Any other error: stay here. The buttons below still work.
      }
    };

    const check = async () => {
      if (checking || finishedRef.current || cancelled) return;
      checking = true;
      try {
        if (!auth.currentUser) {
          await signInWithEmailAndPassword(auth, email, password);
        }
        await auth.currentUser?.reload();
        if (auth.currentUser?.emailVerified) await finish();
      } catch {
        // Offline or a temporary error: try again on the next round.
      } finally {
        checking = false;
      }
    };

    check();
    timer = setInterval(check, CHECK_EVERY_MS);
    // Check straight away when the user comes back from their mail app.
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") check(); });

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      sub.remove();
      // Leave nobody half signed in if they walk away unverified.
      if (!finishedRef.current) fbSignOut(auth).catch(() => {});
    };
  }, [email, password]);

  const handleResend = async () => {
    if (!email) return;
    setIsResending(true);
    try {
      await axiosService.post(API.ResendVerification, { email });
      setToastMessage("Verification email sent");
      setToastType("success");
      setShowToast(true);
    } catch (err: any) {
      setToastMessage(err?.message || "Failed to resend. Try again.");
      setToastType("error");
      setShowToast(true);
    } finally { setIsResending(false); }
  };

  return (
    <SafeAreaView style={s.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <Toast visible={showToast} message={toastMessage} onHide={() => setShowToast(false)} type={toastType} />

      <View style={[s.content, { paddingTop: insets.top + 32 }]}>
        <Text style={s.pageTitle}>Verify your email</Text>
        <Text style={s.subtitle}>We've sent a verification link to</Text>
        <Text style={s.email}>{email}</Text>
        <Text style={s.instructions}>
          Check your inbox and tap the link to verify your account. This screen will continue by itself once you are verified.
        </Text>

        <TouchableOpacity style={s.primaryBtn} onPress={() => navigation.navigate("Login")} activeOpacity={0.85}>
          <Text style={s.primaryBtnText}>Go to sign in</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={handleResend} disabled={isResending} activeOpacity={0.7} style={s.resendBtn}>
          {isResending ? (
            <ActivityIndicator size="small" color={colors.textSecondary} />
          ) : (
            <Text style={s.resendText}>Didn't receive it? Resend email</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20 },
  pageTitle: { fontSize: 28, lineHeight: 34, fontFamily: font.medium, color: colors.text, marginBottom: 8 },
  subtitle: { fontSize: 15, lineHeight: 22, fontFamily: font.regular, color: colors.textSecondary },
  email: { fontSize: 15, lineHeight: 22, fontFamily: font.medium, color: colors.text, marginTop: 4, marginBottom: 16 },
  instructions: { fontSize: 15, lineHeight: 22, fontFamily: font.regular, color: colors.textSecondary, marginBottom: 32 },
  primaryBtn: { height: 48, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  primaryBtnText: { color: colors.onAccent, fontFamily: font.medium, fontSize: 15, lineHeight: 22 },
  resendBtn: { height: 44, alignItems: "center", justifyContent: "center" },
  resendText: { color: colors.textSecondary, fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
});

export default VerifyEmailScreen;
