import React, { memo, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import type { WeeklyUsagePoint } from '../context/UsageContext';
import { colors, font, radius, tabular } from '../theme';

interface WeeklyUsageGraphProps {
  title?: string;
  data: WeeklyUsagePoint[];
  todayIndex?: number;
  isLoading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
}

/**
 * Smart time formatter for bar labels.
 * Handles all ranges: seconds → minutes → hours.
 *
 *   0          → "–"
 *   0.08  (5s) → "5s"
 *   0.5  (30s) → "30s"
 *   1          → "1m"
 *   3.5        → "3m 30s"
 *   45         → "45m"
 *   60         → "1h"
 *   90         → "1h 30m"
 *   150        → "2h 30m"
 *   600        → "10h"
 */
const formatBarLabel = (mins: number): string => {
  if (!mins || mins <= 0) return '0m';

  const totalSeconds = Math.round(mins * 60);

  // Less than 1 minute → show seconds
  if (totalSeconds < 60) return `${totalSeconds}s`;

  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);

  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
};

/**
 * Compact label for the Y-axis scale hint.
 */
const formatScaleLabel = (mins: number): string => {
  if (mins < 1) return `${Math.round(mins * 60)}s`;
  if (mins < 60) return `${Math.round(mins)}m`;
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

const BAR_MAX_HEIGHT = 130;
const BAR_MIN_VISIBLE = 6; // minimum height for non-zero bars so they're always tappable/visible

function WeeklyUsageGraphImpl({
  title = '7-day usage',
  data,
  todayIndex = -1,
  isLoading = false,
  error,
  onRefresh,
}: WeeklyUsageGraphProps) {
  const bars = useMemo(() => {
    const source = Array.isArray(data) ? data : [];
    return source.map((item, idx) => ({
      key: item?.dateKey || `day-${idx}`,
      label: item?.label || '',
      minutes: Math.max(0, Number(item?.totalMinutes ?? 0)) || 0,
      isToday: idx === todayIndex,
    }));
  }, [data, todayIndex]);

  const maxMinutes = Math.max(...bars.map(b => b.minutes), 0);
  // Use a sane scale so bars aren't invisible for small values
  const scaleMax = maxMinutes > 0 ? maxMinutes : 1;

  if (isLoading) {
    return (
      <View style={s.card}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.loadingText}>Loading graph...</Text>
      </View>
    );
  }

  return (
    <View style={s.card}>
      <View style={s.headerRow}>
        <Text style={s.title}>{title}</Text>
        {!!onRefresh && (
          <TouchableOpacity onPress={onRefresh} style={s.refreshBtn} activeOpacity={0.7} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
            <Text style={s.refreshText}>Refresh</Text>
          </TouchableOpacity>
        )}
      </View>

      {!!error && <Text style={s.errorText}>{error}</Text>}

      {/* Scale hint — shows max value so user knows what "full height" means */}
      {maxMinutes > 0 && (
        <Text style={s.scaleHint}>max: {formatScaleLabel(maxMinutes)}</Text>
      )}

      <View style={s.graphContainer}>
        {bars.map(bar => {
          const ratio = bar.minutes / scaleMax;
          const rawHeight = ratio * BAR_MAX_HEIGHT;
          const barHeight = bar.minutes > 0 ? Math.max(BAR_MIN_VISIBLE, rawHeight) : 3;

          return (
            <View key={bar.key} style={s.barColumn}>
              {/* Usage time above the bar */}
              <Text
                style={[s.barValue, bar.isToday && s.barValueToday]}
                numberOfLines={1}
              >
                {formatBarLabel(bar.minutes)}
              </Text>

              {/* Bar track + fill */}
              <View style={s.barTrack}>
                <View
                  style={[
                    s.barFill,
                    { height: barHeight },
                    bar.isToday
                      ? s.barFillToday
                      : bar.minutes > 0
                        ? s.barFillNormal
                        : s.barFillEmpty,
                  ]}
                />
              </View>

              {/* Day label */}
              <Text style={[s.dayLabel, bar.isToday && s.dayLabelToday]}>
                {bar.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  title: {
    fontSize: 17,
    lineHeight: 24,
    fontFamily: font.medium,
    color: colors.text,
  },
  refreshBtn: {
    paddingVertical: 4,
  },
  refreshText: {
    color: colors.textSecondary,
    fontFamily: font.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  loadingText: {
    marginTop: 8,
    color: colors.textMuted,
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 18,
  },
  errorText: {
    color: colors.negative,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: font.regular,
    marginBottom: 12,
  },
  scaleHint: {
    fontSize: 11,
    lineHeight: 14,
    fontFamily: font.regular,
    color: colors.textMuted,
    textAlign: 'right',
    marginBottom: 8,
    ...tabular,
  },
  graphContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingTop: 4,
    paddingBottom: 4,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
  },
  barValue: {
    fontSize: 11,
    lineHeight: 14,
    fontFamily: font.regular,
    color: colors.textMuted,
    marginBottom: 4,
    ...tabular,
  },
  barValueToday: {
    color: colors.accent,
    fontFamily: font.medium,
  },
  barTrack: {
    width: 24,
    height: BAR_MAX_HEIGHT,
    borderRadius: radius.sm,
    backgroundColor: colors.raised,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: radius.sm,
  },
  barFillNormal: {
    backgroundColor: colors.hairlineStrong,
  },
  barFillToday: {
    backgroundColor: colors.accent,
  },
  barFillEmpty: {
    backgroundColor: colors.hairline,
  },
  dayLabel: {
    marginTop: 8,
    fontSize: 11,
    lineHeight: 14,
    fontFamily: font.regular,
    color: colors.textMuted,
  },
  dayLabelToday: {
    color: colors.text,
    fontFamily: font.medium,
  },
});

export const WeeklyUsageGraph = memo(WeeklyUsageGraphImpl);
