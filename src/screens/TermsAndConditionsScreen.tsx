import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { showAlert } from '../components/AppAlert';
import { colors, font, radius } from '../theme';

// Account-scoped storage key. Each account has its own acceptance state on
// this device — switching accounts on the same device shows the screen again.
export const termsAcceptedKey = (accountId: string) => `@limitter/terms_accepted/${accountId}`;

export async function isTermsAcceptedForAccount(accountId: string): Promise<boolean> {
  if (!accountId) return false;
  try {
    const raw = await AsyncStorage.getItem(termsAcceptedKey(accountId));
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return !!(parsed && parsed.accepted === true);
  } catch {
    return false;
  }
}

interface Props {
  accountId: string;
  onAccept: () => void;
}

const TERMS_SECTIONS: Array<{ title: string; body: string }> = [
  {
    title: '1. Acceptance of terms',
    body:
      'By installing and using Limitter, you agree to be bound by these Terms and Conditions. If you do not agree, please uninstall the app and discontinue use.',
  },
  {
    title: '2. Service description',
    body:
      'Limitter helps you set daily usage limits for apps and websites across your devices. The service syncs limits, usage, and lock state between your registered devices.',
  },
  {
    title: '3. Account & devices',
    body:
      'You must create an account to use Limitter. Each account may register multiple devices. You are responsible for keeping your credentials secure and for all activity on your account.',
  },
  {
    title: '4. Limits & overrides',
    body:
      'Once a daily limit is reached, the app or website is blocked until the next daily reset. To regain access early, you may use an override credit. Overrides are part of the paid product and may be subject to plan-specific quotas.',
  },
  {
    title: '5. Subscriptions & billing',
    body:
      'Paid plans grant additional override credits and features. Billing is handled by your platform store (Google Play / App Store). Plan changes and refunds follow the store\'s billing policies.',
  },
  {
    title: '6. Permissions',
    body:
      'Limitter requires Accessibility, Usage Stats, and Notification permissions to enforce limits on Android. These permissions are used solely to track and enforce the limits you create, and never to collect data unrelated to the service.',
  },
  {
    title: '7. Data & privacy',
    body:
      'We store account, device, policy, usage, and override data necessary to operate the service. We do not sell your data. Refer to the in-app Privacy section for full details on what is collected and how it is used.',
  },
  {
    title: '8. Acceptable use',
    body:
      'You agree not to attempt to bypass, tamper with, or reverse-engineer the limit enforcement mechanism, or to use the service in any way that violates applicable laws.',
  },
  {
    title: '9. Disclaimer',
    body:
      'Limitter is provided "as is" without warranties of any kind. We are not liable for any indirect or consequential losses arising from use of the service or from limits failing to enforce due to OS-level restrictions.',
  },
  {
    title: '10. Changes to terms',
    body:
      'We may update these Terms from time to time. Continued use of the app after an update constitutes acceptance of the revised Terms.',
  },
];

const TermsAndConditionsScreen: React.FC<Props> = ({ accountId, onAccept }) => {
  const insets = useSafeAreaInsets();
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleAccept = async () => {
    if (submitting) return;
    if (!agreed) {
      showAlert(
        'Agreement required',
        'Please tick the checkbox to confirm you have read and agree to the Terms & Conditions before continuing.',
      );
      return;
    }
    setSubmitting(true);
    try {
      await AsyncStorage.setItem(termsAcceptedKey(accountId), JSON.stringify({
        accepted: true,
        acceptedAtMs: Date.now(),
        accountId,
        version: 1,
      }));
      onAccept();
    } catch {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={s.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <View style={[s.header, { paddingTop: insets.top + 24 }]}>
        <Text style={s.pageTitle}>Terms & conditions</Text>
        <Text style={s.headerSubtitle}>
          Read and accept to start using Limitter
        </Text>
      </View>

      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator
      >
        {TERMS_SECTIONS.map((section, index) => (
          <View key={section.title} style={[s.section, index === 0 && s.sectionFirst]}>
            <Text style={s.sectionTitle}>{section.title}</Text>
            <Text style={s.sectionBody}>{section.body}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={s.footer}>
        <TouchableOpacity
          style={s.checkboxRow}
          activeOpacity={0.7}
          onPress={() => setAgreed(prev => !prev)}
        >
          <View style={[s.checkbox, agreed && s.checkboxChecked]}>
            {agreed && <Check size={16} color={colors.onAccent} strokeWidth={1.5} />}
          </View>
          <Text style={s.checkboxLabel}>
            I have read and agree to the Terms & Conditions
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleAccept}
          disabled={submitting}
          activeOpacity={0.85}
          style={[s.acceptBtn, submitting && s.acceptBtnDisabled]}
        >
          {submitting ? (
            <ActivityIndicator size="small" color={colors.onAccent} />
          ) : (
            <Text style={s.acceptBtnText}>Accept & continue</Text>
          )}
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
  },
  acceptBtnDisabled: { opacity: 0.5 },
  acceptBtnText: { color: colors.onAccent, fontFamily: font.medium, fontSize: 15, lineHeight: 22 },
});

export default TermsAndConditionsScreen;
