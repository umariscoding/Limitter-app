import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import SideDrawer from '../components/SideDrawer';
import HamburgerButton from '../components/HamburgerButton';
import AppIcon from '../components/AppIcon';
import { colors, font, radius, tabular } from '../theme';
import {
  getOverrideHistoryAPI,
  getOverrideBalanceAPI,
  type OverrideRecordResponse,
  type OverrideBalanceResponse,
} from '../services/overrideService';

export default function OverrideLogsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [balance, setBalance] = useState<OverrideBalanceResponse | null>(null);
  const [logs, setLogs] = useState<OverrideRecordResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = async () => {
    try {
      const [balanceData, historyData] = await Promise.all([
        getOverrideBalanceAPI(),
        getOverrideHistoryAPI(50),
      ]);
      setBalance(balanceData);
      setLogs(Array.isArray(historyData?.overrides) ? historyData.overrides : []);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const onRefresh = () => { setRefreshing(true); fetchData(); };

  const formatDate = (timestamp: any): string => {
    if (!timestamp) return '';
    const seconds = timestamp?._seconds || timestamp?.seconds;
    if (seconds) return new Date(seconds * 1000).toLocaleString();
    return String(timestamp);
  };

  const getModeLabel = (mode: string) =>
    mode === 'free_credit' ? 'Free credit' : mode === 'paid' ? 'Purchased' : mode || 'Unknown';
  const sentenceCase = (v: string): string => (v ? v.charAt(0).toUpperCase() + v.slice(1) : v);
  const isFailedStatus = (status: string): boolean => /fail|error|cancel|denied|reject/i.test(status || '');

  const humanizeName = (key: string): string => {
    const generic = new Set(['com', 'org', 'net', 'io', 'android', 'app', 'apps', 'mobile', 'lite']);
    key = String(key || '');
    const parts = key.split('.').filter(p => !generic.has(p.toLowerCase()));
    const name = parts[parts.length - 1] || key.split('.')[1] || key;
    return name.charAt(0).toUpperCase() + name.slice(1);
  };

  interface GroupedOverride {
    targetKey: string;
    displayName: string;
    count: number;
    mode: string;
    type: string;
    status: string;
    latestDate: any;
  }

  const groupedLogs: GroupedOverride[] = React.useMemo(() => {
    const map = new Map<string, GroupedOverride>();
    for (const log of logs) {
      if (!log) continue;
      const key = log.targetKey;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, {
          targetKey: key,
          displayName: humanizeName(key),
          count: 1,
          mode: log.mode,
          type: log.type,
          status: log.status,
          latestDate: log.createdAt,
        });
      }
    }
    return Array.from(map.values());
  }, [logs]);

  return (
    <SafeAreaView style={s.container} edges={['left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />

      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <HamburgerButton onPress={() => setDrawerOpen(true)} color={colors.text} />
        <Text style={s.pageTitle}>Overrides</Text>
      </View>

      <ScrollView
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.card} progressViewOffset={insets.top + 8} />}
      >
        {loading ? (
          <View style={s.emptyState}>
            <ActivityIndicator size="small" color={colors.accent} />
          </View>
        ) : (
          <>
            {balance && (
              <>
                <View style={s.balanceCard}>
                  <Text style={s.balanceTotal}>{balance.unlimited ? '\u221E' : balance.totalAvailable}</Text>
                  <Text style={s.balanceTitle}>Available credits</Text>

                  <View style={s.balanceDivider} />

                  <View style={s.balanceGrid}>
                    <View style={s.balanceStat}>
                      <Text style={s.balanceStatValue}>{balance.unlimited ? '\u221E' : balance.freeRemaining}</Text>
                      <Text style={s.balanceStatLabel}>Free left</Text>
                    </View>
                    <View style={s.balanceStat}>
                      <Text style={s.balanceStatValue}>{balance.grantedRemaining}</Text>
                      <Text style={s.balanceStatLabel}>Purchased</Text>
                    </View>
                    <View style={s.balanceStat}>
                      <Text style={s.balanceStatValue}>{balance.totalUsedThisMonth}</Text>
                      <Text style={s.balanceStatLabel}>Used</Text>
                    </View>
                    <View style={s.balanceStat}>
                      <Text style={s.balanceStatValue}>{balance.unlimited ? '\u221E' : balance.freeOverridesPerMonth}</Text>
                      <Text style={s.balanceStatLabel}>Free / mo</Text>
                    </View>
                  </View>
                </View>

                <TouchableOpacity
                  style={s.buyBtn}
                  onPress={() => navigation.navigate('BuyOverrides')}
                  activeOpacity={0.85}
                >
                  <Text style={s.buyBtnText}>Buy more overrides</Text>
                </TouchableOpacity>
              </>
            )}

            <Text style={s.sectionTitle}>History</Text>

            {groupedLogs.length === 0 ? (
              <View style={s.emptyCard}>
                <Text style={s.emptyTitle}>No overrides yet</Text>
                <Text style={s.emptyDesc}>Override history will appear here when you use credits</Text>
              </View>
            ) : (
              <View style={s.listCard}>
                {groupedLogs.map((group, index) => {
                  const failed = isFailedStatus(group.status);
                  const statusColor = failed ? colors.negative : colors.accent;
                  const iconType = group.type === 'website' || group.type === 'category' ? group.type : 'app';
                  return (
                    <View key={group.targetKey} style={[s.row, index < groupedLogs.length - 1 && s.rowBorder]}>
                      <AppIcon packageName={group.targetKey} name={group.displayName} type={iconType} size={32} />
                      <View style={s.rowBody}>
                        <View style={s.rowTop}>
                          <Text style={s.logTarget} numberOfLines={1}>{group.displayName}</Text>
                          {group.count > 1 && <Text style={s.count}>{`\u00D7${group.count}`}</Text>}
                        </View>
                        <Text style={s.logMeta} numberOfLines={1}>
                          {`${getModeLabel(group.mode)}${group.type ? ` \u00B7 ${sentenceCase(group.type)}` : ''}`}
                        </Text>
                        <Text style={s.logMeta} numberOfLines={1}>{`Last used ${formatDate(group.latestDate)}`}</Text>
                      </View>
                      <View style={s.state}>
                        <View style={[s.stateDot, { backgroundColor: statusColor }]} />
                        <Text style={[s.stateText, { color: statusColor }]}>{sentenceCase(group.status)}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            <View style={{ height: 20 }} />
          </>
        )}
      </ScrollView>

      <SideDrawer visible={drawerOpen} active="overrides" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 16, minHeight: 44 },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
  scrollContent: { paddingHorizontal: 20, paddingTop: 4 },

  balanceCard: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 20, borderWidth: 1, borderColor: colors.hairline, marginBottom: 12 },
  balanceTotal: { fontFamily: font.monoMedium, fontSize: 28, lineHeight: 34, color: colors.text, ...tabular },
  balanceTitle: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 2 },
  balanceDivider: { height: 1, backgroundColor: colors.hairline, marginVertical: 16 },
  balanceGrid: { flexDirection: 'row', justifyContent: 'space-between' },
  balanceStat: { alignItems: 'center', flex: 1 },
  balanceStatValue: { fontFamily: font.monoMedium, fontSize: 20, lineHeight: 26, color: colors.text, ...tabular },
  balanceStatLabel: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted, marginTop: 2, textAlign: 'center' },

  buyBtn: { height: 44, borderRadius: radius.md, backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline, alignItems: 'center', justifyContent: 'center', marginBottom: 32 },
  buyBtnText: { fontFamily: font.medium, fontSize: 15, color: colors.text },

  sectionTitle: { fontFamily: font.medium, fontSize: 17, lineHeight: 24, color: colors.text, marginBottom: 12 },

  emptyState: { alignItems: 'center', paddingVertical: 40 },
  emptyCard: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: 20 },
  emptyTitle: { fontFamily: font.medium, fontSize: 17, lineHeight: 24, color: colors.text },
  emptyDesc: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 4 },

  listCard: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  rowBody: { flex: 1 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logTarget: { flexShrink: 1, fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  count: { fontFamily: font.mono, fontSize: 13, lineHeight: 18, color: colors.textMuted, ...tabular },
  logMeta: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  state: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stateDot: { width: 6, height: 6, borderRadius: 3 },
  stateText: { fontFamily: font.medium, fontSize: 13, lineHeight: 18 },
});
