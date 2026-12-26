import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar, ActivityIndicator } from "react-native";
import KeyboardAwareScrollView from "../components/KeyboardAwareScrollView";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { TextInput, Toast } from "../../components";
import { ArrowLeft } from "lucide-react-native";
import { colors, font, radius } from "../theme";
import { useNavigation } from "@react-navigation/native";
import { resetPassword } from "../auth/firebaseAuthService";

const ForgotPasswordScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const [email, setEmail] = useState("");
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState<"success" | "error">("success");
  const [isLoading, setIsLoading] = useState(false);

  const showGenericSuccess = () => {
    setToastType("success");
    setToastMessage("If an account exists with this email address, you will receive a password reset link.");
    setShowToast(true);
  };

  const handleSendEmail = async () => {
    if (!email) { setToastMessage("Please enter your email address"); setToastType("error"); setShowToast(true); return; }
    setIsLoading(true);
    try {
      await resetPassword(email.trim());
      showGenericSuccess();
    } catch (err: any) {
      // Same answer whether or not the email has an account, so nobody can
      // use this screen to find out which emails are registered.
      if (err?.code === "auth/user-not-found") {
        showGenericSuccess();
      } else {
        setToastType("error");
        setToastMessage(
          err?.code === "auth/invalid-email"
            ? "Invalid email address"
            : err?.code === "auth/network-request-failed"
              ? "No connection. Check your internet and try again."
              : "Couldn't send the reset email. Please try again.",
        );
        setShowToast(true);
      }
    } finally { setIsLoading(false); }
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <Toast visible={showToast} message={toastMessage} onHide={() => setShowToast(false)} type={toastType} />
      <View style={styles.flex}>
        <KeyboardAwareScrollView contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 32 }]} showsVerticalScrollIndicator={false}>
          <Text style={styles.pageTitle}>Reset password</Text>
          <Text style={styles.statement}>We'll send you a link to reset your password.</Text>

          <View style={styles.form}>
            <Text style={styles.label}>Email address</Text>
            <TextInput
              placeholder="Enter your email"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleSendEmail}
              disabled={isLoading}
              activeOpacity={0.85}
            >
              {isLoading ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Text style={styles.primaryBtnText}>Send reset email</Text>}
            </TouchableOpacity>
          </View>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.backRow} onPress={() => navigation.navigate("Login")} activeOpacity={0.7}>
              <ArrowLeft size={16} color={colors.textSecondary} strokeWidth={1.5} />
              <Text style={styles.backText}>Back to sign in</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAwareScrollView>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 8 },

  pageTitle: { fontSize: 28, lineHeight: 34, fontFamily: font.medium, color: colors.text },
  statement: { fontSize: 15, lineHeight: 22, fontFamily: font.regular, color: colors.textSecondary, marginTop: 4 },

  form: { marginTop: 32 },
  label: { fontSize: 14, lineHeight: 20, fontFamily: font.medium, color: colors.textSecondary, marginBottom: 8 },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: radius.md,
    backgroundColor: colors.raised,
    color: colors.text,
    fontSize: 15,
    fontFamily: font.regular,
  },

  primaryBtn: { height: 48, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", marginTop: 4 },
  primaryBtnText: { color: colors.onAccent, fontFamily: font.medium, fontSize: 15, lineHeight: 22 },
  btnDisabled: { opacity: 0.5 },

  footer: { justifyContent: "center", alignItems: "center", marginTop: "auto", paddingVertical: 24 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  backText: { color: colors.text, fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
});

export default ForgotPasswordScreen;
