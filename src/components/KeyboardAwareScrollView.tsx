import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Platform, ScrollView, ScrollViewProps, TextInput as RNTextInput } from "react-native";
import { subscribeInputFocus } from "../utils/inputFocusBus";

// Edge-to-edge Android doesn't resize the window for the keyboard, so
// KeyboardAvoidingView leaves fields hidden behind it. This pads the scroll
// content by the keyboard height and scrolls the focused field into view.
const MARGIN = 24;

const KeyboardAwareScrollView: React.FC<ScrollViewProps> = ({ contentContainerStyle, children, onScroll, ...rest }) => {
  const ref = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const [kbHeight, setKbHeight] = useState(0);

  const revealFocused = useCallback(() => {
    const top = keyboardTop.current;
    const input: any = (RNTextInput as any).State?.currentlyFocusedInput?.();
    if (top == null || !input?.measureInWindow) return;
    try {
      input.measureInWindow((_x: number, y: number, _w: number, h: number) => {
        // Lift the field to roughly the upper third of the space above the keyboard,
        // so the button under it stays visible too.
        const target = top * 0.3;
        const delta = y - target;
        if (!Number.isFinite(delta)) return;
        if (delta > 0 || y + h + MARGIN > top) ref.current?.scrollTo({ y: Math.max(0, scrollY.current + delta), animated: true });
      });
    } catch { /* input unmounted or not measurable */ }
  }, []);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (e) => {
      keyboardTop.current = e?.endCoordinates?.screenY ?? null;
      setKbHeight(e?.endCoordinates?.height ?? 0);
      setTimeout(revealFocused, 60);
    });
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => {
      keyboardTop.current = null;
      setKbHeight(0);
    });
    const unsub = subscribeInputFocus(() => setTimeout(revealFocused, 120));
    return () => { show.remove(); hide.remove(); unsub(); };
  }, [revealFocused]);

  return (
    <ScrollView
      ref={ref}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; onScroll?.(e); }}
      contentContainerStyle={[contentContainerStyle, kbHeight ? { paddingBottom: kbHeight } : null]}
      {...rest}
    >
      {children}
    </ScrollView>
  );
};

export default KeyboardAwareScrollView;
