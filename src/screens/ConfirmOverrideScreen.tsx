import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { ChevronLeft, ChevronRight, Clock, Shield } from 'lucide-react-native';
import { overrideConfig, overrideLabels } from '../data/appData';
import { getRandomNudge } from '../data/nudges';
import { useUser } from '../context/UserContext';
import { usePolicyContext } from '../context/PolicyContext';
import { usePolicyFetcher } from '../hooks/usePolicyFetcher';
import { useDeviceResolver } from '../hooks/useDeviceResolver';
import { grantTemporaryOverrideAccess, grantTemporaryWebsiteOverride } from '../services/appBlockerService';
import { useOverrideAPI, getOverrideBalanceAPI, type OverrideBalanceResponse } from '../services/overrideService';
import { showAlert } from '../components/AppAlert';
import { formatPlanName } from '../utils/planRules';
import { colors, font, radius, tabular } from '../theme';

export default function ConfirmOverrideScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, updateUser, clearUser } = useUser();
  const { policies } = usePolicyContext();
  const { fetchPolicies } = usePolicyFetcher();
  const { deviceId } = useDeviceResolver(user?.uid, clearUser);
  const limitId = route?.params?.limitId;
  const packageName = route?.params?.packageName;
  const appNameFromRoute = route?.params?.appName;
  const targetType = route?.params?.targetType as string || 'app';

  const [isLoading, setIsLoading] = useState(false);
  const [balance, setBalance] = useState<OverrideBalanceResponse | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(true);
  const [nudge] = useState(getRandomNudge);

  useEffect(() => {
    setBalanceLoading(true);
    getOverrideBalanceAPI()
      .then(data => setBalance(data))
      .catch(() => setBalance(null))
      .finally(() => setBalanceLoading(false));
  }, []);

  const isUnlimited = balance?.unlimited === true;
  const totalAvailable = balance?.totalAvailable ?? 0;
  const hasCredits = isUnlimited || totalAvailable > 0;

  const handleConfirm = async () => {
    if (!user?.uid) { showAlert('Error', 'User not logged in'); return; }

    if (!hasCredits) {
      navigation.navigate('BuyOverrides');
      return;
    }

    setIsLoading(true);
    try {
      if (!deviceId) { showAlert('Error', 'Unable to resolve your device.'); return; }

      let resolvedLimitId = limitId;
      if (!resolvedLimitId && packageName) {
        const matching = (Array.isArray(policies) ? policies : [])
          .filter((p: any) => (p.app_name || p.package_name || p.packageName) === packageName)
          .sort((a: any, b: any) => (b.created_at || 0) - (a.created_at || 0))[0];
        resolvedLimitId = matching?.id;
        if (!resolvedLimitId) await fetchPolicies();
      }

      if (!resolvedLimitId) { showAlert('Error', 'Unable to resolve limit for override'); return; }

      await useOverrideAPI(resolvedLimitId, deviceId);
      if (!isUnlimited) {
        updateUser({ overrides_left: Math.max(0, (totalAvailable ?? 0) - 1) });
      }

      if (packageName) {
        if (targetType === 'website') {
          await grantTemporaryWebsiteOverride(packageName, 5);
        } else {
          await grantTemporaryOverrideAccess(packageName, appNameFromRoute || packageName, 5);
        }
      }

      const overriddenKey = targetType === 'website' && packageName ? `website:${packageName}` : packageName;
      showAlert(overrideLabels.alertUnlockedTitle, 'Override applied successfully', [{
        text: 'OK',
        onPress: () => navigation.navigate('DashboardScreen', { refreshAt: Date.now(), justOverriddenPackage: overriddenKey || null }),
      }]);
    } catch (error: any) {
      const msg = error?.message || 'Failed to use override';
      const status = error?.response?.status;
      if (status === 402 || msg.toLowerCase().includes('no free override credits') || msg.toLowerCase().includes('no override credits')) {
        showAlert('No credits', 'You have no override credits remaining.', [
          { text: 'Buy credits', onPress: () => navigation.navigate('BuyOverrides') },
          { text: 'Cancel', style: 'cancel' },
        ]);
      } else {
        showAlert('Error', msg);
      }
    } finally { setIsLoading(false); }
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
          accessibilityLabel="Back"
        >
          <ChevronLeft size={18} color={colors.text} strokeWidth={1.5} />
        </TouchableOpacity>
        <Text style={styles.pageTitle}>Confirm override</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.overrideTitle}>{String(overrideConfig.overrideTitle)}</Text>
          <Text style={styles.overrideDesc}>{String(overrideConfig.overrideDescription)}</Text>

          <View style={styles.cardDivider} />

          {balanceLoading ? (
            <ActivityIndicator size="small" color={colors.accent} style={styles.loader} />
          ) : (
            <View style={styles.stateRow}>
              <View style={[styles.stateDot, { backgroundColor: hasCredits ? colors.accent : colors.negative }]} />
              <Text style={[styles.stateText, !hasCredits && { color: colors.negative }]}>
                {hasCredits ? `${totalAvailable} override${totalAvailable !== 1 ? 's' : ''} available` : 'No overrides available'}
              </Text>
            </View>
          )}

          <View style={styles.expirationRow}>
            <Clock size={16} color={colors.textMuted} strokeWidth={1.5} />
            <Text style={styles.expirationText}>{String(overrideConfig.expiresLabel)}</Text>
          </View>
        </View>

        {balance && (
          <View style={styles.detailCard}>
            <Text style={styles.detailTitle}>Override balance</Text>
            {[
              { label: 'Plan', value: formatPlanName(balance.planCode) },
              ...(isUnlimited
                ? [{ label: 'Overrides', value: 'Unlimited', color: colors.accent }]
                : [
                    ...(balance.freeOverridesPerMonth > 0 ? [{ label: 'Plan credits', value: `${balance.freeRemaining} / ${balance.freeOverridesPerMonth}` }] : []),
                    ...(balance.grantedCredits > 0 ? [{ label: 'Purchased', value: `${balance.grantedRemaining} / ${balance.grantedCredits}` }] : []),
                    { label: 'Total available', value: String(totalAvailable), color: totalAvailable > 0 ? colors.accent : colors.negative },
                  ]),
            ].map((row, i, arr) => (
              <View key={i} style={[styles.detailRow, i < arr.length - 1 && styles.detailRowBorder]}>
                <Text style={styles.detailLabel}>{row.label}</Text>
                <Text style={[styles.detailValue, row.color ? { color: row.color } : undefined]}>{row.value}</Text>
              </View>
            ))}
          </View>
        )}

        {hasCredits ? (
          <View style={styles.infoRow}>
            <Shield size={16} color={colors.textMuted} strokeWidth={1.5} />
            <Text style={styles.infoText}>{overrideLabels.noPaymentRequired}</Text>
          </View>
        ) : (
          <TouchableOpacity style={styles.upgradeBox} onPress={() => navigation.navigate('BuyOverrides')} activeOpacity={0.7}>
            <View style={styles.upgradeBody}>
              <Text style={styles.upgradeTitle}>Need more overrides?</Text>
              <Text style={styles.upgradeDesc}>Buy any number of overrides at $1.99 each</Text>
            </View>
            <ChevronRight size={16} color={colors.textMuted} strokeWidth={1.5} />
          </TouchableOpacity>
        )}

        <Text style={styles.nudgeText}>{"\u201C"}{nudge}{"\u201D"}</Text>

        <TouchableOpacity
          style={[styles.primaryBtn, (isLoading || !hasCredits) && styles.btnDisabled]}
          onPress={handleConfirm}
          disabled={isLoading || !hasCredits}
          activeOpacity={0.85}
        >
          {isLoading ? (
            <ActivityIndicator color={colors.onAccent} />
          ) : (
            <Text style={styles.primaryBtnText}>
              {hasCredits ? 'Confirm override' : 'Buy overrides'}
            </Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={() => navigation.goBack()}
          disabled={isLoading}
          activeOpacity={0.85}
        >
          <Text style={styles.secondaryBtnText}>Cancel</Text>
        </TouchableOpacity>

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingBottom: 16, minHeight: 44 },
  backButton: { width: 36, height: 36, borderRadius: radius.md, borderWidth: 1, borderColor: colors.hairlineStrong, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
  scrollContent: { paddingHorizontal: 20, paddingTop: 4 },

  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 20, borderWidth: 1, borderColor: colors.hairline, marginBottom: 12 },
  overrideTitle: { fontFamily: font.medium, fontSize: 17, lineHeight: 24, color: colors.text },
  overrideDesc: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 4 },
  cardDivider: { height: 1, backgroundColor: colors.hairline, marginVertical: 16 },
  loader: { alignSelf: 'flex-start', marginVertical: 4 },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stateDot: { width: 6, height: 6, borderRadius: 3 },
  stateText: { fontFamily: font.monoMedium, fontSize: 15, lineHeight: 22, color: colors.text, ...tabular },
  expirationRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  expirationText: { flex: 1, fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },

  detailCard: { backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4, borderWidth: 1, borderColor: colors.hairline, marginBottom: 12 },
  detailTitle: { fontFamily: font.medium, fontSize: 17, lineHeight: 24, color: colors.text, marginBottom: 4 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  detailRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  detailLabel: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  detailValue: { fontFamily: font.monoMedium, fontSize: 14, lineHeight: 20, color: colors.text, ...tabular },

  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, marginTop: 4, marginBottom: 12 },
  infoText: { flex: 1, fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textSecondary },

  upgradeBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 14, borderWidth: 1, borderColor: colors.hairline, marginBottom: 12 },
  upgradeBody: { flex: 1 },
  upgradeTitle: { fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  upgradeDesc: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 2 },

  nudgeText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted, textAlign: 'center', paddingHorizontal: 12, marginTop: 12, marginBottom: 24 },

  primaryBtn: { height: 48, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  btnDisabled: { opacity: 0.4 },
  primaryBtnText: { fontFamily: font.medium, fontSize: 15, color: colors.onAccent },
  secondaryBtn: { height: 48, borderRadius: radius.md, backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  secondaryBtnText: { fontFamily: font.medium, fontSize: 15, color: colors.text },
});
