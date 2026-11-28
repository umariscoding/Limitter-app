import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  RefreshControl,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { usePolicyContext } from '../context/PolicyContext';
import { usePolicyFetcher } from '../hooks/usePolicyFetcher';
import SideDrawer from '../components/SideDrawer';
import HamburgerButton from '../components/HamburgerButton';
import AppIcon from '../components/AppIcon';
import { useNativeTimerSync } from '../hooks/useNativeTimerSync';
import { formatLimitTime } from '../utils/policyMapper';
import { colors, font, radius, tabular } from '../theme';

export default function ActivityScreen() {
  const navigation = useNavigation<any>();
  const { policies: limits, isLoading: loading, setPolicies: setLimits } = usePolicyContext();
  const { fetchPolicies } = usePolicyFetcher();
  const [refreshing, setRefreshing] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useNativeTimerSync(setLimits);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchPolicies();
    setRefreshing(false);
  };

  if (loading && !refreshing) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
        <View style={styles.centerContent}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text style={styles.loadingText}>Loading activity</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <View style={styles.header}>
        <HamburgerButton onPress={() => setDrawerOpen(true)} color={colors.text} />
        <Text style={styles.pageTitle}>Activity</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} />}
      >
        {limits.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>No activity history yet</Text>
            <Text style={styles.emptySubText}>All limits you create will appear here in reverse chronological order.</Text>
          </View>
        ) : (
          limits.map((item: any) => {
            const max = item.max_time_minutes || 0;
            const used = item.time_used_minutes || 0;
            const pct = max > 0 ? Math.min((used / max) * 100, 100) : 0;
            const isBlocked = item.status === 'blocked';
            const name = item.target_label || item.category || 'Untitled';
            const pkg = item.package_name || item.packageName || item.app_name;
            return (
              <View key={item.id} style={styles.card}>
                <View style={styles.topRow}>
                  <AppIcon packageName={pkg} name={name} type={item.target_type} size={40} />
                  <View style={styles.titleWrap}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{name}</Text>
                    {item.created_at ? (
                      <Text style={styles.meta}>{`Created ${new Date(item.created_at).toLocaleDateString()}`}</Text>
                    ) : null}
                  </View>
                  {isBlocked ? (
                    <View style={styles.state}>
                      <View style={styles.stateDot} />
                      <Text style={styles.stateText}>Blocked</Text>
                    </View>
                  ) : (
                    <Text style={styles.meta}>{item.status === 'active' ? 'Active' : 'Ready'}</Text>
                  )}
                </View>

                <View style={styles.figureRow}>
                  <Text style={styles.figure}>{formatLimitTime(used)}</Text>
                  <Text style={styles.figureOf}>{` of ${formatLimitTime(max)}`}</Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.max(pct, 1.5)}%`, backgroundColor: isBlocked ? colors.negative : colors.accent }]} />
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
      <SideDrawer visible={drawerOpen} active="home" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, minHeight: 56 },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32 },
  centerContent: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted },

  emptyState: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 20, borderWidth: 1, borderColor: colors.hairline },
  emptyText: { fontFamily: font.semibold, fontSize: 17, lineHeight: 24, color: colors.text },
  emptySubText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 4 },

  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: 16, marginBottom: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleWrap: { flex: 1 },
  cardTitle: { fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  meta: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  state: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stateDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.negative },
  stateText: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.negative },

  figureRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 16 },
  figure: { fontFamily: font.medium, fontSize: 24, lineHeight: 30, color: colors.text, ...tabular },
  figureOf: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted, ...tabular },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.raised, marginTop: 10, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
});
