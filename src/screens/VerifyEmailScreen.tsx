import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, ActivityIndicator } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Toast } from "../../components";
import { colors, font, radius } from "../theme";
import axiosService from "../services/axiosService";
import { API } from "../config/config";

const VerifyEmailScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const email = route.params?.email || "";
  const [isResending, setIsResending] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState<"success" | "error">("success");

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
          Check your inbox and tap the link to verify your account. Once verified, you can sign in.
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
