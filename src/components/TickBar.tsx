import React from "react";
import { View, StyleSheet } from "react-native";
import { colors } from "../theme";
import type { DialState } from "./TimerDial";
import { stateColor } from "./TimerDial";

interface Props {
  fraction: number;
  state?: DialState;
  ticks?: number;
}

// A linear scale in the same language as the dial: thin ticks that fill as
// time is spent. Replaces the plain progress bar wherever a limit is shown.
const TickBar: React.FC<Props> = ({ fraction, state = "ok", ticks = 40 }) => {
  const filled = Math.round(Math.min(Math.max(Number.isFinite(fraction) ? fraction : 0, 0), 1) * ticks);
  const on = state === "ok" ? colors.accentBright : stateColor(state);
  const items = [];
  for (let i = 0; i < ticks; i++) {
    items.push(<View key={i} style={[styles.tick, { backgroundColor: i < filled ? on : colors.hairlineStrong }]} />);
  }
  return <View style={styles.row}>{items}</View>;
};

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 2, height: 12 },
  tick: { flex: 1, borderRadius: 1 },
});

export default React.memo(TickBar);
