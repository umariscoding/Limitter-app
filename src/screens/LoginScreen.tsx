import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Keyboard,
  StatusBar,
  Image, ActivityIndicator } from "react-native";
import KeyboardAwareScrollView from "../components/KeyboardAwareScrollView";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useUser } from "../context/UserContext";
import { signIn } from "../auth/firebaseAuthService";
import GoogleSignInButton from "../components/GoogleSignInButton";
import { friendlyAuthMessage } from "../auth/authErrors";
import { TextInput, Toast } from "../../components";
import { colors, font, radius } from "../theme";

const logo = require("../assets/logo.png");

const LoginScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { setAccountData } = useUser();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  type FieldKey = "email" | "password" | "form";
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const setFieldError = (key: FieldKey, message: string) => setErrors({ [key]: message });
  const clearError = (key: FieldKey) => setErrors(prev => (prev[key] ? {} : prev));
  const [showToast, setShowToast] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = async () => {
    setErrors({});
    if (!email.trim()) { setFieldError("email", "Enter your email address"); return; }
    if (!password) { setFieldError("password", "Enter your password"); return; }
    Keyboard.dismiss();
    setIsLoading(true);

    try {
      const { accountData } = await signIn(email.trim(), password);
      setAccountData(accountData);
      setShowToast(true);
    } catch (err: any) {
      const code = err?.code || "";
      const message = err?.message || "";
      if (code === "device/limit-reached") {
        navigation.navigate("DeviceConflict", { devices: err.devices || [], email: email.trim(), password });
        return;
      } else if (message.toLowerCase().includes("email not verified") || message.toLowerCase().includes("verification")) {
        navigation.navigate("VerifyEmail", { email: email.trim(), password });
        return;
      } else if (code === "auth/invalid-email") {
        setFieldError("email", "Enter a valid email address");
      } else if (code === "auth/invalid-credential" || code === "auth/wrong-password") {
        setFieldError("password", "Incorrect email or password");
      } else if (code === "auth/user-not-found") {
        setFieldError("email", "No account found with this email");
      } else if (code === "auth/too-many-requests") {
        setFieldError("form", "Too many attempts. Try again later.");
      } else {
        setFieldError("form", friendlyAuthMessage(err, "Couldn't sign in. Please try again."));
      }
    } finally { setIsLoading(false); }
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <Toast visible={showToast} message="Logged in successfully" onHide={() => setShowToast(false)} type="success" />
      <View style={styles.flex}>
        <KeyboardAwareScrollView contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 32 }]} showsVerticalScrollIndicator={false}>
          <View style={styles.brandRow}>
            <Image source={logo} style={styles.logoImg} resizeMode="contain" />
            <Text style={styles.appName}>Limitter</Text>
          </View>
          <Text style={styles.pageTitle}>Sign in</Text>
          <Text style={styles.statement}>Set daily time limits on your apps and websites.</Text>

          <View style={styles.form}>
            <Text style={styles.label}>Email address</Text>
            <TextInput
              placeholder="Enter your email"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              value={email}
              onChangeText={(v) => { setEmail(v); clearError("email"); }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              error={errors.email}
            />
            <Text style={styles.label}>Password</Text>
            <TextInput
              placeholder="Enter your password"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              value={password}
              onChangeText={(v) => { setPassword(v); clearError("password"); }}
              secureTextEntry
              error={errors.password}
            />
            {errors.form ? <Text style={styles.formError}>{errors.form}</Text> : null}

            <TouchableOpacity
              style={styles.forgotContainer}
              onPress={() => navigation.navigate("ForgotPassword")}
              activeOpacity={0.7}
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleLogin}
              disabled={isLoading}
              activeOpacity={0.85}
            >
              {isLoading ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Text style={styles.primaryBtnText}>Sign in</Text>}
            </TouchableOpacity>

            <GoogleSignInButton
              label="Continue with Google"
              onStart={() => setErrors({})}
              onError={(m: string) => setFieldError("form", m)}
            />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Don't have an account? </Text>
            <TouchableOpacity onPress={() => navigation.navigate("Signup")} activeOpacity={0.7}>
              <Text style={styles.footerLink}>Create one</Text>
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

  brandRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 32 },
  logoImg: { width: 48, height: 48, borderRadius: radius.md },
  appName: { fontSize: 17, lineHeight: 24, fontFamily: font.medium, color: colors.text },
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
  formError: { fontSize: 13, lineHeight: 18, fontFamily: font.regular, color: colors.negative, marginBottom: 12 },
  forgotContainer: { alignSelf: "flex-end", marginTop: -4, marginBottom: 20, paddingVertical: 4 },
  forgotText: { color: colors.textSecondary, fontFamily: font.medium, fontSize: 13, lineHeight: 18 },

  primaryBtn: { height: 48, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  primaryBtnText: { color: colors.onAccent, fontFamily: font.medium, fontSize: 15, lineHeight: 22 },
  btnDisabled: { opacity: 0.5 },

  footer: { flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: "auto", paddingVertical: 24 },
  footerText: { color: colors.textSecondary, fontSize: 14, lineHeight: 20, fontFamily: font.regular },
  footerLink: { color: colors.text, fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
});

export default LoginScreen;
