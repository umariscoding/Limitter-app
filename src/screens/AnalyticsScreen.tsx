import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, StatusBar, ScrollView, RefreshControl } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUser } from '../context/UserContext';
import { useUsageContext } from '../context/UsageContext';
import { usePolicyContext } from '../context/PolicyContext';
import { WeeklyUsageGraph } from '../components/WeeklyUsageGraph';
import { getWeeklyUsageAPI } from '../services/usageService';
import { formatLimitTime } from '../utils/policyMapper';
import SideDrawer from '../components/SideDrawer';
import HamburgerButton from '../components/HamburgerButton';
import AppIcon from '../components/AppIcon';
import { colors, font, radius, tabular } from '../theme';

interface BreakdownItem {
  id: string;
  name: string;
  packageName?: string;
  targetType?: string;
  usedMinutes: number;
  limitMinutes: number;
  isBlocked: boolean;
}

export default function AnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useUser();
  const { weeklyUsage, isLoadingWeekly, weeklyError, setWeeklyUsage, setIsLoadingWeekly, setWeeklyError } = useUsageContext();
  const { policies } = usePolicyContext();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [todayIndex, setTodayIndex] = useState(-1);

  const breakdown = useMemo<BreakdownItem[]>(() => {
    return policies
      .filter(p => p.target_label)
      .slice(0, 8)
      .map(p => ({
        id: p.id,
        name: p.target_label,
        packageName: (p as any).package_name || (p as any).packageName || p.app_name,
        targetType: p.target_type,
        usedMinutes: p.time_used_minutes || 0,
        limitMinutes: p.max_time_minutes || 0,
        isBlocked: p.is_blocked,
      }));
  }, [policies]);

  const fetchWeekly = async () => {
    setIsLoadingWeekly(true);
    setWeeklyError(null);
    try {
      const days = await getWeeklyUsageAPI(user?.accountId);
      const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const dayMap = new Map(days.map(d => [d.dateKey, d.totalMinutes]));
      const today = new Date().toISOString().slice(0, 10);

      const points: typeof weeklyUsage = [];
      let todayIdx = -1;
      for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateKey = date.toISOString().slice(0, 10);
        const label = DAY_NAMES[date.getDay()];
        points.push({
          dateKey,
          label,
          totalMinutes: dayMap.get(dateKey) ?? 0,
        });
        if (dateKey === today) todayIdx = points.length - 1;
      }

      setTodayIndex(todayIdx);
      setWeeklyUsage(points);
    } catch {
      setWeeklyError('Failed to load weekly usage');
    } finally {
      setIsLoadingWeekly(false);
    }
  };

  useEffect(() => {
    if (!user?.accountId) return;
    fetchWeekly();
  }, [user?.accountId]);

  const graphData = useMemo(() => weeklyUsage, [weeklyUsage]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchWeekly();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={s.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <HamburgerButton onPress={() => setDrawerOpen(true)} color={colors.text} />
        <Text style={s.pageTitle}>Analytics</Text>
      </View>

      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} />}
      >
        <WeeklyUsageGraph
          title="7-day usage"
          data={graphData}
          todayIndex={todayIndex}
          isLoading={isLoadingWeekly}
          error={weeklyError}
          onRefresh={onRefresh}
        />

        <Text style={s.sectionTitle}>App breakdown</Text>

        {breakdown.length === 0 ? (
          <View style={s.emptyCard}>
            <Text style={s.emptyText}>No usage data available yet</Text>
          </View>
        ) : (
          <View style={s.listCard}>
            {breakdown.map((item, i) => {
              const pct = item.limitMinutes > 0 ? Math.min(100, (item.usedMinutes / item.limitMinutes) * 100) : 0;
              const barColor = item.isBlocked ? colors.negative : pct >= 75 ? colors.warning : colors.accent;

              return (
                <View key={item.id} style={[s.row, i < breakdown.length - 1 && s.rowBorder]}>
                  <AppIcon packageName={item.packageName} name={item.name} type={item.targetType as any} size={32} />
                  <View style={s.rowBody}>
                    <View style={s.rowTop}>
                      <Text style={s.appName} numberOfLines={1}>{item.name}</Text>
                      {item.isBlocked ? (
                        <View style={s.state}>
                          <View style={s.stateDot} />
                          <Text style={s.stateText}>Blocked</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={s.figure}>
                      {formatLimitTime(item.usedMinutes)}
                      <Text style={s.figureOf}>{` of ${formatLimitTime(item.limitMinutes)}`}</Text>
                    </Text>
                    <View style={s.track}>
                      <View style={[s.fill, { width: `${Math.max(pct, 1.5)}%`, backgroundColor: barColor }]} />
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <View style={{ height: 20 }} />
      </ScrollView>

      <SideDrawer visible={drawerOpen} active="analytics" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 16, minHeight: 44 },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
  content: { paddingHorizontal: 20, paddingTop: 4 },

  sectionTitle: { fontFamily: font.semibold, fontSize: 17, lineHeight: 24, color: colors.text, marginTop: 32, marginBottom: 12 },

  emptyCard: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 20, borderWidth: 1, borderColor: colors.hairline },
  emptyText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted },

  listCard: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  rowBody: { flex: 1 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  appName: { flex: 1, fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  state: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stateDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.negative },
  stateText: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.negative },
  figure: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.text, marginTop: 2, ...tabular },
  figureOf: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted, ...tabular },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.raised, marginTop: 8, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
});
