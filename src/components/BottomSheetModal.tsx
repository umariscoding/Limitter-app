import React, { useEffect, useRef, useState } from "react";
import { Animated, Dimensions, Easing, Modal, Pressable, StyleSheet, View } from "react-native";
import { colors } from "../theme";
import { useKeyboardHeight } from "../hooks/useKeyboardHeight";

interface Props {
  visible: boolean;
  onRequestClose: () => void;
  // When false, tapping the scrim and the hardware back button do nothing.
  dismissable?: boolean;
  children: React.ReactNode;
}

// iOS-style sheet easing (fast start, long settle).
const OPEN = Easing.bezier(0.32, 0.72, 0, 1);

// The scrim fades in place while the sheet slides up on its own. The built-in
// "slide" Modal animation moves the whole window, so the dark overlay rode up
// with the sheet. Keeping them separate is what makes it feel smooth.
export default function BottomSheetModal({ visible, onRequestClose, dismissable = true, children }: Props) {
  const keyboardHeight = useKeyboardHeight();
  const progress = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  const travel = Dimensions.get("window").height;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.timing(progress, { toValue: 1, duration: 340, easing: OPEN, useNativeDriver: true }).start();
    } else {
      Animated.timing(progress, {
        toValue: 0,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, progress]);

  if (!mounted) return null;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={dismissable ? onRequestClose : () => {}}
    >
      <View style={s.root}>
        <Animated.View style={[StyleSheet.absoluteFill, s.scrim, { opacity: progress }]}>
          <Pressable style={s.fill} onPress={dismissable ? onRequestClose : undefined} />
        </Animated.View>
        <Animated.View
          style={{
            paddingBottom: keyboardHeight,
            transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [travel, 0] }) }],
          }}
        >
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  scrim: { backgroundColor: colors.overlay },
  fill: { flex: 1 },
});
