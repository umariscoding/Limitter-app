import BottomSheetModal from '../components/BottomSheetModal';
import DayStartSheet from '../components/DayStartSheet';
import { useDayStart } from '../hooks/useDayStart';
import { formatHHMMtoAMPM } from '../utils/timeWindow';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useUser } from '../context/UserContext';
import { usePolicyContext } from '../context/PolicyContext';
import { signOut, updateDisplayName, resetPassword } from '../auth/firebaseAuthService';
import { updateBlockedApps, stopAllTimers } from '../services/appBlockerService';
import { flushPendingUsage } from '../hooks/useUsageReporter';
import axiosService from '../services/axiosService';
import { API } from '../config/config';
import SideDrawer from '../components/SideDrawer';
import HamburgerButton from '../components/HamburgerButton';
import { showAlert } from '../components/AppAlert';
import { formatPlanName } from '../utils/planRules';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { colors, font, radius, tabular } from '../theme';
import {
  CreditCard,
  Smartphone,
  Shield,
  LogOut,
  ChevronRight,
  Zap,
  Pencil,
  Lock,
  User,
  Mail,
  Clock,
} from 'lucide-react-native';

interface ProfileData {
  user: { uid: string; email: string; displayName: string | null };
  account: { accountId: string; name: string; planCode: string; status: string };
  subscription: any;
  devices: { count: number; max: number | null; list: Array<{ deviceId: string; deviceName: string; platform: string }> };
  overrides: { freeRemaining: number; grantedRemaining: number; totalAvailable: number; totalUsedThisMonth: number; freeOverridesPerMonth: number };
  planLimits: { maxPolicies: number; currentPolicies: number; customTimers: boolean };
}

export default function SettingsScreen() {
  const keyboardHeight = useKeyboardHeight();
  const { dayStart } = useDayStart();
  const [showDayStart, setShowDayStart] = useState(false);
  const navigation = useNavigation<any>();
  const { clearUser, updateUser } = useUser();
  const { setPolicies } = usePolicyContext();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showEditName, setShowEditName] = useState(false);
  const [editNameValue, setEditNameValue] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const fetchProfile = async () => {
    try {
      const data: any = await axiosService.get<ProfileData>(API.AccountProfile);
      if (data && typeof data === 'object') {
        // Fill any section the API omitted so render never dereferences undefined.
        setProfile({
          ...data,
          user: data.user || { uid: '', email: '', displayName: null },
          account: data.account || { accountId: '', name: '', planCode: 'free', status: '' },
          devices: {
            ...(data.devices || {}),
            count: data.devices?.count ?? 0,
            max: data.devices?.max ?? null,
            list: Array.isArray(data.devices?.list) ? data.devices.list : [],
          },
          overrides: data.overrides || { freeRemaining: 0, grantedRemaining: 0, totalAvailable: 0, totalUsedThisMonth: 0, freeOverridesPerMonth: 0 },
          planLimits: data.planLimits || { maxPolicies: 0, currentPolicies: 0, customTimers: false },
        });
      } else {
        setProfile(null);
      }
    } catch { }
    finally { setLoading(false); setRefreshing(false); }
  };

  const fetchRef = useRef(fetchProfile);
  fetchRef.current = fetchProfile;
  useFocusEffect(React.useCallback(() => { fetchRef.current(); }, []));

  const onRefresh = () => { setRefreshing(true); fetchProfile(); };

  const handleEditName = () => {
    setEditNameValue(profile?.user.displayName || '');
    setShowEditName(true);
  };

  const handleSaveName = async () => {
    const trimmed = editNameValue.trim();
    if (!trimmed) { showAlert('Name required', 'Name cannot be empty'); return; }
    setSavingName(true);
    try {
      await updateDisplayName(trimmed);
      setProfile(prev => prev ? { ...prev, user: { ...prev.user, displayName: trimmed } } : prev);
      updateUser({ name: trimmed, displayName: trimmed })
      setShowEditName(false);
      showAlert('Name updated', 'Your name has been updated');
    } catch (err: any) {
      showAlert('Error', err?.message || 'Failed to update name');
    } finally { setSavingName(false); }
  };

  const handleResetPassword = () => {
    const email = profile?.user.email;
    if (!email) return;
    showAlert('Reset password', `We'll send a password reset link to ${email}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send', onPress: async () => {
          try {
            await resetPassword(email);
            showAlert('Email sent', 'Check your inbox for the password reset link.');
          } catch (err: any) {
            showAlert('Error', err?.message || 'Failed to send reset email');
          }
        }
      },
    ]);
  };

  const handleSignOut = () => {
    showAlert('Sign out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out', style: 'destructive', onPress: async () => {
          // Drain any in-flight usage (tick + Firestore flush) BEFORE wiping
          // native state. Without this, the last 0–14s of foreground usage
          // that lives only in useUsageReporter's in-memory session is lost,
          // and the next login hydrates from a stale backend snapshot.
          // Wrapped in try/catch so an offline / slow backend never blocks
          // logout; racing against a 5s timeout for the same reason.
          try {
            await flushPendingUsage(5000);
          } catch (err: any) {
            console.warn(`[SettingsScreen] usage flush on logout failed: ${err?.message || err}`);
          }
          try { await stopAllTimers(); } catch { }
          updateBlockedApps([]);
          setPolicies([]);
          try {
            await signOut();
          } catch (err: any) {
            console.warn(`[SettingsScreen] signOut failed: ${err?.message || err}`);
          }
          clearUser();
        }
      },
    ]);
  };

  const planCode = profile?.account.planCode || 'free';

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />

      <View style={styles.header}>
        <HamburgerButton onPress={() => setDrawerOpen(true)} color={colors.text} />
        <Text style={styles.pageTitle}>Settings</Text>
      </View>

      <DayStartSheet visible={showDayStart} onClose={() => setShowDayStart(false)} />

      <BottomSheetModal visible={showEditName} onRequestClose={() => setShowEditName(false)}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Edit name</Text>
            <TextInput
              value={editNameValue}
              onChangeText={setEditNameValue}
              placeholder="Your name"
              style={styles.input}
              autoFocus
              autoCapitalize="words"
              placeholderTextColor={colors.textMuted}
            />
            <View style={styles.sheetActions}>
              <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={() => setShowEditName(false)} activeOpacity={0.85}>
                <Text style={styles.btnSecondaryText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={handleSaveName} disabled={savingName} activeOpacity={0.85}>
                {savingName ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Text style={styles.btnPrimaryText}>Save</Text>}
              </TouchableOpacity>
            </View>
          </View>
      </BottomSheetModal>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.card} />}
      >
        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="small" color={colors.accent} />
          </View>
        ) : profile ? (
          <>
            <View style={styles.group}>
              <Row icon={User} label="Name" value={profile.user.displayName || 'User'} first />
              <Row icon={Mail} label="Email" value={profile.user.email} />
            </View>

            <Text style={styles.sectionLabel}>Overview</Text>
            <View style={styles.group}>
              <Row
                icon={Shield}
                label="Limits"
                value={`${profile.planLimits.currentPolicies}/${profile.planLimits.maxPolicies ?? '∞'}`}
                first
              />
              <Row
                icon={Smartphone}
                label="Devices"
                value={`${profile.devices.count}/${profile.devices.max === -1 ? '∞' : profile.devices.max}`}
              />
              <Row
                icon={Zap}
                label="Overrides"
                value={String(profile.overrides.freeOverridesPerMonth === -1 ? '∞' : profile.overrides.totalAvailable)}
                onPress={() => navigation.navigate('OverrideLogsScreen')}
              />
            </View>

            <Text style={styles.sectionLabel}>Account</Text>
            <View style={styles.group}>
              <Row icon={Pencil} label="Edit name" onPress={handleEditName} first />
              <Row icon={Lock} label="Reset password" onPress={handleResetPassword} />
            </View>

            <Text style={styles.sectionLabel}>Subscription</Text>
            <View style={styles.group}>
              <Row
                icon={CreditCard}
                label="Current plan"
                value={formatPlanName(planCode)}
                onPress={() => navigation.navigate('SubscriptionPlansScreen')}
                first
              />
            </View>

            {profile.devices.list.length > 0 && (
              <>
                <Text style={styles.sectionLabel}>Devices</Text>
                <View style={styles.group}>
                  {profile.devices.list.map((d, i) => (
                    <Row key={d.deviceId} icon={Smartphone} label={d.deviceName} value={d.platform} first={i === 0} />
                  ))}
                </View>
              </>
            )}

            <Text style={styles.sectionLabel}>Manage</Text>
            <View style={styles.group}>
              <Row icon={Zap} label="Overrides" onPress={() => navigation.navigate('OverrideLogsScreen')} first />
              <Row icon={Shield} label="Manage limits" onPress={() => navigation.navigate('PoliciesScreen')} />
              <Row icon={Clock} label="Day starts at" value={formatHHMMtoAMPM(dayStart.time)} onPress={() => setShowDayStart(true)} />
            </View>

            <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut} activeOpacity={0.85}>
              <LogOut size={18} color={colors.negative} strokeWidth={1.5} />
              <Text style={styles.signOutText}>Sign out</Text>
            </TouchableOpacity>
          </>
        ) : (
          <View style={styles.loadingWrap}>
            <Text style={styles.errorText}>Failed to load profile</Text>
            <TouchableOpacity style={[styles.btn, styles.btnSecondary, styles.retryBtn]} onPress={fetchProfile} activeOpacity={0.85}>
              <Text style={styles.btnSecondaryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      <SideDrawer visible={drawerOpen} active="settings" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

interface RowProps {
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  label: string;
  value?: string;
  onPress?: () => void;
  first?: boolean;
}

// One list row: fixed icon column, label, optional quiet value, chevron only when it navigates.
const Row = React.memo(function Row({ icon: Icon, label, value, onPress, first }: RowProps) {
  const content = (
    <>
      <View style={styles.rowIcon}>
        <Icon size={18} color={colors.textSecondary} strokeWidth={1.5} />
      </View>
      <Text style={styles.rowLabel} numberOfLines={1}>{label}</Text>
      {value ? <Text style={styles.rowValue} numberOfLines={1}>{value}</Text> : null}
      {onPress ? <ChevronRight size={16} color={colors.textMuted} strokeWidth={1.5} /> : null}
    </>
  );
  const rowStyle = [styles.row, !first && styles.rowBorder];
  if (!onPress) return <View style={rowStyle}>{content}</View>;
  return (
    <TouchableOpacity style={rowStyle} onPress={onPress} activeOpacity={0.6}>
      {content}
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, minHeight: 56 },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
  scrollContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 },
  loadingWrap: { alignItems: 'center', paddingTop: 60 },

  sectionLabel: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 24, marginBottom: 8, paddingHorizontal: 4 },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },

  row: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 52, paddingHorizontal: 16 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.hairline },
  rowIcon: { width: 20, alignItems: 'center' },
  rowLabel: { flex: 1, fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  rowValue: { flexShrink: 1, maxWidth: '55%', fontFamily: font.mono, fontSize: 14, lineHeight: 20, color: colors.textMuted, textAlign: 'right', ...tabular },

  signOutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, marginTop: 32, backgroundColor: colors.negativeSoft, borderRadius: radius.md, borderWidth: 1, borderColor: colors.negativeLine },
  signOutText: { fontFamily: font.medium, fontSize: 15, color: colors.negative },

  sheetOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.hairlineStrong, alignSelf: 'center', marginBottom: 16 },
  sheetTitle: { fontFamily: font.medium, fontSize: 17, lineHeight: 24, color: colors.text, marginBottom: 16 },
  input: { height: 48, borderWidth: 1, borderColor: colors.hairlineStrong, borderRadius: radius.md, paddingHorizontal: 16, fontSize: 15, fontFamily: font.regular, color: colors.text, backgroundColor: colors.raised, marginBottom: 20 },
  sheetActions: { flexDirection: 'row', gap: 12 },

  btn: { flex: 1, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: colors.accent },
  btnPrimaryText: { fontFamily: font.medium, fontSize: 15, color: colors.onAccent },
  btnSecondary: { backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline },
  btnSecondaryText: { fontFamily: font.medium, fontSize: 15, color: colors.text },

  errorText: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.textSecondary, marginBottom: 16 },
  retryBtn: { flex: 0, paddingHorizontal: 24 },
});
