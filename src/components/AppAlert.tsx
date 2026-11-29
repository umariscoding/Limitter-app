import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  StyleSheet,
  Animated,
  Dimensions,
} from 'react-native';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
} from 'lucide-react-native';
import { colors, font, radius } from '../theme';

type AlertVariant = 'error' | 'success' | 'warning' | 'info' | 'confirm';

interface AlertButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

interface AlertConfig {
  title: string;
  message?: string;
  variant?: AlertVariant;
  buttons?: AlertButton[];
}

type AlertListener = (config: AlertConfig | null) => void;

let globalListener: AlertListener | null = null;

export function showAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  variant?: AlertVariant,
) {
  const resolved = variant || inferVariant(title, buttons);
  globalListener?.({ title, message, variant: resolved, buttons });
}

function inferVariant(title: string, buttons?: AlertButton[]): AlertVariant {
  const t = String(title || '').toLowerCase();
  if (t.includes('error') || t.includes('failed')) return 'error';
  if (t.includes('success') || t.includes('activated') || t.includes('sent') || t.includes('updated')) return 'success';
  if (t.includes('warning') || t.includes('validation') || t.includes('limit reached') || t.includes('already')) return 'warning';
  if (buttons?.some(b => b.style === 'destructive')) return 'confirm';
  if (buttons && buttons.length > 1) return 'confirm';
  return 'info';
}

// Only real states carry an icon. info and confirm stay neutral and iconless.
const VARIANT_CONFIG = {
  error: { color: colors.negative, Icon: XCircle },
  success: { color: colors.accent, Icon: CheckCircle2 },
  warning: { color: colors.warning, Icon: AlertTriangle },
  info: { color: colors.textMuted, Icon: null },
  confirm: { color: colors.textMuted, Icon: null },
};

export function AppAlertProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<AlertConfig | null>(null);
  const scaleAnim = useRef(new Animated.Value(0.96)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    globalListener = setConfig;
    return () => { globalListener = null; };
  }, []);

  useEffect(() => {
    if (config) {
      scaleAnim.setValue(0.96);
      opacityAnim.setValue(0);
      Animated.parallel([
        Animated.timing(scaleAnim, { toValue: 1, useNativeDriver: true, duration: 150 }),
        Animated.timing(opacityAnim, { toValue: 1, useNativeDriver: true, duration: 150 }),
      ]).start();
    }
  }, [config]);

  const dismiss = (onPress?: () => void) => {
    Animated.parallel([
      Animated.timing(scaleAnim, { toValue: 0.96, useNativeDriver: true, duration: 120 }),
      Animated.timing(opacityAnim, { toValue: 0, useNativeDriver: true, duration: 120 }),
    ]).start(() => {
      setConfig(null);
      // A throwing/rejecting button handler must not crash the animation callback.
      try {
        const r: any = onPress?.();
        if (r && typeof r.catch === 'function') r.catch((err: any) => console.warn('[AppAlert] button handler rejected:', err));
      } catch (err) {
        console.warn('[AppAlert] button handler threw:', err);
      }
    });
  };

  if (!config) return <>{children}</>;

  const v = VARIANT_CONFIG[config.variant || 'info'];
  const buttons = config.buttons?.length ? config.buttons : [{ text: 'OK', style: 'default' as const }];

  return (
    <>
      {children}
      <Modal visible transparent animationType="none" statusBarTranslucent>
        <Animated.View style={[s.overlay, { opacity: opacityAnim }]}>
          <Animated.View style={[s.card, { transform: [{ scale: scaleAnim }] }]}>
            <View style={s.titleRow}>
              {v.Icon ? (
                <View style={s.iconCol}>
                  <v.Icon size={18} color={v.color} strokeWidth={1.5} />
                </View>
              ) : null}
              <Text style={s.title}>{config.title}</Text>
            </View>
            {config.message ? <Text style={s.message}>{config.message}</Text> : null}

            <View style={buttons.length > 1 ? s.buttonsRow : s.buttonsSingle}>
              {buttons.map((btn, i) => {
                const isDestructive = btn.style === 'destructive';
                const isCancel = btn.style === 'cancel';
                const isPrimary = !isCancel && !isDestructive && buttons.length > 1 && i === buttons.length - 1;

                return (
                  <TouchableOpacity
                    key={i}
                    style={[
                      s.btn,
                      buttons.length > 1 && s.btnFlex,
                      isCancel && s.btnCancel,
                      isDestructive && s.btnDestructive,
                      isPrimary && s.btnPrimary,
                      !isCancel && !isDestructive && !isPrimary && buttons.length === 1 && s.btnPrimary,
                    ]}
                    onPress={() => dismiss(btn.onPress)}
                    activeOpacity={0.85}
                  >
                    <Text style={[
                      s.btnText,
                      isCancel && s.btnTextCancel,
                      isDestructive && s.btnTextDestructive,
                      (isPrimary || buttons.length === 1) && s.btnTextPrimary,
                    ]}>
                      {btn.text}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Animated.View>
        </Animated.View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 20,
    width: '100%',
    maxWidth: 340,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconCol: {
    width: 18,
    marginRight: 8,
  },
  title: {
    flex: 1,
    fontSize: 17,
    lineHeight: 24,
    fontFamily: font.medium,
    color: colors.text,
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: font.regular,
    color: colors.textSecondary,
    marginTop: 8,
  },
  buttonsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 20,
    width: '100%',
  },
  buttonsSingle: {
    marginTop: 20,
    width: '100%',
  },
  btn: {
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  btnFlex: {
    flex: 1,
  },
  btnCancel: {
    backgroundColor: colors.raised,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  btnDestructive: {
    backgroundColor: colors.negativeSoft,
    borderWidth: 1,
    borderColor: colors.negativeLine,
  },
  btnPrimary: {
    backgroundColor: colors.accent,
  },
  btnText: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: font.medium,
  },
  btnTextCancel: {
    color: colors.text,
  },
  btnTextDestructive: {
    color: colors.negative,
  },
  btnTextPrimary: {
    color: colors.onAccent,
  },
});
