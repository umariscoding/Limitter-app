import React, { useMemo, useState } from 'react';
import { friendlyName } from '../utils/policyMapper';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  StatusBar,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePolicyContext } from '../context/PolicyContext';
import { usePolicyFetcher } from '../hooks/usePolicyFetcher';
import SideDrawer from '../components/SideDrawer';
import HamburgerButton from '../components/HamburgerButton';
import AppIcon from '../components/AppIcon';
import TickBar from '../components/TickBar';
import { colors, font, radius, tabular } from '../theme';

export default function DailyLimitsGraphScreen() {
  const insets = useSafeAreaInsets();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { policies, isLoading } = usePolicyContext();
  const { fetchPolicies } = usePolicyFetcher();

  const chartRows = useMemo(() => {
    const filtered = policies.filter(p => Number(p.max_time_minutes || 0) > 0);
    return filtered.map(p => {
      const used = Number(p.time_used_minutes || 0);
      const max = Number(p.max_time_minutes || 0);
      const pct = Math.max(0, Math.min(100, Math.round((used / max) * 100)));
      const name = friendlyName(p.target_label || p.app_name, 'Unknown');

      return {
        id: p.id,
        name,
        packageName: (p as any).package_name || (p as any).packageName || p.app_name,
        targetType: p.target_type,
        used,
        max,
        pct,
        blocked: p.is_blocked,
      };
    });
  }, [policies]);

  const totalUsed = chartRows.reduce((sum, row) => sum + row.used, 0);
  const totalMax = chartRows.reduce((sum, row) => sum + row.max, 0);

  const fmtMins = (m: number): string => {
    const safe = Math.max(0, Math.round(m));
    if (safe >= 60) {
      const h = Math.floor(safe / 60);
      const rm = safe % 60;
      return rm > 0 ? `${h}h ${rm}m` : `${h}h`;
    }
    return `${safe}m`;
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <HamburgerButton onPress={() => setDrawerOpen(true)} color={colors.text} />
        <Text style={styles.pageTitle}>Daily time limits</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading}
            onRefresh={() => fetchPolicies()}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressBackgroundColor={colors.card}
            progressViewOffset={insets.top + 8}
          />
        }
      >
        {isLoading && chartRows.length === 0 ? (
          <View style={styles.centerWrap}>
            <Text style={styles.loadingText}>Loading</Text>
          </View>
        ) : chartRows.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyTitle}>No limit data available</Text>
            <Text style={styles.emptySub}>Create app limits first, then daily graph will appear here.</Text>
          </View>
        ) : (
          <>
            <View style={styles.summary}>
              <View style={styles.figureRow}>
                <Text style={styles.summaryFigure}>{fmtMins(totalUsed)}</Text>
                <Text style={styles.summaryOf}>{` of ${fmtMins(totalMax)}`}</Text>
              </View>
              <Text style={styles.summaryLabel}>Used today</Text>
            </View>

            <View style={styles.listCard}>
              {chartRows.map((row, i) => {
                const barColor = row.blocked ? colors.negative : row.pct >= 75 ? colors.warning : colors.accent;
                return (
                  <View key={row.id} style={[styles.row, i < chartRows.length - 1 && styles.rowBorder]}>
                    <AppIcon packageName={row.packageName} name={row.name} type={row.targetType as any} size={32} />
                    <View style={styles.rowBody}>
                      <View style={styles.rowTop}>
                        <Text style={styles.rowName} numberOfLines={1}>{row.name}</Text>
                        {row.blocked ? (
                          <View style={styles.state}>
                            <View style={styles.stateDot} />
                            <Text style={styles.stateText}>Blocked</Text>
                          </View>
                        ) : (
                          <Text style={styles.rowPct}>{`${row.pct}%`}</Text>
                        )}
                      </View>
                      <Text style={styles.rowValue}>
                        {fmtMins(row.used)}
                        <Text style={styles.rowValueOf}>{` of ${fmtMins(row.max)}`}</Text>
                      </Text>
                      <View style={styles.bar}><TickBar fraction={(row.pct) / 100} state={(barColor) === colors.negative ? 'blocked' : (barColor) === colors.warning ? 'warn' : 'ok'} /></View>
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        )}
        <View style={{ height: 20 }} />
      </ScrollView>
      <SideDrawer visible={drawerOpen} active="analytics" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 16, minHeight: 44 },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
  content: { paddingHorizontal: 20, paddingTop: 4 },

  centerWrap: { marginTop: 60, alignItems: 'center' },
  loadingText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted },

  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.lg, padding: 20 },
  emptyTitle: { fontFamily: font.medium, fontSize: 17, lineHeight: 24, color: colors.text },
  emptySub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 4 },

  summary: { marginBottom: 24 },
  figureRow: { flexDirection: 'row', alignItems: 'baseline' },
  summaryFigure: { fontFamily: font.monoMedium, fontSize: 28, lineHeight: 34, color: colors.text, ...tabular },
  summaryOf: { fontFamily: font.mono, fontSize: 15, lineHeight: 22, color: colors.textMuted, ...tabular },
  summaryLabel: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 2 },

  listCard: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  rowBody: { flex: 1 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowName: { flex: 1, fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  rowPct: { fontFamily: font.mono, fontSize: 13, lineHeight: 18, color: colors.textMuted, ...tabular },
  state: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stateDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.negative },
  stateText: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.negative },
  rowValue: { fontFamily: font.monoMedium, fontSize: 14, lineHeight: 20, color: colors.text, marginTop: 2, ...tabular },
  rowValueOf: { fontFamily: font.mono, fontSize: 14, lineHeight: 20, color: colors.textMuted, ...tabular },
  bar: { marginTop: 10 },
});
