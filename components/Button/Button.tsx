import React, { ReactNode } from 'react';
import { 
  TouchableOpacity, 
  Text, 
  ActivityIndicator, 
  StyleSheet, 
  ViewStyle, 
  TextStyle 
} from 'react-native';
import { colors, font, radius } from '../../src/theme';

export interface ButtonProps {
  children?: ReactNode;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  isLoading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  disabled?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
}

export const BaseButton: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  isLoading = false,
  leftIcon,
  rightIcon,
  disabled = false,
  onPress,
  style,
}) => {
  const containerStyle: any[] = [styles.base];
  const textStyle: any[] = [styles.textBase];

  // Variants
  switch (variant) {
    case 'primary':
      containerStyle.push(styles.primaryBg);
      textStyle.push(styles.primaryText);
      break;
    case 'secondary':
      containerStyle.push(styles.secondaryBg);
      textStyle.push(styles.secondaryText);
      break;
    case 'outline':
      containerStyle.push(styles.outlineBg);
      textStyle.push(styles.outlineText);
      break;
    case 'danger':
      containerStyle.push(styles.dangerBg);
      textStyle.push(styles.dangerText);
      break;
    case 'ghost':
      containerStyle.push(styles.ghostBg);
      textStyle.push(styles.ghostText);
      break;
  }

  // Sizes
  if (size === 'sm') containerStyle.push(styles.sizeSm);
  else if (size === 'md') containerStyle.push(styles.sizeMd);
  else if (size === 'lg') containerStyle.push(styles.sizeLg);

  // Layout
  if (fullWidth) containerStyle.push(styles.fullWidth);
  if (disabled || isLoading) containerStyle.push(styles.disabled);

  // Get indicator color from text style if possible
  const getIndicatorColor = () => {
    if (variant === 'primary') return colors.onAccent;
    if (variant === 'danger') return colors.negative;
    if (variant === 'ghost') return colors.textSecondary;
    return colors.text;
  };

  return (
    <TouchableOpacity
      style={[containerStyle, style]}
      disabled={disabled || isLoading}
      onPress={onPress}
      activeOpacity={0.85}
    >
      {isLoading ? (
        <ActivityIndicator 
          color={getIndicatorColor()} 
          style={{ marginRight: 8 }} 
        />
      ) : null}
      
      {!isLoading && leftIcon ? leftIcon : null}
      
      {typeof children === 'string' ? (
        <Text style={textStyle}>{children}</Text>
      ) : (
        children
      )}
      
      {!isLoading && rightIcon ? rightIcon : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  textBase: {
    fontFamily: font.medium,
    fontSize: 15,
    lineHeight: 20,
  },
  primaryBg: { backgroundColor: colors.accent },
  primaryText: { color: colors.onAccent },
  secondaryBg: { backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.hairline },
  secondaryText: { color: colors.text },
  outlineBg: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.hairlineStrong },
  outlineText: { color: colors.text },
  dangerBg: { backgroundColor: colors.negativeSoft, borderWidth: 1, borderColor: colors.negativeLine },
  dangerText: { color: colors.negative },
  ghostBg: { backgroundColor: 'transparent' },
  ghostText: { color: colors.textSecondary },
  sizeSm: { height: 40, paddingHorizontal: 16 },
  sizeMd: { height: 48, paddingHorizontal: 20 },
  sizeLg: { height: 48, paddingHorizontal: 24 },
  fullWidth: { width: '100%' },
  disabled: { opacity: 0.5 },
});

export default BaseButton;
