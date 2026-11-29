import React from "react";
import { View, StyleSheet } from "react-native";
import Svg, { Line } from "react-native-svg";
import { colors } from "../theme";

export type DialState = "ok" | "warn" | "blocked";

interface Props {
  /** 0..1, how much of the time is spent */
  fraction: number;
  state?: DialState;
  size?: number;
  children?: React.ReactNode;
}

const TICKS = 60;

export function stateColor(state: DialState): string {
  return state === "blocked" ? colors.negative : state === "warn" ? colors.warning : colors.accentBright;
}

// The product's moment: a stopwatch bezel. 60 ticks around the face fill
// clockwise from the top as time is spent; every fifth tick is longer. The
// colour of the filled ticks says where you are (green, amber, red).
const TimerDial: React.FC<Props> = ({ fraction, state = "ok", size = 220, children }) => {
  const filled = Math.round(Math.min(Math.max(Number.isFinite(fraction) ? fraction : 0, 0), 1) * TICKS);
  const c = size / 2;
  const outer = c - 4;
  const on = stateColor(state);

  const ticks = React.useMemo(() => {
    const out: React.ReactNode[] = [];
    for (let i = 0; i < TICKS; i++) {
      const major = i % 5 === 0;
      const len = major ? 14 : 9;
      const a = (i / TICKS) * 2 * Math.PI - Math.PI / 2;
      const x1 = c + Math.cos(a) * outer;
      const y1 = c + Math.sin(a) * outer;
      const x2 = c + Math.cos(a) * (outer - len);
      const y2 = c + Math.sin(a) * (outer - len);
      out.push(
        <Line
          key={i}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={i < filled ? on : colors.hairlineStrong}
          strokeWidth={major ? 3 : 2.25}
          strokeLinecap="round"
        />,
      );
    }
    return out;
  }, [filled, on, c, outer]);

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>{ticks}</Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
        {children}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
});

export default React.memo(TimerDial);
