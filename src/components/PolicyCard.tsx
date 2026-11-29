import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { formatUsageTime, friendlyName, type UIPolicy } from '../utils/policyMapper';
import AppIcon from './AppIcon';
import TickBar from './TickBar';
import { colors, font, radius, tabular } from '../theme';

interface PolicyCardProps {
  limit: UIPolicy;
  onOverride: (limit: UIPolicy) => void;
  onLockNow?: (limit: UIPolicy) => void;
}

function PolicyCard({ limit, onOverride, onLockNow }: PolicyCardProps) {
  // During an active manual lock, display is driven by the snapshot captured
  // at lock start, not the live server value, so the bar and figure stay
  // exactly what the user saw when they pressed Lock now.
  const isManualLocked = limit.is_manual_locked;
  const rawUsedMinutes = isManualLocked
    ? (limit.manual_lock_snapshot_seconds ?? 0) / 60
    : (limit.time_used_minutes || 0);

  // Defensive: any policy at-or-over its daily quota is blocked, even if the
  // upstream is_blocked flag desyncs (e.g., RTDB lock cleared but quota still
  // exhausted). Computed against the raw value so a frozen-below-quota
  // snapshot does not falsely flip exhaustion on/off during a manual lock.
  const isExhausted = limit.max_time_minutes > 0 && rawUsedMinutes >= limit.max_time_minutes;
  const isBlocked = limit.is_blocked || isExhausted;

  // When blocked by quota exhaustion (not a manual lock), the bar/text must
  // show the full limit even if our local time_used_minutes is stale. The
  // useUsageReporter only flushes ticks every 15s, so right after the native
  // blocker fires the server-side total can lag the actual usage by up to a
  // tick interval — without this, the card briefly shows e.g. "10s / 1m" with
  // a small bar while the badge says Blocked.
  const displayUsedMinutes = isBlocked && !isManualLocked
    ? limit.max_time_minutes
    : rawUsedMinutes;

  const pct = limit.max_time_minutes > 0
    ? Math.min((displayUsedMinutes / limit.max_time_minutes) * 100, 100)
    : 0;
  const isWarning = pct >= 75 && !isBlocked;
  const isActive = !isBlocked && limit.status === 'active';

  const remainingMinutes = Math.max(0, limit.max_time_minutes - displayUsedMinutes);

  const targetName = friendlyName(limit.target_label || limit.app_name || limit.category, 'App');
  const typeLabel = limit.target_type === 'website' ? 'Website' : limit.target_type === 'category' ? 'Category' : 'App';
  // One state label, shown only when something is wrong or held.
  const stateLabel = isManualLocked ? 'Locked' : isBlocked ? 'Limit reached' : null;
  const stateColor = isManualLocked ? colors.warning : colors.negative;
  const pkg = (limit as any).package_name || (limit as any).packageName || limit.app_name;

  return (
    <View style={s.card}>
      <View style={s.topRow}>
        <AppIcon packageName={pkg} name={targetName} type={limit.target_type as any} size={36} />
        <View style={s.titleWrap}>
          <Text style={s.name} numberOfLines={1}>{targetName}</Text>
          <Text style={s.meta}>{typeLabel}</Text>
        </View>
        {stateLabel ? (
          <View style={s.state}>
            <View style={[s.stateDot, { backgroundColor: stateColor }]} />
            <Text style={[s.stateText, { color: stateColor }]}>{stateLabel}</Text>
          </View>
        ) : (
          <Text style={s.left}>{`${formatUsageTime(remainingMinutes)} left`}</Text>
        )}
      </View>

      <View style={s.midRow}>
        <View style={s.figureRow}>
          <Text style={s.figure}>{formatUsageTime(displayUsedMinutes)}</Text>
          <Text style={s.figureOf}>{` of ${formatUsageTime(limit.max_time_minutes)}`}</Text>
        </View>
        {isBlocked ? (
          <TouchableOpacity style={[s.btn, s.btnPrimary]} onPress={() => onOverride(limit)} activeOpacity={0.85}>
            <Text style={s.btnPrimaryText}>Use override</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[s.btn, s.btnSecondary, !onLockNow && { opacity: 0.5 }]}
            onPress={() => onLockNow?.(limit)}
            activeOpacity={0.85}
            disabled={!onLockNow}
          >
            <Text style={s.btnSecondaryText}>Lock now</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={s.bar}>
        <TickBar fraction={pct / 100} state={isManualLocked ? 'warn' : isBlocked ? 'blocked' : isWarning ? 'warn' : 'ok'} />
      </View>
    </View>
  );
}

// One padding (14) all round; the inner control radius is the card radius
// minus that padding rule (card 14, control 8).
const s = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
    marginBottom: 10,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleWrap: { flex: 1 },
  name: { fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  meta: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  left: { fontFamily: font.mono, fontSize: 12, lineHeight: 16, color: colors.textMuted, ...tabular },
  state: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stateDot: { width: 6, height: 6, borderRadius: 3 },
  stateText: { fontFamily: font.medium, fontSize: 13, lineHeight: 18 },

  midRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  figureRow: { flexDirection: 'row', alignItems: 'baseline' },
  figure: { fontFamily: font.monoMedium, fontSize: 20, lineHeight: 26, color: colors.text, ...tabular },
  figureOf: { fontFamily: font.mono, fontSize: 13, lineHeight: 18, color: colors.textMuted, ...tabular },

  bar: { marginTop: 10 },

  btn: { height: 34, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: colors.accent },
  btnPrimaryText: { fontFamily: font.medium, fontSize: 13, color: colors.onAccent },
  btnSecondary: { backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline },
  btnSecondaryText: { fontFamily: font.medium, fontSize: 13, color: colors.text },
});

export default React.memo(PolicyCard);
