import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Keyboard,
  StatusBar,
  Image,
} from "react-native";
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
  const [error, setError] = useState<string | null>(null);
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
    setError(null);
    if (!email || !password) { setError("Email and password are required"); return; }
    const passwordError = validatePassword(password);
    if (passwordError) { setError(passwordError); return; }
    if (password !== confirmPassword) { setError("Passwords do not match"); return; }

    Keyboard.dismiss();
    setIsLoading(true);
    logAnalyticsEvent("signup_started");

    try {
      await signUp(email.trim(), password, name.trim() || email.split("@")[0]);
      setShowToast(true);
      setTimeout(() => { navigation.navigate("VerifyEmail", { email: email.trim() }); }, 1500);
    } catch (err: any) {
      const code = err?.code || "";
      if (code === "auth/email-already-in-use") setError("An account with this email already exists");
      else if (code === "auth/weak-password") setError("Password is too weak. Use at least 8 characters with uppercase, lowercase, number, and special character.");
      else if (code === "auth/invalid-email") setError("Invalid email address");
      else setError(friendlyAuthMessage(err, "Couldn't create your account. Please try again."));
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
            <TextInput placeholder="Enter your email" placeholderTextColor={colors.textMuted} style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
            <Text style={styles.label}>Password</Text>
            <TextInput placeholder="Create a password" placeholderTextColor={colors.textMuted} style={styles.input} value={password} onChangeText={setPassword} secureTextEntry />
            <Text style={styles.label}>Confirm password</Text>
            <TextInput placeholder="Repeat your password" placeholderTextColor={colors.textMuted} style={[styles.input, error ? styles.inputError : null]} value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry error={error || undefined} />

            <TouchableOpacity
              style={[styles.primaryBtn, isLoading && styles.btnDisabled]}
              onPress={handleSignup}
              disabled={isLoading}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryBtnText}>{isLoading ? "Creating account..." : "Create account"}</Text>
            </TouchableOpacity>

            <GoogleSignInButton
              label="Sign up with Google"
              trackAsSignup
              onStart={() => setError(null)}
              onError={setError}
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
  appName: { fontSize: 17, lineHeight: 24, fontFamily: font.semibold, color: colors.text },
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
  inputError: { borderColor: colors.negative },

  primaryBtn: { height: 48, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", marginTop: 4 },
  primaryBtnText: { color: colors.onAccent, fontFamily: font.medium, fontSize: 15, lineHeight: 22 },
  btnDisabled: { opacity: 0.5 },

  footer: { flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: "auto", paddingVertical: 24 },
  footerText: { color: colors.textSecondary, fontSize: 14, lineHeight: 20, fontFamily: font.regular },
  footerLink: { color: colors.text, fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
});

export default SignupScreen;
