import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  AppState,
  type AppStateStatus,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LimitterModule } from '../config/nativeModules';
import { logAnalyticsEvent } from '../services/analyticsService';
import { checkPermissions } from '../services/permissionsService';
import { colors, font, radius } from '../theme';

const CONSENT_KEY = '@limitter/accessibility_disclosure_accepted';

export async function isAccessibilityDisclosureAccepted(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(CONSENT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return !!(parsed && parsed.accepted === true);
  } catch {
    return false;
  }
}

async function saveAcceptance(): Promise<void> {
  await AsyncStorage.setItem(
    CONSENT_KEY,
    JSON.stringify({ accepted: true, acceptedAtMs: Date.now() }),
  );
}

function waitForNextForeground(): Promise<void> {
  return new Promise((resolve) => {
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active') {
        sub.remove();
        resolve();
      }
    });
  });
}

async function openAndWaitForAccessibility(): Promise<boolean> {
  const waiter = waitForNextForeground();
  if (LimitterModule?.openAccessibilitySettings) {
    await LimitterModule.openAccessibilitySettings();
  }
  await waiter;
  const status = await checkPermissions();
  return status.accessibility;
}

interface Props {
  onComplete: (granted: boolean) => void;
  onDecline: () => void;
}

const AccessibilityDisclosureScreen: React.FC<Props> = ({ onComplete, onDecline }) => {
  const insets = useSafeAreaInsets();
  const [agreed, setAgreed] = useState(false);
  const [previouslyAccepted, setPreviouslyAccepted] = useState(false);

  useEffect(() => {
    logAnalyticsEvent('accessibility_viewed');
    isAccessibilityDisclosureAccepted().then(setPreviouslyAccepted);
  }, []);

  const handleAccept = async () => {
    if (!previouslyAccepted && !agreed) return;

    try {
      if (!previouslyAccepted) {
        try {
          await saveAcceptance();
        } catch (err) {
          console.warn('[AccessibilityDisclosure] failed to persist acceptance:', err);
        }
      }

      const granted = await openAndWaitForAccessibility();
      if (granted) logAnalyticsEvent('accessibility_granted');
      onComplete(granted);
    } catch (err) {
      console.warn('[AccessibilityDisclosure] enabling accessibility failed:', err);
      onComplete(false);
    }
  };

  const handleDecline = () => {
    logAnalyticsEvent('accessibility_declined');
    onDecline();
  };

  if (previouslyAccepted) {
    return (
      <SafeAreaView style={s.container} edges={['left', 'right', 'bottom']}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
        <View style={[s.header, { paddingTop: insets.top + 24 }]}>
          <Text style={s.pageTitle}>Accessibility service disabled</Text>
          <Text style={s.headerSubtitle}>
            Website limits require the Accessibility Service to be enabled
          </Text>
        </View>

        <View style={s.reEnableBody}>
          <Text style={[s.sectionBody, s.paragraph]}>
            You previously agreed to the Accessibility Service disclosure, but the service is currently disabled. Website time limits cannot work without it.
          </Text>
          <Text style={s.sectionBody}>
            Tap the button below to open settings and re-enable the Accessibility Service for Limitter.
          </Text>
        </View>

        <View style={s.footer}>
          <TouchableOpacity
            onPress={handleAccept}
            activeOpacity={0.85}
            style={s.acceptBtn}
          >
            <Text style={s.acceptBtnText}>Open settings & enable</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleDecline}
            activeOpacity={0.7}
            style={s.declineBtn}
          >
            <Text style={s.declineBtnText}>Not now</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <View style={[s.header, { paddingTop: insets.top + 24 }]}>
        <Text style={s.pageTitle}>Website monitoring disclosure</Text>
        <Text style={s.headerSubtitle}>
          Required before enabling website time limits
        </Text>
      </View>

      <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent} showsVerticalScrollIndicator>
        <View style={[s.section, s.sectionFirst]}>
          <Text style={s.sectionTitle}>What data does Limitter access?</Text>
          <Text style={s.sectionBody}>
            Limitter uses Android's Accessibility Service to read the URL (web address) displayed in your browser's address bar, and the position of the browser window on your screen. This is the only data accessed through this permission. Limitter does not read page content, passwords or messages.
          </Text>
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>How is this data used?</Text>
          <Text style={s.sectionBody}>
            The URLs are compared against the website time limits you have set. When your usage reaches a limit, Limitter shows a block message over that web page until the next daily reset or until you use an override credit. The address bar and other websites keep working. URLs are processed locally on your device and are not sent to any external server.
          </Text>
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>Is my data shared?</Text>
          <Text style={s.sectionBody}>
            No. Browser URLs accessed through the Accessibility Service are never shared with third parties, never uploaded, and never used for advertising, analytics, or any purpose other than enforcing the limits you create.
          </Text>
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>What if I decline?</Text>
          <Text style={s.sectionBody}>
            If you choose not to enable this permission, Limitter will still work for app-level time limits. Only website-specific limits require the Accessibility Service.
          </Text>
        </View>
      </ScrollView>

      <View style={s.footer}>
        <TouchableOpacity
          style={s.checkboxRow}
          activeOpacity={0.7}
          onPress={() => setAgreed((prev) => !prev)}
        >
          <View style={[s.checkbox, agreed && s.checkboxChecked]}>
            {agreed && <Check size={16} color={colors.onAccent} strokeWidth={1.5} />}
          </View>
          <Text style={s.checkboxLabel}>
            I understand and agree to enable the Accessibility Service for website monitoring
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleAccept}
          activeOpacity={0.85}
          disabled={!agreed}
          style={[s.acceptBtn, !agreed && s.acceptBtnDisabled]}
        >
          <Text style={s.acceptBtnText}>Agree & enable</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleDecline}
          activeOpacity={0.7}
          style={s.declineBtn}
        >
          <Text style={s.declineBtnText}>No thanks</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingBottom: 16 },
  pageTitle: { fontSize: 28, lineHeight: 34, fontFamily: font.medium, color: colors.text },
  headerSubtitle: { fontSize: 15, lineHeight: 22, fontFamily: font.regular, color: colors.textSecondary, marginTop: 4 },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 16 },
  reEnableBody: { flex: 1, paddingHorizontal: 20, paddingTop: 8 },
  paragraph: { marginBottom: 16 },
  section: {
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  sectionFirst: { borderTopWidth: 0, paddingTop: 8 },
  sectionTitle: { fontSize: 15, lineHeight: 22, fontFamily: font.medium, color: colors.text, marginBottom: 4 },
  sectionBody: { fontSize: 15, lineHeight: 22, fontFamily: font.regular, color: colors.textSecondary },

  footer: {
    backgroundColor: colors.bg,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginBottom: 8 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  checkboxChecked: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkboxLabel: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text, fontFamily: font.regular },
  acceptBtn: {
    height: 48,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  acceptBtnDisabled: { opacity: 0.5 },
  acceptBtnText: { color: colors.onAccent, fontFamily: font.medium, fontSize: 15, lineHeight: 22 },
  declineBtn: {
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.raised,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineBtnText: { color: colors.text, fontFamily: font.medium, fontSize: 15, lineHeight: 22 },
});

export default AccessibilityDisclosureScreen;
