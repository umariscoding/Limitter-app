import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
  TouchableWithoutFeedback,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import {
  Home,
  Shield,
  BarChart2,
  Settings as SettingsIcon,
  FileText,
  Zap,
  Smartphone,
  X,
} from 'lucide-react-native';
import { colors, font, radius } from '../theme';

type ActiveTab = 'home' | 'limits' | 'analytics' | 'settings' | 'overrides' | 'plans' | 'devices';

interface SideDrawerProps {
  visible: boolean;
  active: ActiveTab;
  onClose: () => void;
}

const DRAWER_WIDTH = Dimensions.get('window').width * 0.75;

const TABS: Array<{ key: ActiveTab; label: string; screen: string }> = [
  { key: 'home', label: 'Home', screen: 'DashboardScreen' },
  { key: 'limits', label: 'Limits', screen: 'PoliciesScreen' },
  { key: 'analytics', label: 'Analytics', screen: 'AnalyticsScreen' },
  { key: 'settings', label: 'Settings', screen: 'SettingsScreen' },
  { key: 'overrides', label: 'Overrides', screen: 'OverrideLogsScreen' },
  { key: 'plans', label: 'Plans', screen: 'SubscriptionPlansScreen' },
  { key: 'devices', label: 'Devices', screen: 'ControlPlansScreen' },
];

const TAB_ICONS: Record<ActiveTab, (color: string, size: number) => React.ReactNode> = {
  home: (color, size) => <Home size={size} color={color} strokeWidth={1.5} />,
  limits: (color, size) => <Shield size={size} color={color} strokeWidth={1.5} />,
  analytics: (color, size) => <BarChart2 size={size} color={color} strokeWidth={1.5} />,
  settings: (color, size) => <SettingsIcon size={size} color={color} strokeWidth={1.5} />,
  overrides: (color, size) => <FileText size={size} color={color} strokeWidth={1.5} />,
  plans: (color, size) => <Zap size={size} color={color} strokeWidth={1.5} />,
  devices: (color, size) => <Smartphone size={size} color={color} strokeWidth={1.5} />,
};

export default function SideDrawer({ visible, active, onClose }: SideDrawerProps) {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const slideAnim = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const overlayAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 250,
          useNativeDriver: true,
        }),
        Animated.timing(overlayAnim, {
          toValue: 1,
          duration: 250,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: -DRAWER_WIDTH,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(overlayAnim, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible]);

  if (!visible) return null;

  const handleNav = (screen: string) => {
    onClose();
    setTimeout(() => {
      try {
        navigation.navigate(screen);
      } catch (err) {
        console.warn('[SideDrawer] navigation failed:', err);
      }
    }, 150);
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <TouchableWithoutFeedback onPress={onClose}>
        <Animated.View style={[styles.overlay, { opacity: overlayAnim }]} />
      </TouchableWithoutFeedback>

      <Animated.View
        style={[
          styles.drawer,
          {
            width: DRAWER_WIDTH,
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 12,
            transform: [{ translateX: slideAnim }],
          },
        ]}
      >
        <View style={styles.header}>
          <Text style={styles.brandText}>Limitter</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
            <X size={18} color={colors.textSecondary} strokeWidth={1.5} />
          </TouchableOpacity>
        </View>

        <View style={styles.navList}>
          {TABS.map(tab => {
            const isActive = tab.key === active;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.navItem, isActive && styles.navItemActive]}
                onPress={() => handleNav(tab.screen)}
                activeOpacity={0.7}
              >
                <View style={styles.iconCol}>
                  {TAB_ICONS[tab.key](isActive ? colors.accent : colors.textSecondary, 18)}
                </View>
                <Text style={[styles.navLabel, isActive && styles.navLabelActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
  },
  drawer: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    backgroundColor: colors.card,
    borderRightWidth: 1,
    borderRightColor: colors.hairline,
    paddingHorizontal: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 2, height: 0 },
        shadowOpacity: 0.08,
        shadowRadius: 12,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingLeft: 12,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    fontSize: 17,
    lineHeight: 24,
    fontFamily: font.medium,
    color: colors.text,
  },
  navList: {
    gap: 4,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  navItemActive: {
    backgroundColor: colors.accentSoft,
  },
  iconCol: {
    width: 24,
    marginRight: 12,
    alignItems: 'flex-start',
  },
  navLabel: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: font.regular,
    color: colors.text,
  },
  navLabelActive: {
    color: colors.accent,
    fontFamily: font.medium,
  },
});
