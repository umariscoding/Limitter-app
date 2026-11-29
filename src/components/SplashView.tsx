import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, StyleSheet, View } from "react-native";
import { colors } from "../theme";

const logo = require("../assets/logo.png");

// Same logo, size and background as the native launch screen
// (res/drawable-*/splashscreen_logo.png), so the hand-off from the system
// splash to the app is invisible. If loading drags on, a small spinner appears
// under the logo; on a normal start it never shows.
export default function SplashView() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 2000);
    return () => clearTimeout(t);
  }, []);

  return (
    <View style={s.root}>
      <Image source={logo} style={s.logo} resizeMode="contain" />
      {slow ? <ActivityIndicator style={s.spinner} size="small" color={colors.textMuted} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  logo: { width: 120, height: 120 },
  spinner: { position: "absolute", top: "50%", marginTop: 84 },
});
