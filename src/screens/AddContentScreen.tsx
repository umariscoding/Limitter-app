import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { managedContent } from '../data/appData';
import {
  Smartphone,
  Gamepad2,
  Film,
  TrendingUp,
  Plus,
} from 'lucide-react-native';
import SideDrawer from '../components/SideDrawer';
import HamburgerButton from '../components/HamburgerButton';
import { colors, font, radius } from '../theme';

type ContentItem = {
  id: string;
  name: string;
  category: string;
  icon: string;
  status: string;
};

export default function AddContentScreen() {
  const navigation = useNavigation<any>();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [contentList, setContentList] = useState<ContentItem[]>(managedContent);

  const getIcon = (iconName: string, size = 18, color: string = colors.textSecondary) => {
    switch(iconName) {
      case 'smartphone': return <Smartphone size={size} color={color} strokeWidth={1.5} />;
      case 'gamepad-2': return <Gamepad2 size={size} color={color} strokeWidth={1.5} />;
      case 'film': return <Film size={size} color={color} strokeWidth={1.5} />;
      case 'trending-up': return <TrendingUp size={size} color={color} strokeWidth={1.5} />;
      default: return null;
    }
  };

  const toggleStatus = (id: string) => {
    setContentList((prev) => 
      prev.map((item) => 
        item.id === id 
          ? { ...item, status: item.status === 'Active' ? 'Inactive' : 'Active' } 
          : item
      )
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <View style={styles.header}>
        <HamburgerButton onPress={() => setDrawerOpen(true)} color={colors.text} />
        <Text style={styles.pageTitle}>Managed content</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.group}>
          {contentList.map((item, i) => {
            const isActive = item.status === 'Active';
            return (
              <View key={item.id} style={[styles.row, i > 0 && styles.rowBorder]}>
                <View style={styles.rowIcon}>{getIcon(item.icon)}</View>
                <View style={styles.infoContainer}>
                  <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
                  <Text style={styles.category} numberOfLines={1}>{item.category}</Text>
                </View>
                <TouchableOpacity
                  style={styles.toggleBtn}
                  onPress={() => toggleStatus(item.id)}
                  activeOpacity={0.85}
                >
                  <View style={[styles.toggleDot, { backgroundColor: isActive ? colors.accent : colors.textMuted }]} />
                  <Text style={styles.toggleText}>{item.status}</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>

        <TouchableOpacity style={styles.addButton} disabled activeOpacity={0.85}>
          <Plus size={16} color={colors.textMuted} strokeWidth={1.5} />
          <Text style={styles.addButtonText}>Add app or website</Text>
          <Text style={styles.addButtonSoon}>Coming soon</Text>
        </TouchableOpacity>
      </ScrollView>
      <SideDrawer visible={drawerOpen} active="home" onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, minHeight: 56 },
  pageTitle: { fontFamily: font.medium, fontSize: 28, lineHeight: 34, color: colors.text },
  scrollContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32 },

  group: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.hairline },
  rowIcon: { width: 20, alignItems: 'center' },
  infoContainer: { flex: 1 },
  name: { fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: colors.text },
  category: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },

  toggleBtn: { height: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline },
  toggleDot: { width: 6, height: 6, borderRadius: 3 },
  toggleText: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.text },

  addButton: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 16, borderRadius: radius.md, backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline, opacity: 0.7 },
  addButtonText: { fontFamily: font.medium, fontSize: 15, color: colors.textSecondary },
  addButtonSoon: { fontFamily: font.regular, fontSize: 13, color: colors.textMuted },
});
