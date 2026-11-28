import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  ActivityIndicator,
  Platform,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useUser } from "../context/UserContext";
import { replaceDeviceAPI } from "../services/deviceService";
import {
  getOrCreateInstallationId,
  signOut as doSignOut,
} from "../auth/firebaseAuthService";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../config/firebase";
import { Smartphone, ArrowLeft, RefreshCw } from "lucide-react-native";
import { colors, font, radius } from "../theme";

interface ExistingDevice {
  deviceId: string;
  deviceName: string;
  platform: string;
  lastSeenAt: any;
}

function getDeviceInfo() {
  const constants = Platform.constants as any;
  const brand = constants?.Brand || constants?.brand || "";
  const model = constants?.Model || constants?.model || "";
  let deviceName = "Mobile Device";
  if (Platform.OS === "android" && brand && model) {
    const brandCap = brand.charAt(0).toUpperCase() + brand.slice(1).toLowerCase();
    deviceName = model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brandCap} ${model}`;
  } else if (Platform.OS === "ios") {
    deviceName = "iPhone";
  }
  return {
    platform: Platform.OS === "ios" ? "ios" : "android",
    deviceType: "phone",
    deviceName,
    osVersion: String(Platform.Version),
    appVersion: "1.0.0",
  };
}

export default function DeviceConflictScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { setAccountData } = useUser();
  const devices: ExistingDevice[] = Array.isArray(route?.params?.devices) ? route.params.devices : [];
  const emailParam: string = route?.params?.email || "";
  const passwordParam: string = route?.params?.password || "";
  const [replacing, setReplacing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleReplace = async (oldDeviceId: string) => {
    setError(null);
    setReplacing(true);
    try {
      await signInWithEmailAndPassword(auth, emailParam, passwordParam);
      const installationId = await getOrCreateInstallationId();
      const deviceInfo = getDeviceInfo();
      await replaceDeviceAPI(
        oldDeviceId,
        installationId,
        deviceInfo.platform,
        deviceInfo.deviceType,
        deviceInfo.deviceName,
        deviceInfo.osVersion,
        deviceInfo.appVersion,
      );
      const { refreshBootstrap } = await import("../services/bootstrapService");
      const accountData = await refreshBootstrap();
      setAccountData(accountData);
    } catch (err: any) {
      setError(err?.message || "Failed to replace device. Try again.");
    } finally {
      setReplacing(false);
    }
  };

  const handleBack = async () => {
    try {
      await doSignOut();
    } catch {}
    navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <View style={[styles.header, { paddingTop: insets.top + 32 }]}>
        <Text style={styles.pageTitle}>Device limit reached</Text>
        <Text style={styles.headerSub}>
          Your plan allows 1 device. Another device is already registered.
        </Text>
      </View>

      <View style={styles.content}>
        <Text style={styles.sectionTitle}>Registered device</Text>
        {devices.map((d) => (
          <View key={d.deviceId} style={styles.deviceCard}>
            <View style={styles.deviceIconCol}>
              <Smartphone size={18} color={colors.textSecondary} strokeWidth={1.5} />
            </View>
            <View style={styles.deviceInfo}>
              <Text style={styles.deviceName}>{d.deviceName}</Text>
              <Text style={styles.devicePlatform}>{d.platform}</Text>
            </View>
          </View>
        ))}

        <Text style={styles.helpText}>
          Lost your device? Replace it with this one. The old device will be signed out immediately.
        </Text>

        {error && <Text style={styles.errorText}>{error}</Text>}

        {devices.map((d) => (
          <TouchableOpacity
            key={`replace-${d.deviceId}`}
            style={[styles.replaceBtn, replacing && { opacity: 0.6 }]}
            disabled={replacing}
            onPress={() => handleReplace(d.deviceId)}
            activeOpacity={0.8}
          >
            {replacing ? (
              <ActivityIndicator color={colors.negative} size="small" />
            ) : (
              <>
                <RefreshCw size={16} color={colors.negative} strokeWidth={1.5} />
                <Text style={styles.replaceBtnText}>Replace with this device</Text>
              </>
            )}
          </TouchableOpacity>
        ))}

        <TouchableOpacity style={styles.backBtn} onPress={handleBack} activeOpacity={0.7}>
          <ArrowLeft size={16} color={colors.textSecondary} strokeWidth={1.5} />
          <Text style={styles.backBtnText}>Back to sign in</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingBottom: 24 },
  pageTitle: { fontSize: 28, lineHeight: 34, fontFamily: font.medium, color: colors.text },
  headerSub: { fontSize: 15, lineHeight: 22, fontFamily: font.regular, color: colors.textSecondary, marginTop: 4 },

  content: { paddingHorizontal: 20, flex: 1 },
  sectionTitle: { fontSize: 14, lineHeight: 20, fontFamily: font.medium, color: colors.textSecondary, marginBottom: 8 },
  deviceCard: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: colors.card, padding: 16, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.hairline, marginBottom: 12,
  },
  deviceIconCol: { width: 24, marginRight: 12, alignItems: "flex-start" },
  deviceInfo: { flex: 1 },
  deviceName: { fontSize: 15, lineHeight: 22, fontFamily: font.medium, color: colors.text },
  devicePlatform: { fontSize: 13, lineHeight: 18, fontFamily: font.regular, color: colors.textMuted, textTransform: "capitalize" },

  helpText: { fontSize: 15, lineHeight: 22, fontFamily: font.regular, color: colors.textSecondary, marginTop: 4, marginBottom: 20 },
  errorText: { fontSize: 14, lineHeight: 20, color: colors.negative, fontFamily: font.medium, marginBottom: 12 },

  replaceBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    height: 48, borderRadius: radius.md, marginBottom: 12,
    backgroundColor: colors.negativeSoft, borderWidth: 1, borderColor: colors.negativeLine,
  },
  replaceBtnText: { color: colors.negative, fontFamily: font.medium, fontSize: 15, lineHeight: 22 },

  backBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    height: 48, borderRadius: radius.md,
    backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairlineStrong,
  },
  backBtnText: { color: colors.text, fontFamily: font.medium, fontSize: 15, lineHeight: 22 },
});
