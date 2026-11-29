import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { Clock } from 'lucide-react-native';
import { friendlyName, type UIPolicy } from '../utils/policyMapper';
import { lockPolicyNow } from '../services/lockPolicyNow';
import { usePolicyContext } from '../context/PolicyContext';
import { nextResetTimestamp, formatHHMMtoAMPM } from '../utils/timeWindow';
import { colors, font, radius, tabular } from '../theme';

interface Props {
  visible: boolean;
  policy: UIPolicy | null;
  onCancel: () => void;
  onLocked: (policy: UIPolicy, untilTs: number) => void;
}

const SYNC_TIMEOUT_MS = 5000;

function formatAbsolute(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    d.getFullYear() === tomorrow.getFullYear() &&
    d.getMonth() === tomorrow.getMonth() &&
    d.getDate() === tomorrow.getDate();

  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `today at ${time}`;
  if (isTomorrow) return `tomorrow at ${time}`;
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function LockNowSheet({ visible, policy, onCancel, onLocked }: Props) {
  const { policies, refreshManualLocks } = usePolicyContext();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [awaitingSync, setAwaitingSync] = useState(false);
  const [syncDelayed, setSyncDelayed] = useState(false);
  const confirmedTsRef = useRef<number | null>(null);

  useEffect(() => {
    if (visible) {
      setPending(false);
      setError(null);
      setAwaitingSync(false);
      setSyncDelayed(false);
      confirmedTsRef.current = null;
    }
  }, [visible]);

  const endTimeDisplay = useMemo(() => {
    if (!policy) return '';
    return formatHHMMtoAMPM(policy.daily_reset_time_local || '00:00');
  }, [policy]);

  const nextResetTs = useMemo(() => {
    if (!policy) return 0;
    return nextResetTimestamp(policy.daily_reset_time_local || '00:00');
  }, [policy]);

  const livePolicy = useMemo(
    () => (policy ? policies.find(p => p.id === policy.id) || null : null),
    [policy, policies],
  );

  useEffect(() => {
    if (!awaitingSync || !livePolicy || !livePolicy.is_blocked) return;
    const ts = confirmedTsRef.current ?? nextResetTs;
    onLocked(livePolicy, ts);
  }, [awaitingSync, livePolicy, onLocked, nextResetTs]);

  useEffect(() => {
    if (!awaitingSync) return;
    const t = setTimeout(() => setSyncDelayed(true), SYNC_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [awaitingSync]);

  const handleConfirm = async () => {
    if (!policy || pending || awaitingSync) return;
    setPending(true);
    setError(null);
    const ts = nextResetTimestamp(policy.daily_reset_time_local || '00:00');
    confirmedTsRef.current = ts;
    let result: Awaited<ReturnType<typeof lockPolicyNow>>;
    try {
      result = await lockPolicyNow(policy, ts);
    } catch (err: any) {
      result = { ok: false, reason: 'request_failed', message: err?.message || 'Failed to lock the limit. Please try again.' };
    }
    setPending(false);
    if (result.ok) {
      try { await refreshManualLocks(); } catch {}
      setAwaitingSync(true);
    } else {
      confirmedTsRef.current = null;
      setError(result.message);
    }
  };

  if (!policy) return null;

  const targetName = friendlyName(policy.target_label || policy.app_name, 'this limit');
  const dismissDisabled = pending;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={dismissDisabled ? () => {} : onCancel}
    >
      <View style={s.overlay}>
        <View style={s.sheet}>
          <View style={s.handle} />

          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Lock now</Text>
              <Text style={s.subtitle} numberOfLines={1}>
                {targetName}
              </Text>
            </View>
          </View>

          {awaitingSync ? (
            <View style={s.syncBlock}>
              <ActivityIndicator size="small" color={colors.textMuted} />
              <Text style={s.syncTitle}>
                {syncDelayed ? 'Lock saved on server' : 'Locking…'}
              </Text>
              <Text style={s.syncBody}>
                {syncDelayed
                  ? 'Waiting for this device to sync. The lock is active on the server. You can close this and it will appear shortly.'
                  : 'Syncing across your devices.'}
              </Text>
              {syncDelayed && (
                <TouchableOpacity style={s.btnGhost} onPress={onCancel} activeOpacity={0.7}>
                  <Text style={s.btnGhostText}>Close</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <>
              <View style={s.previewBox}>
                <Clock size={16} color={colors.textMuted} strokeWidth={1.5} />
                <Text style={s.previewText}>
                  Locked until <Text style={s.previewStrong}>{formatAbsolute(nextResetTs)}</Text>
                </Text>
              </View>

              {error && <Text style={s.errorText}>{error}</Text>}

              <TouchableOpacity
                style={[s.btnPrimary, pending && s.btnPrimaryDisabled]}
                onPress={handleConfirm}
                disabled={pending}
                activeOpacity={0.85}
              >
                {pending ? (
                  <ActivityIndicator size="small" color={colors.onAccent} />
                ) : (
                  <Text style={s.btnPrimaryText}>Lock now</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={s.btnGhost}
                onPress={onCancel}
                disabled={pending}
                activeOpacity={0.7}
              >
                <Text style={s.btnGhostText}>Cancel</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.hairline,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 24,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.hairlineStrong,
    alignSelf: 'center',
    marginBottom: 16,
  },
  header: { marginBottom: 16 },
  title: { fontSize: 17, lineHeight: 24, fontFamily: font.medium, color: colors.text },
  subtitle: { fontSize: 13, lineHeight: 18, fontFamily: font.regular, color: colors.textMuted, marginTop: 2 },
  previewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.raised,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 16,
  },
  previewText: { flex: 1, fontSize: 13, lineHeight: 18, fontFamily: font.regular, color: colors.textSecondary },
  previewStrong: { fontFamily: font.medium, color: colors.text },
  errorText: { fontSize: 13, lineHeight: 18, fontFamily: font.regular, color: colors.negative, marginBottom: 12 },
  btnPrimary: {
    width: '100%',
    height: 44,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  btnPrimaryDisabled: { opacity: 0.6 },
  btnPrimaryText: { color: colors.onAccent, fontFamily: font.medium, fontSize: 15 },
  btnGhost: { width: '100%', height: 44, alignItems: 'center', justifyContent: 'center' },
  btnGhostText: { color: colors.textSecondary, fontFamily: font.medium, fontSize: 15 },
  syncBlock: {
    alignItems: 'center',
    paddingVertical: 16,
    gap: 12,
  },
  syncTitle: { fontSize: 15, lineHeight: 22, fontFamily: font.medium, color: colors.text },
  syncBody: {
    fontSize: 13, lineHeight: 18, fontFamily: font.regular,
    color: colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
});
