import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  Platform,
  StatusBar,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import {
  Smartphone,
  Laptop,
  Tablet,
  Monitor,
  ChevronRight,
  Zap,
  Shield,
  Clock,
} from 'lucide-react-native';
import { useUser } from '../context/UserContext';
import axiosService from '../services/axiosService';
import { API } from '../config/config';
import SideDrawer from '../components/SideDrawer';
import HamburgerButton from '../components/HamburgerButton';
import { formatPlanName } from '../utils/planRules';
import TickBar from '../components/TickBar';
import { colors, font, radius, tabular } from '../theme';

interface ProfileData {
  account: { planCode: string };
  devices: {
    count: number;
    max: number | null;
    list: Array<{ deviceId: string; deviceName: string; platform: string; lastSeenAt: any }>;
  };
  planLimits: { maxPolicies: number; currentPolicies: number; customTimers: boolean };
  overrides: { totalAvailable: number; freeOverridesPerMonth: number };
}

export default function ControlPlansScreen() {
  const navigation = useNavigation<any>();
  const { user } = useUser();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchRef = useRef(async () => {});
  fetchRef.current = async () => {
    try {
      const data: any = await axiosService.get<ProfileData>(API.AccountProfile);
      if (data && typeof data === 'object') {
        // Fill any section the API omitted so render never dereferences undefined.
        setProfile({
          ...data,
          account: data.account || { planCode: 'free' },
          devices: {
            ...(data.devices || {}),
            count: data.devices?.count ?? 0,
            max: data.devices?.max ?? null,
            list: Array.isArray(data.devices?.list) ? data.devices.list : [],
          },
          planLimits: data.planLimits || { maxPolicies: 0, currentPolicies: 0, customTimers: false },
          overrides: data.overrides || { totalAvailable: 0, freeOverridesPerMonth: 0 },
        });
      } else {
        setProfile(null);
      }
    } catch {}
    finally { setLoading(false); setRefreshing(false); }
  };

  useEffect(() => { fetchRef.current(); }, []);

  const onRefresh = () => { setRefreshing(true); fetchRef.current(); };

  const planCode = profile?.account.planCode || 'free';
  const deviceCount = profile?.devices.count || 0;
  const deviceMax = profile?.devices.max ?? -1;
  const devicePct = deviceMax !== -1 && deviceMax > 0 ? Math.min(100, (deviceCount / deviceMax) * 100) : 0;
  const currentDeviceId = user?.device?.deviceId;

  const getDeviceIcon = (platform: string) => {
    const p = String(platform || '').toLowerCase();
    const props = { size: 18, color: colors.textSecondary, strokeWidth: 1.5 };
    if (p.includes('android') || p.includes('ios') || p === 'chrome') return <Smartphone {...props} />;
    if (p.includes('tablet') || p.includes('ipad')) return <Tablet {...props} />;
    if (p.includes('mac') || p.includes('windows')) return <Laptop {...props} />;
    return <Monitor {...props} />;
  };

  const links = [
    { icon: Shield, label: 'Manage limits', screen: 'PoliciesScreen' },
    { icon: Zap, label: 'Upgrade plan', screen: 'SubscriptionPlansScreen' },
    { icon: Clock, label: 'Usage analytics', screen: 'AnalyticsScreen' },
  ];

  return (
    <SafeAreaView style={s.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />

      <View style={s.header}>
        <HamburgerButton onPress={() => setDrawerOpen(true)} color={colors.text} />
        <Text style={s.pageTitle}>Devices and plan</Text>
      </View>

      <ScrollView
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.card} />}
      >
        {loading ? (
          <View style={s.loadingWrap}>
            <ActivityIndicator size="small" color={colors.accent} />
          </View>
        ) : profile ? (
          <>
            <View style={s.planCard}>
              <View style={s.planRow}>
                <View>
                  <Text style={s.planLabel}>Current plan</Text>
                  <Text style={s.planName}>{formatPlanName(planCode)}</Text>
                </View>
                <TouchableOpacity
                  style={s.upgradeBtn}
                  onPress={() => navigation.navigate('SubscriptionPlansScreen')}
                  activeOpacity={0.85}
                >
                  <Text style={s.upgradeBtnText}>
                    {planCode === 'elite' || planCode === 'ultra_elite' ? 'Top plan' : 'Upgrade'}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={s.planStatsRow}>
                <View style={s.planStat}>
                  <Text style={s.planStatValue}>{profile.planLimits.maxPolicies !== -1 ? `${profile.planLimits.currentPolicies}/${profile.planLimits.maxPolicies}` : `${profile.planLimits.currentPolicies}`}</Text>
                  <Text style={s.planStatLabel}>Limits</Text>
                </View>
                <View style={s.statDivider} />
                <View style={s.planStat}>
                  <Text style={s.planStatValue}>{profile.overrides.freeOverridesPerMonth === -1 ? '∞' : profile.overrides.totalAvailable}</Text>
                  <Text style={s.planStatLabel}>Overrides</Text>
                </View>
              </View>
            </View>

            <Text style={s.sectionLabel}>Device slots</Text>
            <View style={s.card}>
              <View style={s.figureRow}>
                <Text style={s.figure}>{deviceCount}</Text>
                <Text style={s.figureOf}>{` of ${deviceMax === -1 ? '∞' : deviceMax}`}</Text>
              </View>
              {deviceMax !== -1 && (
                <View style={s.bar}><TickBar fraction={(devicePct) / 100} state={devicePct >= 100 ? 'blocked' : 'ok'} /></View>
              )}
              <Text style={s.hint}>
                {deviceMax === -1
                  ? 'Unlimited devices'
                  : deviceMax - deviceCount > 0
                    ? `${deviceMax - deviceCount} slot${deviceMax - deviceCount > 1 ? 's' : ''} remaining`
                    : 'All slots used. Upgrade for more.'}
              </Text>
            </View>

            <Text style={s.sectionLabel}>Registered devices</Text>
            {profile.devices.list.length === 0 ? (
              <View style={s.card}>
                <Text style={s.emptyText}>No devices registered yet</Text>
              </View>
            ) : (
              <View style={s.group}>
                {profile.devices.list.map((device, i) => (
                  <View key={device.deviceId} style={[s.row, i > 0 && s.rowBorder]}>
                    <View style={s.rowIcon}>{getDeviceIcon(device.platform)}</View>
                    <View style={s.rowText}>
                      <Text style={s.rowLabel} numberOfLines={1}>{device.deviceName}</Text>
                      <Text style={s.rowMeta} numberOfLines={1}>{device.platform}</Text>
                    </View>
                    {device.deviceId === currentDeviceId ? <Text style={s.rowTag}>This device</Text> : null}
                  </View>
                ))}
              </View>
            )}

            <Text style={s.sectionLabel}>Manage</Text>
            <View style={s.group}>
              {links.map((row, i) => {
                const Icon = row.icon;
                return (
                  <TouchableOpacity
                    key={row.screen}
                    style={[s.row, i > 0 && s.rowBorder]}
                    onPress={() => navigation.navigate(row.screen)}
                    activeOpacity={0.6}
                  >
                    <View style={s.rowIcon}><Icon size={18} color={colors.textSecondary} strokeWidth={1.5} /></View>
                    <Text style={[s.rowLabel, s.flex1]}>{row.label}</Text>
                    <ChevronRight size={16} color={colors.textMuted} strokeWidth={1.5} />
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        ) : (
          <View style={s.loadingWrap}>
            <Text style={s.emptyText}>Failed to load</Text>
          </View>
        )}
      </ScrollView>

      <SideDrawer visible={drawerOpen} active="settings" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, minHeight: 56 },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
  scrollContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 },
  loadingWrap: { alignItems: 'center', paddingTop: 60 },
  flex1: { flex: 1 },

  planCard: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: 16 },
  planRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  planLabel: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  planName: { fontFamily: font.medium, fontSize: 24, lineHeight: 30, color: colors.text },
  upgradeBtn: { height: 36, paddingHorizontal: 16, borderRadius: radius.md, backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline, alignItems: 'center', justifyContent: 'center' },
  upgradeBtnText: { fontFamily: font.medium, fontSize: 14, color: colors.text },
  planStatsRow: { flexDirection: 'row', marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.hairline },
  planStat: { flex: 1, alignItems: 'center' },
  statDivider: { width: 1, backgroundColor: colors.hairline },
  planStatValue: { fontFamily: font.monoMedium, fontSize: 20, lineHeight: 26, color: colors.text, ...tabular },
  planStatLabel: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: colors.textMuted, marginTop: 2 },

  sectionLabel: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 24, marginBottom: 8, paddingHorizontal: 4 },

  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: 16 },
  figureRow: { flexDirection: 'row', alignItems: 'baseline' },
  figure: { fontFamily: font.monoMedium, fontSize: 24, lineHeight: 30, color: colors.text, ...tabular },
  figureOf: { fontFamily: font.mono, fontSize: 14, lineHeight: 20, color: colors.textMuted, ...tabular },
  bar: { marginTop: 12 },
  hint: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 12 },
  emptyText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted },

  group: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 8 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.hairline },
  rowIcon: { width: 20, alignItems: 'center' },
  rowText: { flex: 1 },
  rowLabel: { fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  rowMeta: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  rowTag: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.textMuted },
});
