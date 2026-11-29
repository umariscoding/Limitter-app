import React from 'react';
import { TouchableOpacity, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { ChevronLeft } from 'lucide-react-native';
import { colors } from '../theme';

// Header back button for every screen except Home. Goes back one step; if
// there is nothing to go back to (deep link, restored state) it lands on Home.
export default function BackButton({ color = colors.text }: { color?: string }) {
  const navigation = useNavigation<any>();
  const onPress = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('DashboardScreen');
  };
  return (
    <TouchableOpacity onPress={onPress} style={styles.btn} activeOpacity={0.7} accessibilityLabel="Back" hitSlop={{ top: 4, bottom: 4, left: 4, right: 8 }}>
      <ChevronLeft size={24} color={color} strokeWidth={1.5} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8 },
});
