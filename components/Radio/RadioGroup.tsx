import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ViewStyle } from 'react-native';
import { colors, font } from '../../src/theme';

export interface RadioOption {
  label: string;
  value: string;
  description?: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  name?: string;
  options: RadioOption[];
  value?: string;
  onChange: (value: string) => void;
  orientation?: 'horizontal' | 'vertical';
  error?: string;
  className?: string; // Removed, but we add style to maintain compatibility where needed
  style?: ViewStyle;
}

export const RadioGroup: React.FC<RadioGroupProps> = ({
  options,
  value,
  onChange,
  orientation = 'vertical',
  error,
  style,
}) => {
  return (
    <View style={style}>
      <View style={orientation === 'vertical' ? styles.verticalContainer : styles.horizontalContainer}>
        {(options || []).map((option) => {
          const isChecked = value === option.value;
          return (
            <TouchableOpacity
              key={option.value}
              disabled={option.disabled}
              style={[styles.optionContainer, option.disabled && styles.disabled]}
              onPress={() => onChange(option.value)}
              activeOpacity={0.7}
            >
              <View style={[styles.radioCircle, isChecked && styles.radioChecked, error && !isChecked && styles.radioError]}>
                {isChecked && <View style={styles.radioInnerCircle} />}
              </View>
              <View style={styles.textContainer}>
                <Text style={[styles.label, isChecked && styles.labelChecked]}>{option.label}</Text>{option.description && <Text style={styles.description}>{option.description}</Text>}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      {error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  verticalContainer: {
    flexDirection: 'column',
    gap: 16,
  },
  horizontalContainer: {
    flexDirection: 'row',
    gap: 24,
    flexWrap: 'wrap',
  },
  optionContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  disabled: {
    opacity: 0.5,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.hairlineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    backgroundColor: colors.card,
  },
  radioChecked: {
    borderColor: colors.accent,
  },
  radioError: {
    borderColor: colors.negative,
  },
  radioInnerCircle: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.accent,
  },
  textContainer: {
    marginLeft: 12,
    flex: 1,
  },
  label: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: font.regular,
    color: colors.text,
  },
  labelChecked: {
    fontFamily: font.medium,
  },
  description: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: font.regular,
    color: colors.textMuted,
    marginTop: 2,
  },
  errorText: {
    marginTop: 6,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: font.regular,
    color: colors.negative,
  },
});
