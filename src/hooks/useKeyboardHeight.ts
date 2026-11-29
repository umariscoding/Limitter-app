import { useEffect, useState } from "react";
import { Dimensions, Keyboard, Platform } from "react-native";

// Modals are separate windows, and with edge-to-edge Android does not resize them
// for the keyboard, so a bottom sheet's footer ends up underneath it. Sheets read
// this height and lift themselves by it.
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", e => {
      const end = e?.endCoordinates;
      if (!end) return;
      // Distance from the keyboard's top edge to the bottom of the screen. This includes the
      // navigation-bar area that `end.height` leaves out, which the edge-to-edge Modal draws under.
      const fromTop = Dimensions.get("screen").height - end.screenY;
      setHeight(Math.max(0, Math.min(fromTop > 0 ? fromTop : end.height, end.height + 200)));
    });
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}
