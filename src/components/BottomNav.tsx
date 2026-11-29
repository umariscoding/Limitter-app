import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, Shield, BarChart2, Settings as SettingsIcon } from 'lucide-react-native';
import { FileText } from 'lucide-react-native';
import { colors, font } from '../theme';
type ActiveTab = 'home' | 'limits' | 'analytics' | 'settings' | 'overrides';

interface BottomNavProps {
  active: ActiveTab;
}

const TABS: Array<{ key: ActiveTab; label: string; screen: string }> = [
  { key: 'home', label: 'Home', screen: 'DashboardScreen' },
  { key: 'limits', label: 'Limits', screen: 'PoliciesScreen' },
  { key: 'analytics', label: 'Analytics', screen: 'AnalyticsScreen' },
  { key: 'settings', label: 'Settings', screen: 'SettingsScreen' },
  { key: 'overrides', label: 'Overrides', screen: 'OverrideLogsScreen' },
];

const TAB_ICONS: Record<ActiveTab, (color: string) => React.ReactNode> = {
  home: (color) => <Home size={20} color={color} strokeWidth={1.5} />,
  limits: (color) => <Shield size={20} color={color} strokeWidth={1.5} />,
  analytics: (color) => <BarChart2 size={20} color={color} strokeWidth={1.5} />,
  settings: (color) => <SettingsIcon size={20} color={color} strokeWidth={1.5} />,
  overrides: (color) => <FileText size={20} color={color} strokeWidth={1.5} />,
};

const ACTIVE_COLOR = colors.accent;
const INACTIVE_COLOR = colors.textMuted;

export default function BottomNav({ active }: BottomNavProps) {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {TABS.map(tab => {
        const isActive = tab.key === active;
        const color = isActive ? ACTIVE_COLOR : INACTIVE_COLOR;

        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.item}
            onPress={isActive ? undefined : () => navigation.navigate(tab.screen)}
            activeOpacity={isActive ? 1 : 0.7}
          >
            <View style={styles.iconWrap}>
              {TAB_ICONS[tab.key](color)}
            </View>
            <Text style={[styles.label, { color }]}>{tab.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    paddingTop: 4,
    paddingHorizontal: 8,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingBottom: 8,
    elevation: 0,
  },
  item: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  iconWrap: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 11, lineHeight: 14, fontFamily: font.medium, marginTop: 2 },
});
