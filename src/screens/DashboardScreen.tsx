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
  Modal,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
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
  RefreshCcw,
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

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, setAccountData, clearUser } = useUser();
  const { policies: limits, isLoading: loading, setPolicies: setLimits, setIsLoading: setLoading } = usePolicyContext();
  const { fetchPolicies } = usePolicyFetcher();
  const { deviceId } = useDeviceResolver(user?.uid, clearUser);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [showToast, setShowToast] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [planLimits, setPlanLimits] = useState<PlanLimits | null>(null);
  const [visibleCount, setVisibleCount] = useState(10);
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
    requestRequiredPermissions();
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

  const focusHandlerRef = React.useRef(() => { });
  focusHandlerRef.current = () => {
    if (!deviceId) return;
    const overriddenPackage = route?.params?.justOverriddenPackage as string | undefined;
    if (overriddenPackage) justOverriddenPackageRef.current = overriddenPackage;
    fetchLimits();
  };
  useEffect(() => {
    preloadInstalledApps();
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
    setRefreshing(true);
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
    setLockNowSheet({ visible: false, policy: null });
    setToastMessage(`Locked ${policy.target_label || policy.app_name || 'limit'}`);
    setShowToast(true);
  };

  const overridesLeft = user?.overrides_left ?? 0;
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
      <StatusBar barStyle="light-content" backgroundColor="#059669" />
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
        onCancel={() => setLockNowSheet({ visible: false, policy: null })}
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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFFFFF" />}
      >
        <LinearGradient colors={['#10B981', '#059669', '#0F172A']} style={[styles.headerGradient, { paddingTop: insets.top + 16 }]}>
          <View style={styles.headerRow}>
            <HamburgerButton onPress={() => setDrawerOpen(true)} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.greeting}>Welcome back,</Text>
              <Text style={styles.userName}>{user?.name || 'User'}</Text>
            </View>
          </View>

          <View style={styles.statsRow}>
            <TouchableOpacity style={styles.statCard} activeOpacity={0.85} onPress={() => navigation.navigate('SubscriptionPlansScreen')}>
              <View style={styles.statIconWrap}>
                <Zap size={16} color="#F59E0B" />
              </View>
              <Text style={styles.statValue}>{formatPlanName(user?.plan)}</Text>
              <Text style={styles.statLabel}>Plan</Text>
            </TouchableOpacity>

            <View style={styles.statCard}>
              <View style={styles.statIconWrap}>
                <Shield size={16} color="#10B981" />
              </View>
              <Text style={styles.statValue}>{activeLimits.length}</Text>
              <Text style={styles.statLabel}>Limits</Text>
            </View>

            <View style={styles.statCard}>
              <View style={styles.statIconWrap}>
                <Clock size={16} color="#10B981" />
              </View>
              <Text style={styles.statValue}>{totalUsageText}</Text>
              <Text style={styles.statLabel}>Usage</Text>
            </View>
          </View>

          {blockedCount > 0 && (
            <View style={styles.alertBanner}>
              <AlertCircle size={16} color="#FEF2F2" />
              <Text style={styles.alertText}>{blockedCount} app{blockedCount > 1 ? 's' : ''} blocked</Text>
            </View>
          )}
        </LinearGradient>

        <View style={styles.body}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Active Limits</Text>
            <View style={styles.sectionActions}>
              <TouchableOpacity
                style={styles.refreshBtn}
                onPress={onRefresh}
                activeOpacity={0.8}
                disabled={refreshing}
              >
                {refreshing ? (
                  <ActivityIndicator size={16} color="#FFFFFF" />
                ) : (
                  <RefreshCcw size={16} color="#FFFFFF" />
                )}
              </TouchableOpacity>
              <TouchableOpacity style={styles.addBtn} onPress={handleOpenCreateModal} activeOpacity={0.8}>
                <PlusIcon size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>

          {loading && !refreshing ? (
            <View style={styles.inlineLoader}>
              <ActivityIndicator size="small" color="#10B981" />
              <Text style={styles.inlineLoaderText}>Loading limits...</Text>
            </View>
          ) : activeLimits.length === 0 ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIconWrap}>
                <Shield size={40} color="#CBD5E1" />
              </View>
              <Text style={styles.emptyTitle}>No active limits</Text>
              <Text style={styles.emptyDesc}>You currently have no running or blocked limits.</Text>
              <TouchableOpacity onPress={() => navigation.navigate('PoliciesScreen')} activeOpacity={0.8}>
                <LinearGradient colors={['#10B981', '#059669']} style={styles.emptyBtn}>
                  <PlusIcon size={16} color="#FFFFFF" />
                  <Text style={styles.emptyBtnText}>View Limits</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          ) : (
            <View>
              {activeLimits.slice(0, visibleCount).map((limit: any) => (
                <PolicyCard
                  key={limit.id}
                  limit={limit}
                  onOverride={handleOverride}
                  onLockNow={handleLockNow}
                />
              ))}
              {activeLimits.length > visibleCount && (
                <TouchableOpacity
                  style={styles.loadMoreBtn}
                  onPress={() => setVisibleCount(prev => prev + 10)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.loadMoreText}>
                    Load More ({activeLimits.length - visibleCount} remaining)
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <Text style={[styles.sectionTitle, { marginTop: 28, marginBottom: 12 }]}>Quick Actions</Text>
          <View style={styles.actionsGrid}>
            {[
              { icon: <Shield size={22} color="#10B981" />, title: 'My Limits', bg: '#F0FDF4', screen: 'PoliciesScreen' },
              { icon: <BarChart2 size={22} color="#10B981" />, title: 'Analytics', bg: '#ECFDF5', screen: 'AnalyticsScreen' },
              { icon: <Smartphone size={22} color="#059669" />, title: 'Devices', bg: '#F0F9FF', screen: 'ControlPlansScreen' },
              { icon: <Zap size={22} color="#F59E0B" />, title: 'Upgrade', bg: '#FFFBEB', screen: 'SubscriptionPlansScreen' },
            ].map(action => (
              <TouchableOpacity key={action.screen} style={[styles.actionTile, { backgroundColor: action.bg }]} onPress={() => navigation.navigate(action.screen)} activeOpacity={0.8}>
                {action.icon}
                <Text style={styles.actionTileText}>{action.title}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* The header gradient scrolls with content, so this fixed strip keeps
          the true status-bar row colored (not whatever's scrolled beneath
          it) regardless of scroll position — matches the gradient's top color. */}
      <View pointerEvents="none" style={[styles.statusBarFill, { height: insets.top }]} />

      <SideDrawer visible={drawerOpen} active="home" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  statusBarFill: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: '#10B981' },
  inlineLoader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 32, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E8ECF4' },
  inlineLoaderText: { color: '#64748B', fontSize: 14, fontFamily: "Inter_500Medium" },
  scrollContent: { paddingBottom: 20 },

  headerGradient: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  greeting: { fontSize: 14, color: 'rgba(255,255,255,0.7)', fontFamily: "Inter_500Medium" },
  userName: { fontSize: 24, fontFamily: "Inter_700Bold", color: '#FFFFFF', marginTop: 2 },

  statsRow: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 16, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  statIconWrap: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  statValue: { fontSize: 16, fontFamily: "Inter_600SemiBold", color: '#FFFFFF' },
  statLabel: { fontSize: 11, color: 'rgba(255,255,255,0.6)', fontFamily: "Inter_600SemiBold", marginTop: 2 },

  alertBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(239,68,68,0.2)', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, marginTop: 16 },
  alertText: { fontSize: 13, color: '#FEF2F2', fontFamily: "Inter_600SemiBold" },

  body: { padding: 20, marginTop: -12, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: '#F1F5F9' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontFamily: "Inter_700Bold", color: '#0F172A' },
  sectionActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  refreshBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#0F172A', alignItems: 'center', justifyContent: 'center', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 8, elevation: 4 },
  addBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#10B981', alignItems: 'center', justifyContent: 'center', shadowColor: '#10B981', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },

  emptyState: { alignItems: 'center', paddingVertical: 40, backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E8ECF4' },
  emptyIconWrap: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_700Bold", color: '#334155', marginBottom: 6 },
  emptyDesc: { fontSize: 13, fontFamily: "Inter_400Regular", color: '#94A3B8', textAlign: 'center', paddingHorizontal: 40, marginBottom: 20 },
  emptyBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 },
  emptyBtnText: { color: '#FFFFFF', fontFamily: "Inter_600SemiBold", fontSize: 14 },

  limitsScroll: { maxHeight: 380 },
  loadMoreBtn: { alignItems: 'center', backgroundColor: '#F0FDF4', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#BBF7D0', marginTop: 8 },
  loadMoreText: { color: '#059669', fontSize: 13, fontFamily: "Inter_600SemiBold" },

  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  actionTile: { width: '48%' as any, padding: 16, borderRadius: 16, alignItems: 'center', gap: 10, borderWidth: 1, borderColor: 'rgba(0,0,0,0.04)' },
  actionTileText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: '#334155' },
});
