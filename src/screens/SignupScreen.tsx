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
import { TextInput, Toast } from "../../components";
import { colors, font, radius } from "../theme";
import { useNavigation } from "@react-navigation/native";
import { signUp } from "../auth/firebaseAuthService";
import { logAnalyticsEvent } from "../services/analyticsService";
import GoogleSignInButton from "../components/GoogleSignInButton";
import { friendlyAuthMessage } from "../auth/authErrors";

const logo = require("../assets/logo.png");

const SignupScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  type FieldKey = "email" | "password" | "confirm" | "form";
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const setFieldError = (key: FieldKey, message: string) => setErrors({ [key]: message });
  const clearError = (key: FieldKey) => setErrors(prev => (prev[key] ? {} : prev));
  const [showToast, setShowToast] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const validatePassword = (pwd: string): string | null => {
    if (pwd.length < 8) return "Password must be at least 8 characters";
    if (!/[A-Z]/.test(pwd)) return "Password must include at least one uppercase letter";
    if (!/[a-z]/.test(pwd)) return "Password must include at least one lowercase letter";
    if (!/[0-9]/.test(pwd)) return "Password must include at least one number";
    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pwd)) return "Password must include at least one special character";
    return null;
  };

  const handleSignup = async () => {
    setErrors({});
    if (!email.trim()) { setFieldError("email", "Enter your email address"); return; }
    if (!password) { setFieldError("password", "Create a password"); return; }
    const passwordError = validatePassword(password);
    if (passwordError) { setFieldError("password", passwordError); return; }
    if (password !== confirmPassword) { setFieldError("confirm", "Passwords do not match"); return; }

    Keyboard.dismiss();
    setIsLoading(true);
    logAnalyticsEvent("signup_started");

    try {
      await signUp(email.trim(), password, name.trim() || email.split("@")[0]);
      setShowToast(true);
      setTimeout(() => { navigation.navigate("VerifyEmail", { email: email.trim(), password }); }, 1500);
    } catch (err: any) {
      const code = err?.code || "";
      if (code === "auth/email-already-in-use") setFieldError("email", "An account with this email already exists");
      else if (code === "auth/weak-password") setFieldError("password", "Password is too weak. Use 8 or more characters with upper and lower case letters, a number and a symbol.");
      else if (code === "auth/invalid-email") setFieldError("email", "Enter a valid email address");
      else setFieldError("form", friendlyAuthMessage(err, "Couldn't create your account. Please try again."));
    } finally { setIsLoading(false); }
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <Toast visible={showToast} message="Account created. Check your email to verify." onHide={() => setShowToast(false)} type="success" />
      <View style={styles.flex}>
        <KeyboardAwareScrollView contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 32 }]} showsVerticalScrollIndicator={false}>
          <View style={styles.brandRow}>
            <Image source={logo} style={styles.logoImg} resizeMode="contain" />
            <Text style={styles.appName}>Limitter</Text>
          </View>
          <Text style={styles.pageTitle}>Create account</Text>
          <Text style={styles.statement}>Set daily time limits on your apps and websites.</Text>

          <View style={styles.form}>
            <Text style={styles.label}>Name</Text>
            <TextInput placeholder="Enter your name" placeholderTextColor={colors.textMuted} style={styles.input} value={name} onChangeText={setName} autoCapitalize="words" />
            <Text style={styles.label}>Email address</Text>
            <TextInput placeholder="Enter your email" placeholderTextColor={colors.textMuted} style={styles.input} value={email} onChangeText={(v) => { setEmail(v); clearError("email"); }} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} error={errors.email} />
            <Text style={styles.label}>Password</Text>
            <TextInput placeholder="Create a password" placeholderTextColor={colors.textMuted} style={styles.input} value={password} onChangeText={(v) => { setPassword(v); clearError("password"); }} secureTextEntry error={errors.password} />
            <Text style={styles.label}>Confirm password</Text>
            <TextInput placeholder="Repeat your password" placeholderTextColor={colors.textMuted} style={styles.input} value={confirmPassword} onChangeText={(v) => { setConfirmPassword(v); clearError("confirm"); }} secureTextEntry error={errors.confirm} />
            {errors.form ? <Text style={styles.formError}>{errors.form}</Text> : null}

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleSignup}
              disabled={isLoading}
              activeOpacity={0.85}
            >
              {isLoading ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Text style={styles.primaryBtnText}>Create account</Text>}
            </TouchableOpacity>

            <GoogleSignInButton
              label="Sign up with Google"
              trackAsSignup
              onStart={() => setErrors({})}
              onError={(m: string) => setFieldError("form", m)}
            />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Already have an account? </Text>
            <TouchableOpacity onPress={() => navigation.navigate("Login")} activeOpacity={0.7}>
              <Text style={styles.footerLink}>Sign in</Text>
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

  primaryBtn: { height: 48, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", marginTop: 4 },
  primaryBtnText: { color: colors.onAccent, fontFamily: font.medium, fontSize: 15, lineHeight: 22 },
  btnDisabled: { opacity: 0.5 },

  footer: { flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: "auto", paddingVertical: 24 },
  footerText: { color: colors.textSecondary, fontSize: 14, lineHeight: 20, fontFamily: font.regular },
  footerLink: { color: colors.text, fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
});

export default SignupScreen;
