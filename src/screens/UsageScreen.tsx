import React, { useRef, useMemo, useState } from 'react';
import { View, Text, StyleSheet, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useUsageContext } from '../context/UsageContext';
import { getWeeklyUsageAPI } from '../services/usageService';
import { useUser } from '../context/UserContext';
import { WeeklyUsageGraph } from '../components/WeeklyUsageGraph';
import SideDrawer from '../components/SideDrawer';
import HamburgerButton from '../components/HamburgerButton';
import { colors, font } from '../theme';

export default function UsageScreen() {
  const navigation = useNavigation<any>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { user } = useUser();
  const { weeklyUsage, isLoadingWeekly, weeklyError, setWeeklyUsage, setIsLoadingWeekly, setWeeklyError } = useUsageContext();
  const [todayIndex, setTodayIndex] = useState(-1);

  const handleRefresh = useRef(async () => {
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
    } catch (err: any) {
      setWeeklyError(err?.message || 'Failed to load usage data');
    } finally {
      setIsLoadingWeekly(false);
    }
  }).current;

  const graphData = useMemo(() => weeklyUsage, [weeklyUsage]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <View style={styles.header}>
        <HamburgerButton onPress={() => setDrawerOpen(true)} color={colors.text} />
        <Text style={styles.pageTitle}>Usage</Text>
      </View>

      <View style={styles.content}>
        <WeeklyUsageGraph
          title="Last 7 days"
          data={graphData}
          todayIndex={todayIndex}
          isLoading={isLoadingWeekly}
          error={weeklyError}
          onRefresh={handleRefresh}
        />
      </View>
      <SideDrawer visible={drawerOpen} active="analytics" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, minHeight: 56 },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
  content: { paddingHorizontal: 20, paddingTop: 8 },
});
