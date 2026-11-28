import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { CheckCircle2, AlertTriangle, XCircle, Info } from 'lucide-react-native';
import { colors, font, radius } from '../../src/theme';

export interface AlertProps {
  variant?: 'default' | 'success' | 'warning' | 'error' | 'info';
  title?: string;
  children?: React.ReactNode;
  style?: ViewStyle;
}

// Only real states get a tint. default and info stay neutral.
const VariantStyles = {
  default: { bg: colors.card, border: colors.hairline, icon: null, iconColor: colors.textMuted },
  success: { bg: colors.accentSoft, border: colors.accentLine, icon: CheckCircle2, iconColor: colors.accent },
  warning: { bg: colors.warningSoft, border: colors.warningLine, icon: AlertTriangle, iconColor: colors.warning },
  error: { bg: colors.negativeSoft, border: colors.negativeLine, icon: XCircle, iconColor: colors.negative },
  info: { bg: colors.raised, border: colors.hairline, icon: Info, iconColor: colors.textMuted },
};

export const Alert: React.FC<AlertProps> = ({ variant = 'default', title, children, style }) => {
  const currentVariant = VariantStyles[variant] || VariantStyles.default;
  const IconComp = currentVariant.icon;

  return (
    <View style={[styles.container, { backgroundColor: currentVariant.bg, borderColor: currentVariant.border }, style]}>
      {IconComp ? (
        <View style={styles.iconCol}>
          <IconComp size={18} color={currentVariant.iconColor} strokeWidth={1.5} />
        </View>
      ) : null}
      <View style={styles.content}>{title ? <Text style={styles.title}>{title}</Text> : null}{typeof children === 'string' || Array.isArray(children) ? (<Text style={styles.message}>{children}</Text>) : children}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    padding: 16,
    borderRadius: radius.md,
    borderWidth: 1,
    width: '100%',
  },
  iconCol: {
    width: 18,
    marginRight: 12,
    marginTop: 2,
  },
  content: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: font.medium,
    color: colors.text,
    marginBottom: 4,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: font.regular,
    color: colors.textSecondary,
  },
});
