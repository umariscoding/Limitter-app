import React, { forwardRef, useState } from 'react';
import { notifyInputFocused } from '../../src/utils/inputFocusBus';
import { View, Text, TextInput as RNTextInput, StyleSheet, TextInputProps as RNTextInputProps, TouchableOpacity } from 'react-native';
import { colors, font, radius } from '../../src/theme';

export interface TextInputProps extends RNTextInputProps {
  label?: string;
  error?: string;
}

export const TextInput = forwardRef<RNTextInput, TextInputProps>(
  ({ label, error, style, secureTextEntry, ...props }, ref) => {
    const [isPasswordVisible, setIsPasswordVisible] = useState(false);
    const [isFocused, setIsFocused] = useState(false);

    // If secureTextEntry is TRUE, we use our toggle logic. 
    // If it's undefined/false, it's a normal text input.
    const isActuallySecure = secureTextEntry && !isPasswordVisible;

    return (
      <View style={styles.container}>{label ? <Text style={styles.label}>{label}</Text> : null}<View style={styles.inputWrapper}><RNTextInput
            ref={ref}
            style={[
              styles.input,
              isFocused ? styles.inputFocused : styles.inputNormal,
              secureTextEntry && { paddingRight: 60 },
              style,
              error ? styles.inputError : null,
            ]}
            secureTextEntry={!!isActuallySecure}
            placeholderTextColor={colors.textMuted}
            {...props}
            onFocus={(e) => { setIsFocused(true); notifyInputFocused(); props.onFocus?.(e); }}
            onBlur={(e) => { setIsFocused(false); props.onBlur?.(e); }}
          />{secureTextEntry ? (<TouchableOpacity
              style={styles.eyeButton}
              onPress={() => setIsPasswordVisible(!isPasswordVisible)}
              activeOpacity={0.6}
            ><Text style={styles.eyeText}>{isPasswordVisible ? 'Hide' : 'Show'}</Text></TouchableOpacity>) : null}</View>{error ? <Text style={styles.errorText}>{error}</Text> : null}</View>
    );
  }
);

TextInput.displayName = 'TextInput';

const styles = StyleSheet.create({
  container: {
    width: '100%',
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: font.medium,
    color: colors.textSecondary,
    marginBottom: 8,
  },
  inputWrapper: {
    width: '100%',
    justifyContent: 'center',
  },
  input: {
    height: 48,
    width: '100%',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    fontSize: 15,
    fontFamily: font.regular,
    color: colors.text,
    backgroundColor: colors.raised,
  },
  inputNormal: {
    borderColor: colors.hairline,
  },
  inputFocused: {
    borderColor: colors.accent,
    backgroundColor: colors.card,
  },
  inputError: {
    borderColor: colors.negative,
  },
  eyeButton: {
    position: 'absolute',
    right: 8,
    height: '100%',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  eyeText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: font.medium,
  },
  errorText: {
    marginTop: 6,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: font.regular,
    color: colors.negative,
  },
});
