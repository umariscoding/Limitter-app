import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from "react-native";
import { useUser } from "../context/UserContext";
import { signInWithGoogle } from "../auth/firebaseAuthService";
import { logAnalyticsEvent } from "../services/analyticsService";
import { friendlyAuthMessage } from "../auth/authErrors";
import { colors, font, radius } from "../theme";

interface Props {
  label: string;
  onError: (message: string) => void;
  // Fires as soon as the user taps, so the host screen can clear stale errors.
  onStart?: () => void;
  // Counts the tap as the start of signup in the funnel (signup screen only).
  trackAsSignup?: boolean;
}

const GoogleSignInButton: React.FC<Props> = ({ label, onError, onStart, trackAsSignup }) => {
  const { setAccountData } = useUser();
  const [busy, setBusy] = useState(false);

  const handlePress = async () => {
    onStart?.();
    if (trackAsSignup) logAnalyticsEvent("signup_started", { method: "google" });
    setBusy(true);
    try {
      const result = await signInWithGoogle();
      if (result) setAccountData(result.accountData);
    } catch (err: any) {
      if (err?.code === "IN_PROGRESS") return;
      onError(friendlyAuthMessage(
        err,
        "Couldn't sign in with Google. Check that a Google account is added on this phone, then try again.",
      ));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>or</Text>
        <View style={styles.dividerLine} />
      </View>
      <TouchableOpacity
        style={styles.button}
        onPress={handlePress}
        disabled={busy}
        activeOpacity={0.7}
      >
        {busy ? <ActivityIndicator size="small" color={colors.text} /> : <Text style={styles.buttonText}>{label}</Text>}
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  dividerRow: { flexDirection: "row", alignItems: "center", marginVertical: 16 },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.hairline },
  dividerText: { marginHorizontal: 12, color: colors.textMuted, fontSize: 13, lineHeight: 18, fontFamily: font.regular },
  button: {
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.raised,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: colors.text, fontFamily: font.medium, fontSize: 15, lineHeight: 22 },
});

export default GoogleSignInButton;
