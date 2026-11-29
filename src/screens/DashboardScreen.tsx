import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  ActivityIndicator,
  RefreshControl,
  Vibration,
  Modal,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  Plus as PlusIcon,
  AlertCircle,
  Shield,
  BarChart2,
  Clock,
  Smartphone,
  Zap,
  ChevronRight,
} from 'lucide-react-native';
import { preloadInstalledApps } from '../services/appListService';
import NoOverridesModal from '../components/NoOverridesModal';
import { useUser } from '../context/UserContext';
import { refreshBootstrap } from '../services/bootstrapService';
import { usePolicyContext } from '../context/PolicyContext';
import { usePolicyFetcher } from '../hooks/usePolicyFetcher';
import { useNativeTimerSync } from '../hooks/useNativeTimerSync';
import { useDeviceResolver } from '../hooks/useDeviceResolver';
import { useCreateLimit } from '../hooks/useCreateLimit';
import { useUsageReporter } from '../hooks/useUsageReporter';
import { updateBlockedApps } from '../services/appBlockerService';
import TimerDial from '../components/TimerDial';
import { formatUsageTime, friendlyName } from '../utils/policyMapper';
import { formatHHMMtoAMPM } from '../utils/timeWindow';
import { useDayStart } from '../hooks/useDayStart';
import { getOverrideBalanceAPI } from '../services/overrideService';
import DayStartSheet from '../components/DayStartSheet';
import { formatTotalUsageFromLimits } from '../helpers/helper';
import { getPlanLimits, canCreatePolicy, invalidatePlanCache, type PlanLimits } from '../services/planGuardService';
import { useLockStateSync } from '../hooks/useLockStateSync';
import { useResetSchedule } from '../hooks/useResetSchedule';
import { requestRequiredPermissions } from '../services/permissionsService';
import { getPolicyPackageKey } from '../utils/policyMapper';
import { formatPlanName } from '../utils/planRules';
import { Toast } from '../../components';
import CreateLimitModal from '../components/CreateLimitModal';
import PolicyCard from '../components/PolicyCard';
import LockNowSheet from '../components/LockNowSheet';
import SideDrawer from '../components/SideDrawer';
import HamburgerButton from '../components/HamburgerButton';
import type { UIPolicy } from '../utils/policyMapper';
import { cleanupStaleMarkers } from '../services/lockPolicyNow';
import AccessibilityDisclosureScreen from './AccessibilityDisclosureScreen';
import type { CreateLimitState } from '../hooks/useCreateLimit';
import { showAlert } from '../components/AppAlert';
import { colors, font, radius, tabular } from '../theme';

const HOME_LIMITS = 3;

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, setAccountData, clearUser } = useUser();
  const { policies: limits, isLoading, lastFetchedAt, setPolicies: setLimits, setIsLoading: setLoading } = usePolicyContext();
  // The policy context outlives a sign out, so after signing in again it can still say
  // "not loading" with an empty list, which showed the "No limits yet" screen for a moment.
  // Treat the screen as loading until a fetch has finished since it opened (or 8s pass,
  // so being offline never leaves a spinner forever).
  const openedAtRef = React.useRef(Date.now());
  const [loadGaveUp, setLoadGaveUp] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLoadGaveUp(true), 8000);
    return () => clearTimeout(t);
  }, []);
  const loadedThisSession = lastFetchedAt >= openedAtRef.current || loadGaveUp;
  const loading = isLoading || !loadedThisSession;
  const { fetchPolicies } = usePolicyFetcher();
  const { deviceId } = useDeviceResolver(user?.uid, clearUser);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [showToast, setShowToast] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [planLimits, setPlanLimits] = useState<PlanLimits | null>(null);
  const justOverriddenPackageRef = React.useRef<string | null>(null);
  const fetchInProgressRef = React.useRef(false);
  //new 
  const [noOverridesModal, setNoOverridesModal] = useState<{
    visible: boolean;
    appName: string;
  }>({ visible: false, appName: '' });
  const [lockNowSheet, setLockNowSheet] = useState<{
    visible: boolean;
    policy: UIPolicy | null;
  }>({ visible: false, policy: null });
  //new 
  const matchesLimitPackage = React.useRef(
    (item: any, packageName?: string) => {
      if (!packageName) return false;
      return getPolicyPackageKey(item) === String(packageName).trim().toLowerCase();
    },
  ).current;

  const {
    createLimit,
    needsAccessibilityDisclosure,
    onAccessibilityDisclosureComplete,
    onAccessibilityDisclosureDecline,
  } = useCreateLimit(
    user?.uid,
    deviceId,
    (label) => {
      setToastMessage(`Limit created for ${label}`);
      setShowToast(true);
      setShowCreateModal(false);
    },
    setLoading,
  );

  useEffect(() => {
    requestRequiredPermissions().catch(err =>
      console.error('[DashboardScreen] requestRequiredPermissions failed:', err),
    );
    cleanupStaleMarkers().catch(err =>
      console.error('[DashboardScreen] cleanupStaleMarkers failed:', err),
    );
  }, []);

  useNativeTimerSync(setLimits);
  useUsageReporter(limits, deviceId, user?.accountId);
  useLockStateSync(user?.accountId);
  const fetchLimits = async () => {
    if (!user?.uid || !deviceId) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (fetchInProgressRef.current) return;
    fetchInProgressRef.current = true;

    try {
      const overriddenPkg = justOverriddenPackageRef.current;
      if (overriddenPkg) justOverriddenPackageRef.current = null;

      const policiesPromise = fetchPolicies();
      const planPromise = getPlanLimits(true).then(data => setPlanLimits(data)).catch(() => {});
      await Promise.all([policiesPromise, planPromise]);
    } catch (err) {
      console.error('[DashboardScreen] fetchLimits failed:', err);
    } finally {
      fetchInProgressRef.current = false;
      setRefreshing(false);
    }
  };

  // Schedule a refetch at the next per-policy reset moment. Drift-free:
  // every fire computes a fresh absolute timestamp from each policy's
  // daily_reset_time_local. Backend cron does the actual reset; this hook
  // ensures the client picks up the fresh state without waiting for a manual
  // refresh.
  useResetSchedule(limits, fetchLimits);

  const totalUsageText = React.useMemo(() => formatTotalUsageFromLimits(limits), [limits]);

  const activeLimits = React.useMemo(
    () => limits.filter(l => l.status === 'active' || l.status === 'blocked'),
    [limits],
  );

  const existingTargetKeys = React.useMemo(() => {
    const keys = new Set<string>();
    for (const l of limits) {
      const key = getPolicyPackageKey(l);
      if (key) keys.add(key);
    }
    return keys;
  }, [limits]);

  const blockedCount = limits.filter(l => l.is_blocked).length;

  const { dayStart } = useDayStart();
  const [showDayStart, setShowDayStart] = useState(false);
  const isFreePlan = formatPlanName(user?.plan) === 'Free';


  // Today across all active limits, drawn on the dial. Mirrors PolicyCard: a manual
  // lock shows the frozen snapshot, a quota block counts as fully spent.
  const { dayUsed, dayTotal, dayFraction, dayState } = React.useMemo(() => {
    let used = 0;
    let total = 0;
    let quotaBlocked = false;
    let manualLocked = false;
    for (const l of activeLimits) {
      const max = Number(l.max_time_minutes) || 0;
      total += max;
      if (l.is_manual_locked) {
        manualLocked = true;
        used += Math.min((Number(l.manual_lock_snapshot_seconds) || 0) / 60, max);
      } else if (l.is_blocked || (max > 0 && Number(l.time_used_minutes) >= max)) {
        quotaBlocked = true;
        used += max;
      } else {
        used += Math.min(Number(l.time_used_minutes) || 0, max);
      }
    }
    const fraction = total > 0 ? used / total : 0;
    const state: 'ok' | 'warn' | 'blocked' = quotaBlocked ? 'blocked' : manualLocked || fraction >= 0.75 ? 'warn' : 'ok';
    return { dayUsed: used, dayTotal: total, dayFraction: fraction, dayState: state };
  }, [activeLimits]);

  const focusHandlerRef = React.useRef(() => { });
  focusHandlerRef.current = () => {
    if (!deviceId) return;
    const overriddenPackage = route?.params?.justOverriddenPackage as string | undefined;
    if (overriddenPackage) justOverriddenPackageRef.current = overriddenPackage;
    fetchLimits();
  };
  useEffect(() => {
    preloadInstalledApps().catch(() => {});
  }, []);
  const lastFetchRef = useRef(0);

  useEffect(() => {
    if (!deviceId) return;

    const now = Date.now();
    if (now - lastFetchRef.current < 2000) return;

    lastFetchRef.current = now;
    focusHandlerRef.current();

  }, [deviceId, route?.params?.refreshAt]);

  const onRefresh = async () => {
    try { Vibration.vibrate(12); } catch { /* haptics are best effort */ }
    setRefreshing(true);
    loadOverrideBalance();
    const bootstrapPromise = refreshBootstrap().then(data => setAccountData(data)).catch(() => {});
    const limitsPromise = fetchLimits();
    await Promise.all([bootstrapPromise, limitsPromise]);
  };

  const handleOpenCreateModal = () => {
    setShowCreateModal(true);

    canCreatePolicy().then(check => {
      setPlanLimits(check.limits);

      if (!check.allowed) {
        setShowCreateModal(false);
        showAlert('Plan Limit Reached', check.reason || 'Upgrade required', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Upgrade', onPress: () => navigation.navigate('SubscriptionPlansScreen') },
        ]);
      }
    }).catch(err => {
      // Plan check failed (offline etc.) — leave the sheet open; createLimit
      // re-validates and reports its own error on submit.
      console.warn('[DashboardScreen] canCreatePolicy failed:', err?.message || err);
    });
  };

  const handleCreateSubmit = async (state: CreateLimitState) => {
    const success = await createLimit(state);
    if (success) {
      invalidatePlanCache();
      await fetchLimits();
    }
  };

  const handleLockNow = React.useCallback((limit: UIPolicy) => {
    setLockNowSheet({ visible: true, policy: limit });
  }, []);

  const handleLockNowConfirmed = (policy: UIPolicy, _untilTs: number) => {
    // Don't refetch — onLocked only fires after RTDB has flipped is_blocked
    // for this policy in PolicyContext, so the UI is already up to date. RTDB
    // remains the single source of truth.
    setLockNowSheet(prev => ({ ...prev, visible: false }));
    setToastMessage(`Locked ${friendlyName(policy.target_label || policy.app_name, 'limit')}`);
    setShowToast(true);
  };

  // The real balance comes from the server. The number cached on the user can be a
  // plan default and disagree with what the override screen later reports.
  const [overrideBalance, setOverrideBalance] = useState<{ total: number; unlimited: boolean } | null>(null);
  const loadOverrideBalance = React.useCallback(() => {
    getOverrideBalanceAPI()
      .then((b) => setOverrideBalance({ total: Math.max(0, b?.totalAvailable ?? 0), unlimited: b?.unlimited === true }))
      .catch(() => { /* keep the last known value */ });
  }, []);
  useEffect(() => { loadOverrideBalance(); }, [loadOverrideBalance, route?.params?.refreshAt]);
  const overridesUnlimited = overrideBalance?.unlimited === true;
  const overridesLeft = overrideBalance ? (overridesUnlimited ? 9999 : overrideBalance.total) : (user?.overrides_left ?? 0);
  const handleOverride = React.useCallback((limit: any) => {
    const pkg = limit.app_name || limit.package_name || limit.packageName;
    const appName = limit.target_label || pkg;
    const targetType = limit.target_type || 'app';

    if (overridesLeft <= 0) {

      setNoOverridesModal({ visible: true, appName });
      return;
    }

    navigation.navigate('ConfirmOverrideScreen', {
      limitId: limit.id,
      packageName: pkg,
      appName,
      targetType,
    });
  }, [overridesLeft, navigation]);

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <Toast visible={showToast} message={toastMessage} onHide={() => setShowToast(false)} type="success" />
      <NoOverridesModal
        visible={noOverridesModal.visible}
        appName={noOverridesModal.appName}
        onBuyOverride={() => {
          setNoOverridesModal({ visible: false, appName: '' });
          navigation.navigate('BuyOverrides');
        }}
        onBuyPlan={() => {
          setNoOverridesModal({ visible: false, appName: '' });
          navigation.navigate('SubscriptionPlansScreen');
        }}
        onCancel={() => setNoOverridesModal({ visible: false, appName: '' })}
      />
      <CreateLimitModal
        visible={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSubmit={handleCreateSubmit}
        existingTargetKeys={existingTargetKeys}
        planLimits={planLimits}
      />
      <LockNowSheet
        visible={lockNowSheet.visible}
        policy={lockNowSheet.policy}
        onCancel={() => setLockNowSheet(prev => ({ ...prev, visible: false }))}
        onLocked={handleLockNowConfirmed}
      />
      <Modal
        visible={needsAccessibilityDisclosure}
        animationType="slide"
        presentationStyle="fullScreen"
      >
        <AccessibilityDisclosureScreen
          onComplete={onAccessibilityDisclosureComplete}
          onDecline={onAccessibilityDisclosureDecline}
        />
      </Modal>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.card} progressViewOffset={insets.top + 8} />}
      >
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <View style={styles.headerRow}>
            <HamburgerButton onPress={() => setDrawerOpen(true)} color={colors.text} />
            <Text style={styles.pageTitle}>Today</Text>
          </View>

          {activeLimits.length > 0 ? (
            <View style={styles.dialWrap}>
              <TimerDial fraction={dayFraction} state={dayState} size={232}>
                <Text style={styles.dialFigure}>{formatUsageTime(dayUsed)}</Text>
                <Text style={styles.dialCaption}>{`of ${formatUsageTime(dayTotal)} today`}</Text>
              </TimerDial>
            </View>
          ) : null}

          <View style={styles.metaRow}>
            <TouchableOpacity style={styles.metaItem} onPress={() => navigation.navigate('SubscriptionPlansScreen')} activeOpacity={0.6}>
              <Text style={styles.metaValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{formatPlanName(user?.plan)}</Text>
              <Text style={[styles.metaLabel, isFreePlan && styles.metaLabelAccent]}>{isFreePlan ? 'Upgrade plan' : 'Plan'}</Text>
            </TouchableOpacity>
            <View style={styles.metaDivider} />
            <TouchableOpacity style={styles.metaItem} onPress={() => navigation.navigate('PoliciesScreen')} activeOpacity={0.6}>
              <Text style={styles.metaValue}>{loadedThisSession ? activeLimits.length : '·'}</Text>
              <Text style={styles.metaLabel}>{blockedCount > 0 ? `Limits, ${blockedCount} blocked` : 'Limits'}</Text>
            </TouchableOpacity>
            <View style={styles.metaDivider} />
            <TouchableOpacity style={styles.metaItem} onPress={() => setShowDayStart(true)} activeOpacity={0.6}>
              <Text style={styles.metaValue}>{formatHHMMtoAMPM(dayStart.time).replace(':00 ', ' ')}</Text>
              <Text style={styles.metaLabel}>Day starts</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.body}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Limits</Text>
            <View style={styles.sectionActions}>
              <TouchableOpacity style={styles.addBtn} onPress={handleOpenCreateModal} activeOpacity={0.85}>
                <PlusIcon size={16} color={colors.onAccent} strokeWidth={1.5} />
                <Text style={styles.addBtnText}>New limit</Text>
              </TouchableOpacity>
            </View>
          </View>

          {loading && !refreshing ? (
            <View style={styles.inlineLoader}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text style={styles.inlineLoaderText}>Loading limits</Text>
            </View>
          ) : activeLimits.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>No limits yet</Text>
              <Text style={styles.emptyDesc}>Pick an app and set a daily limit. Limitter blocks it when time is up.</Text>
              <TouchableOpacity style={styles.emptyBtn} onPress={handleOpenCreateModal} activeOpacity={0.85}>
                <Text style={styles.emptyBtnText}>Create your first limit</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View>
              {activeLimits.slice(0, HOME_LIMITS).map((limit: any) => (
                <PolicyCard
                  key={limit.id}
                  limit={limit}
                  onOverride={handleOverride}
                  onLockNow={handleLockNow}
                />
              ))}
              <TouchableOpacity
                style={styles.manageBtn}
                onPress={() => navigation.navigate('PoliciesScreen')}
                activeOpacity={0.8}
              >
                <Text style={styles.manageBtnText}>
                  {activeLimits.length > HOME_LIMITS ? `Manage all ${activeLimits.length} limits` : 'Manage limits'}
                </Text>
                <ChevronRight size={16} color={colors.textMuted} strokeWidth={1.5} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.overridesRow}
                onPress={() => navigation.navigate('BuyOverrides')}
                activeOpacity={0.8}
              >
                <Text style={styles.overridesLabel}>Overrides</Text>
                <Text style={styles.overridesCount}>{overridesUnlimited ? 'Unlimited' : `${overridesLeft} left`}</Text>
                <View style={styles.overridesSpacer} />
                <Text style={styles.overridesBuy}>Buy more</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>

      <DayStartSheet visible={showDayStart} onClose={() => setShowDayStart(false)} />
      <SideDrawer visible={drawerOpen} active="home" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scrollContent: { paddingBottom: 32 },

  header: { paddingHorizontal: 20, paddingBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20, minHeight: 44 },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },

  dialWrap: { alignItems: 'center', paddingVertical: 8, marginBottom: 8 },
  dialFigure: { fontFamily: font.monoMedium, fontSize: 40, lineHeight: 46, color: colors.text, ...tabular },
  dialCaption: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: 2 },

  metaRow: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, paddingVertical: 14 },
  metaItem: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  metaDivider: { width: 1, backgroundColor: colors.hairline },
  metaValue: { fontFamily: font.monoMedium, fontSize: 18, lineHeight: 24, color: colors.text, ...tabular },
  metaLabelAccent: { fontFamily: font.medium, color: colors.accent },
  metaLabel: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted, marginTop: 2, textAlign: 'center' },

  body: { paddingHorizontal: 20, paddingTop: 24 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontFamily: font.medium, fontSize: 17, lineHeight: 24, color: colors.text },
  sectionActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: { width: 36, height: 36, borderRadius: radius.md, borderWidth: 1, borderColor: colors.hairlineStrong, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  addBtn: { height: 36, borderRadius: radius.md, backgroundColor: colors.accent, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  addBtnText: { fontFamily: font.medium, fontSize: 14, color: colors.onAccent },

  inlineLoader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 32, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline },
  inlineLoaderText: { fontFamily: font.regular, fontSize: 14, color: colors.textMuted },

  emptyState: { alignItems: 'flex-start', padding: 20, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline },
  emptyTitle: { fontFamily: font.medium, fontSize: 17, lineHeight: 24, color: colors.text },
  emptyDesc: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 4, marginBottom: 16 },
  emptyBtn: { height: 44, borderRadius: radius.md, backgroundColor: colors.accent, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  emptyBtnText: { fontFamily: font.medium, fontSize: 15, color: colors.onAccent },

  manageBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.hairlineStrong, backgroundColor: colors.card },
  overridesRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, marginTop: 10, paddingHorizontal: 16, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.hairline },
  overridesLabel: { fontFamily: font.medium, fontSize: 14, color: colors.text },
  overridesCount: { fontFamily: font.mono, fontSize: 13, color: colors.textMuted, ...tabular },
  overridesSpacer: { flex: 1 },
  overridesBuy: { fontFamily: font.medium, fontSize: 14, color: colors.accent },
  manageBtnText: { fontFamily: font.medium, fontSize: 14, color: colors.text },

  listCard: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 52, paddingHorizontal: 16 },
  listRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  listRowText: { flex: 1, fontFamily: font.medium, fontSize: 15, color: colors.text },
  listRowValue: { fontFamily: font.mono, fontSize: 13, color: colors.textMuted, ...tabular },
  listRowCta: { fontFamily: font.medium, fontSize: 13, color: colors.accent },
});
