import React, { useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { BaseButton } from "../../components";
import { useUser } from "../context/UserContext";
import { signInWithGoogle } from "../auth/firebaseAuthService";
import { logAnalyticsEvent } from "../services/analyticsService";
import { friendlyAuthMessage } from "../auth/authErrors";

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
      <BaseButton variant="outline" fullWidth onPress={handlePress} disabled={busy}>
        {busy ? "Opening Google..." : label}
      </BaseButton>
    </View>
  );
};

const styles = StyleSheet.create({
  dividerRow: { flexDirection: "row", alignItems: "center", marginVertical: 14 },
  dividerLine: { flex: 1, height: 1, backgroundColor: "#E2E8F0" },
  dividerText: { marginHorizontal: 12, color: "#94A3B8", fontSize: 13, fontFamily: "Inter_400Regular" },
});

export default GoogleSignInButton;
