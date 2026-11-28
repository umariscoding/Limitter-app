import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  Modal,
  TextInput as RNTextInput,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useUser } from '../context/UserContext';
import { usePolicyContext } from '../context/PolicyContext';
import { usePolicyFetcher } from '../hooks/usePolicyFetcher';
import { updatePolicyAPI, archivePolicyAPI, lockNowAPI } from '../services/policyService';
import { invalidatePlanCache, getPlanLimits } from '../services/planGuardService';
import { startAppBlockerService } from '../services/appBlockerService';
import SideDrawer from '../components/SideDrawer';
import HamburgerButton from '../components/HamburgerButton';
import { Pencil, Trash2, X, AlertTriangle, Lock } from 'lucide-react-native';
import AppIcon from '../components/AppIcon';
import { colors, font, radius, tabular } from '../theme';
import {
  isValidHHMM,
  formatHHMMtoAMPM,
} from '../utils/timeWindow';
import {
  formatUsageTime,
  formatLimitTime,
  formatRemainingTime,
  type UIPolicy,
} from '../utils/policyMapper';
import { showAlert } from '../components/AppAlert';
import TimeOfDayPicker from '../components/TimeOfDayPicker';

export default function PoliciesScreen() {
  const navigation = useNavigation<any>();
  const { user } = useUser();
  const { policies, isLoading: loading, setPolicies } = usePolicyContext();
  const { fetchPolicies } = usePolicyFetcher();

  const [refreshing, setRefreshing] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<UIPolicy | null>(null);
  const [editLimitValue, setEditLimitValue] = useState('');
  const [editLabel, setEditLabel] = useState('');
  const [editResetTime, setEditResetTime] = useState('00:00');
  const [editError, setEditError] = useState<string | null>(null);
  const [editLoading, setEditLoading] = useState(false);

  const [lockModalVisible, setLockModalVisible] = useState(false);
  const [lockingPolicy, setLockingPolicy] = useState<UIPolicy | null>(null);
  const [lockError, setLockError] = useState<string | null>(null);
  const [lockLoading, setLockLoading] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  // null while unknown; treated as "custom timers allowed" until it resolves,
  // matching Create Limit's default so the field isn't wrongly locked on a
  // slow fetch — handleEditSave re-checks the resolved value before saving.
  const [customTimersAllowed, setCustomTimersAllowed] = useState<boolean | null>(null);

  const fetchRef = useRef(fetchPolicies);
  fetchRef.current = fetchPolicies;

  const hasFetchedRef = useRef(false);
  useEffect(() => {
    if (hasFetchedRef.current) return;

    hasFetchedRef.current = true;
    fetchRef.current();
    getPlanLimits().then(limits => setCustomTimersAllowed(limits.customTimers)).catch(() => {});
  }, []);

  useEffect(() => {
    if (policies.length === 0) return;

    const now = Date.now();
    let nearest = Infinity;

    for (const p of policies) {
      if (p.next_reset_at_ms > now && p.next_reset_at_ms < nearest) {
        nearest = p.next_reset_at_ms;
      }
      if (p.blocked_until_timestamp > now && p.blocked_until_timestamp < nearest) {
        nearest = p.blocked_until_timestamp;
      }
    }

    if (!Number.isFinite(nearest)) return;

    const delay = nearest - now + 2000;
    const timer = setTimeout(() => {
      fetchRef.current();
    }, delay);

    return () => clearTimeout(timer);
  }, [policies]);

  const handleDelete = (policy: UIPolicy) => {
    showAlert(
      'Delete limit',
      `Remove the limit for "${policy.target_label}"?\n\nYour usage data will be preserved.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await archivePolicyAPI(policy.id);
              setPolicies((prev) => prev.filter((p) => p.id !== policy.id));
              invalidatePlanCache();
            } catch (err: any) {
              showAlert('Error', err?.message || 'Failed to delete limit');
            }
          },
        },
      ],
    );
  };

  const openEditModal = (policy: UIPolicy) => {
    setEditingPolicy(policy);
    setEditLimitValue(String(policy.max_time_minutes));
    setEditLabel(policy.target_label);
    setEditResetTime(policy.daily_reset_time_local || '00:00');
    setEditError(null);
    setEditModalVisible(true);
  };

  const openLockModal = (policy: UIPolicy) => {
    setLockingPolicy(policy);
    setLockError(null);
    setLockModalVisible(true);
  };

  const handleLockConfirm = async () => {
    if (!lockingPolicy) return;
    setLockError(null);
    setLockLoading(true);
    try {
      const result = await lockNowAPI(lockingPolicy.id);
      const blockedUntil = result?.blockedUntil || 0;
      setPolicies((prev) =>
        prev.map((p) =>
          p.id === lockingPolicy.id
            ? { ...p, is_blocked: true, status: 'blocked' as const, blocked_until_timestamp: blockedUntil }
            : p,
        ),
      );

      // Enforce on this device immediately instead of waiting on the RTDB
      // round-trip — see lockPolicyNow.ts for the full rationale. Website
      // targets are keyed "website:<domain>" natively.
      if (blockedUntil > Date.now()) {
        const raw = (lockingPolicy.package_name || lockingPolicy.packageName || lockingPolicy.app_name || '').trim().toLowerCase();
        const nativeKey = lockingPolicy.target_type === 'website' && raw && !raw.startsWith('website:')
          ? `website:${raw}`
          : raw;
        if (nativeKey) {
          startAppBlockerService([{
            package_name: nativeKey,
            app_name: lockingPolicy.target_label || raw,
            blocked_until_timestamp: blockedUntil,
          }]).catch(() => {});
        }
      }

      setLockModalVisible(false);
      fetchPolicies().catch(() => { });
    } catch (err: any) {
      setLockError(err?.message || 'Failed to lock');
    } finally {
      setLockLoading(false);
    }
  };

  const handleEditSave = async () => {
    if (!editingPolicy) return;
    setEditError(null);

    // Fixed-timer plans (e.g. Free) can't change the duration at all — keep
    // it exactly as-is regardless of what's in the (disabled) field, so this
    // never fights with the plan's enforced duration the way Create Limit
    // used to before it was fixed.
    const newMinutes = customTimersAllowed === false
      ? editingPolicy.max_time_minutes
      : Number(editLimitValue);
    if (!Number.isFinite(newMinutes) || newMinutes < 1) {
      setEditError('Minimum limit is 1 minute');
      return;
    }
    if (newMinutes > 1440) {
      setEditError('Maximum limit is 1440 minutes (24 hours)');
      return;
    }
    if (newMinutes !== editingPolicy.max_time_minutes && editingPolicy.time_used_minutes > 0) {
      setEditError('Daily limit cannot be changed after usage has started today.');
      return;
    }
    if (newMinutes !== editingPolicy.max_time_minutes && editingPolicy.is_blocked) {
      setEditError('Daily limit cannot be changed while exhausted. Use an override.');
      return;
    }

    const trimmedReset = (editResetTime || '00:00').trim();
    if (!isValidHHMM(trimmedReset)) {
      setEditError('End time must be a valid time (use the picker)');
      return;
    }

    const oldReset = editingPolicy.daily_reset_time_local || '00:00';
    if (trimmedReset !== oldReset) {
      if (editingPolicy.is_blocked) {
        setEditError('End time cannot be changed while this limit is exhausted. Use an override.');
        return;
      }
      if (editingPolicy.time_used_minutes > 0) {
        setEditError('End time cannot be changed after usage has started today.');
        return;
      }
    }

    setEditLoading(true);
    try {
      const updates: any = {};
      if (newMinutes !== editingPolicy.max_time_minutes) updates.dailyLimitMinutes = newMinutes;
      if (editLabel.trim() !== editingPolicy.target_label) updates.targetLabel = editLabel.trim();
      if (trimmedReset !== (editingPolicy.daily_reset_time_local || '00:00')) {
        updates.dailyResetTimeLocal = trimmedReset;
      }

      if (Object.keys(updates).length === 0) {
        setEditModalVisible(false);
        return;
      }

      await updatePolicyAPI(editingPolicy.id, updates);
      setPolicies((prev) =>
        prev.map((p) =>
          p.id === editingPolicy.id
            ? {
              ...p,
              max_time_minutes: newMinutes,
              target_label: editLabel.trim(),
              daily_reset_time_local: trimmedReset,
            }
            : p,
        ),
      );
      setEditModalVisible(false);
    } catch (err: any) {
      const msg = err?.message || 'Failed to update limit';
      setEditError(msg.length > 100 ? 'Failed to update limit. Please try again.' : msg);
    } finally {
      setEditLoading(false);
    }
  };

  const formatTime = formatLimitTime;

  const typeLabel = (type: string) => (type === 'website' ? 'Website' : type === 'category' ? 'Category' : 'App');
  const pkgOf = (p: UIPolicy) => (p as any).package_name || (p as any).packageName || p.app_name;

  const renderPolicy = ({ item }: { item: UIPolicy }) => {
    const pct = item.max_time_minutes > 0
      ? Math.min((item.time_used_minutes / item.max_time_minutes) * 100, 100)
      : 0;
    const remaining = Math.max(0, item.max_time_minutes - item.time_used_minutes);
    const isBlocked = item.status === 'blocked';
    const isTracking = item.status !== 'active' && !isBlocked;
    const barColor = isBlocked ? colors.negative : isTracking ? colors.textMuted : colors.accent;

    return (
      <View style={s.card}>
        <View style={s.topRow}>
          <AppIcon packageName={pkgOf(item)} name={item.target_label} type={item.target_type as any} size={40} />
          <View style={s.titleWrap}>
            <Text style={s.name} numberOfLines={1}>{item.target_label}</Text>
            <Text style={s.meta} numberOfLines={1}>{`${typeLabel(item.target_type)} · Ends ${formatHHMMtoAMPM(item.daily_reset_time_local || '00:00')}`}</Text>
          </View>
          {isBlocked ? (
            <View style={s.state}>
              <View style={[s.stateDot, { backgroundColor: colors.negative }]} />
              <Text style={[s.stateText, { color: colors.negative }]}>Blocked</Text>
            </View>
          ) : isTracking ? (
            <Text style={s.meta}>Tracking</Text>
          ) : (
            <Text style={s.meta}>{formatRemainingTime(remaining)}</Text>
          )}
        </View>

        <View style={s.figureRow}>
          <Text style={s.figure}>{formatUsageTime(item.time_used_minutes)}</Text>
          <Text style={s.figureOf}>{` of ${formatLimitTime(item.max_time_minutes)}`}</Text>
        </View>

        <View style={s.track}>
          <View style={[s.fill, { width: `${Math.max(pct, 1.5)}%`, backgroundColor: barColor }]} />
        </View>

        <View style={s.actions}>
          <TouchableOpacity style={[s.btn, s.btnSecondary]} onPress={() => openEditModal(item)} activeOpacity={0.85}>
            <Pencil size={16} color={colors.textSecondary} strokeWidth={1.5} />
            <Text style={s.btnSecondaryText}>Edit</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.btn, s.btnSecondary, item.is_blocked && { opacity: 0.5 }]}
            onPress={() => openLockModal(item)}
            activeOpacity={0.85}
            disabled={item.is_blocked}
          >
            <Lock size={16} color={colors.textSecondary} strokeWidth={1.5} />
            <Text style={s.btnSecondaryText}>Lock now</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.btn, s.btnDestructive]} onPress={() => handleDelete(item)} activeOpacity={0.85}>
            <Trash2 size={16} color={colors.negative} strokeWidth={1.5} />
            <Text style={s.btnDestructiveText}>Delete</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={s.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />

      <View style={s.header}>
        <HamburgerButton onPress={() => setDrawerOpen(true)} color={colors.text} />
        <Text style={s.pageTitle}>My limits</Text>
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text style={s.loadingText}>Loading limits</Text>
        </View>
      ) : policies.length === 0 ? (
        <View style={s.emptyWrap}>
          <View style={s.emptyCard}>
            <Text style={s.emptyTitle}>No limits yet</Text>
            <Text style={s.emptySub}>Create your first limit from the dashboard to start managing screen time.</Text>
            <TouchableOpacity style={[s.btnLarge, s.btnPrimary]} onPress={() => navigation.navigate('DashboardScreen')} activeOpacity={0.85}>
              <Text style={s.btnPrimaryText}>Go to dashboard</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <FlatList
          data={policies}
          keyExtractor={(item) => item.id}
          renderItem={renderPolicy}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32 }}
          refreshing={refreshing}
          onRefresh={() => { setRefreshing(true); fetchPolicies().finally(() => setRefreshing(false)); }}
          showsVerticalScrollIndicator={false}
        />
      )}

      <Modal visible={editModalVisible} transparent animationType="slide" onRequestClose={() => setEditModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <View style={s.modalHandle} />
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Edit limit</Text>
              <TouchableOpacity style={s.modalClose} onPress={() => setEditModalVisible(false)} activeOpacity={0.7} accessibilityLabel="Close">
                <X size={18} color={colors.textSecondary} strokeWidth={1.5} />
              </TouchableOpacity>
            </View>

            {editingPolicy && (
              <View style={s.modalInfo}>
                <AppIcon packageName={pkgOf(editingPolicy)} name={editingPolicy.target_label} type={editingPolicy.target_type as any} size={36} />
                <View style={s.titleWrap}>
                  <Text style={s.name} numberOfLines={1}>{editingPolicy.target_label}</Text>
                  <Text style={s.meta}>{`${typeLabel(editingPolicy.target_type)} · Currently ${formatTime(editingPolicy.max_time_minutes)}`}</Text>
                </View>
              </View>
            )}

            <Text style={s.fieldLabel}>Display name</Text>
            <RNTextInput style={s.fieldInput} value={editLabel} onChangeText={setEditLabel} placeholder="Limit name" placeholderTextColor={colors.textMuted} />

            <Text style={s.fieldLabel}>Daily limit (minutes)</Text>
            {customTimersAllowed === false ? (
              <View style={s.warningBox}>
                <AlertTriangle size={16} color={colors.warning} strokeWidth={1.5} />
                <Text style={s.warningText}>Your plan uses a fixed 60-minute timer. Upgrade for custom durations.</Text>
              </View>
            ) : (
              <RNTextInput style={s.fieldInput} value={editLimitValue} onChangeText={setEditLimitValue} keyboardType="numeric" placeholder="e.g. 30" placeholderTextColor={colors.textMuted} />
            )}

            <Text style={s.fieldLabel}>Reset time</Text>
            <TimeOfDayPicker
              value={editResetTime}
              onChange={setEditResetTime}
              format="12h"
              helperText="Your limit resets daily at this time."
            />

            {editingPolicy && editingPolicy.time_used_minutes > 0 && (
              <View style={[s.warningBox, { marginTop: 16 }]}>
                <AlertTriangle size={16} color={colors.warning} strokeWidth={1.5} />
                <Text style={s.warningText}>{Math.round(editingPolicy.time_used_minutes)}m used today. The daily limit can't be changed until tomorrow's reset. You can still rename this limit.</Text>
              </View>
            )}

            {editError && (
              <View style={s.errorBox}>
                <Text style={s.errorText}>{editError}</Text>
              </View>
            )}

            <View style={s.modalActions}>
              <TouchableOpacity style={[s.btnLarge, s.btnSecondary, s.flex1]} onPress={() => setEditModalVisible(false)} activeOpacity={0.85}>
                <Text style={s.btnSecondaryText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btnLarge, s.btnPrimary, s.flex1]} onPress={handleEditSave} disabled={editLoading} activeOpacity={0.85}>
                {editLoading
                  ? <ActivityIndicator color={colors.onAccent} size="small" />
                  : <Text style={s.btnPrimaryText}>Save changes</Text>
                }
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={lockModalVisible} transparent animationType="slide" onRequestClose={() => setLockModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <View style={s.modalHandle} />
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Lock now</Text>
              <TouchableOpacity style={s.modalClose} onPress={() => setLockModalVisible(false)} activeOpacity={0.7} accessibilityLabel="Close">
                <X size={18} color={colors.textSecondary} strokeWidth={1.5} />
              </TouchableOpacity>
            </View>

            {lockingPolicy && (
              <View style={s.modalInfo}>
                <AppIcon packageName={pkgOf(lockingPolicy)} name={lockingPolicy.target_label} type={lockingPolicy.target_type as any} size={36} />
                <View style={s.titleWrap}>
                  <Text style={s.name} numberOfLines={1}>{lockingPolicy.target_label}</Text>
                  <Text style={s.meta}>
                    {`Will be locked until ${formatHHMMtoAMPM(lockingPolicy.daily_reset_time_local || '00:00')}`}
                  </Text>
                </View>
              </View>
            )}

            {lockError && (
              <View style={s.errorBox}>
                <Text style={s.errorText}>{lockError}</Text>
              </View>
            )}

            <View style={s.modalActions}>
              <TouchableOpacity style={[s.btnLarge, s.btnSecondary, s.flex1]} onPress={() => setLockModalVisible(false)} activeOpacity={0.85}>
                <Text style={s.btnSecondaryText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btnLarge, s.btnDark, s.flex1]} onPress={handleLockConfirm} disabled={lockLoading} activeOpacity={0.85}>
                {lockLoading
                  ? <ActivityIndicator color={colors.onAccent} size="small" />
                  : <Text style={s.btnPrimaryText}>Lock now</Text>
                }
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <SideDrawer visible={drawerOpen} active="limits" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, minHeight: 56 },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },

  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: 16, marginBottom: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleWrap: { flex: 1 },
  name: { fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  meta: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  state: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stateDot: { width: 6, height: 6, borderRadius: 3 },
  stateText: { fontFamily: font.medium, fontSize: 13, lineHeight: 18 },

  figureRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 16 },
  figure: { fontFamily: font.medium, fontSize: 24, lineHeight: 30, color: colors.text, ...tabular },
  figureOf: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted, ...tabular },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.raised, marginTop: 10, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },

  actions: { flexDirection: 'row', gap: 8, marginTop: 16 },
  btn: { flex: 1, height: 44, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  btnLarge: { height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  flex1: { flex: 1 },
  btnPrimary: { backgroundColor: colors.accent },
  btnPrimaryText: { fontFamily: font.medium, fontSize: 15, color: colors.onAccent },
  btnDark: { backgroundColor: colors.text },
  btnSecondary: { backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline },
  btnSecondaryText: { fontFamily: font.medium, fontSize: 14, color: colors.text },
  btnDestructive: { backgroundColor: colors.negativeSoft, borderWidth: 1, borderColor: colors.negativeLine },
  btnDestructiveText: { fontFamily: font.medium, fontSize: 14, color: colors.negative },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted },
  emptyWrap: { paddingHorizontal: 20, paddingTop: 8 },
  emptyCard: { alignItems: 'flex-start', padding: 20, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline },
  emptyTitle: { fontFamily: font.semibold, fontSize: 17, lineHeight: 24, color: colors.text },
  emptySub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 4, marginBottom: 16 },

  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  modalSheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
  modalHandle: { width: 36, height: 4, backgroundColor: colors.hairlineStrong, borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  modalTitle: { fontFamily: font.semibold, fontSize: 17, lineHeight: 24, color: colors.text },
  modalClose: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  modalInfo: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.bg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.hairline, padding: 12, marginBottom: 20 },
  fieldLabel: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.textSecondary, marginBottom: 8 },
  fieldInput: { height: 48, borderWidth: 1, borderColor: colors.hairlineStrong, borderRadius: radius.md, paddingHorizontal: 16, fontSize: 15, fontFamily: font.regular, color: colors.text, backgroundColor: colors.raised, marginBottom: 16 },
  warningBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: colors.warningSoft, borderRadius: radius.md, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: colors.warningLine },
  warningText: { fontSize: 13, fontFamily: font.regular, color: colors.warning, flex: 1, lineHeight: 18 },
  errorBox: { backgroundColor: colors.negativeSoft, borderRadius: radius.md, padding: 12, marginTop: 12, borderWidth: 1, borderColor: colors.negativeLine },
  errorText: { fontSize: 13, lineHeight: 18, fontFamily: font.regular, color: colors.negative },
  modalActions: { flexDirection: 'row', gap: 12, marginTop: 20 },
});
